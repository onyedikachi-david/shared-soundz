import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { formatMoney, type Currency } from "@shared-soundz/core";
import { AppLink, BrandMark, ConservatoryImage } from "@/components/StudioPrimitives.tsx";
import { ChangePasswordCard } from "@/components/ChangePasswordCard.tsx";
import { Select } from "@/components/Select.tsx";
import { rememberVerificationToken, VerifyEmailBanner } from "@/components/VerifyEmailBanner.tsx";
import { apiFetch } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";

interface LessonSessionDto {
  id: string;
  registrationId: string;
  sessionNumber: number;
  weekNumber: number;
  topic: string;
  scheduledStart: string;
  scheduledEnd: string;
  allottedMinutes: number;
  meetUrl: string;
  meetSpaceName: string;
  meetProviderMode: "google_workspace" | "manual" | "unassigned" | string;
  studentMarkedDone: boolean;
  studentMarkedAt: string | null;
  meetJoinedAt: string | null;
  meetVerifiedMinutes: number | null;
  meetVerificationStatus:
    | "pending"
    | "in_progress"
    | "verified"
    | "short_session"
    | "unverified"
    | string;
}

interface AccountRegistrationDto {
  id: string;
  reference: string;
  instrument: string;
  tier: string;
  programmeTitle: string;
  programmeDuration: string;
  lessonFrequency: string;
  classFormat: string;
  timezone: string;
  preferredDays: string;
  preferredTime: string;
  currency: string;
  amount: number;
  paymentStatus: string;
  enrolmentStatus: string;
  createdAt: string;
  termStart: string;
  termEnd: string;
  allottedMinutes: number;
  assignedTeacher: {
    fullName: string;
    qualifications: string;
    country: string;
  } | null;
  sessions: LessonSessionDto[];
}

interface AccountOverview {
  user: { name: string; email: string; role: string; country: string; timezone: string };
  registrations: AccountRegistrationDto[];
  orders: Array<{
    id: string;
    reference: string;
    total: number;
    currency: string;
    paymentStatus: string;
    orderStatus: string;
    createdAt: string;
    items: Array<{ name: string; quantity: number }>;
  }>;
}

/** Lessons are shown in the enrolment's time zone, so they match the time the student chose. */
function safeZone(timeZone: string | undefined): string | undefined {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone });
    return timeZone;
  } catch {
    return undefined;
  }
}

function fmtShortDate(iso: string, timeZone?: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  });
}

function fmtCompactDate(iso: string, timeZone?: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  });
}

function fmtTimeRange(startIso: string, endIso: string, timeZone?: string) {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return "";
  const opts: Intl.DateTimeFormatOptions = {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  };
  return `${s.toLocaleTimeString("en-GB", opts)}–${e.toLocaleTimeString("en-GB", opts)}`;
}

export function AccountPage() {
  const { user, authLoading, logout } = useApp();
  const qc = useQueryClient();

  const [selectedRegId, setSelectedRegId] = useState<string | null>(null);
  const [selectedWeek, setSelectedWeek] = useState<number>(1);
  const [showAllWeeks, setShowAllWeeks] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => rememberVerificationToken(), []);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["account-overview"],
    queryFn: () => apiFetch<AccountOverview>("/api/account/overview"),
    enabled: Boolean(user),
  });

  const regs = data?.registrations ?? [];
  const activeReg = useMemo(() => {
    if (regs.length === 0) return null;
    return regs.find((r) => r.id === selectedRegId) ?? regs[0]!;
  }, [regs, selectedRegId]);

  const sessions = activeReg?.sessions ?? [];
  const lessonZone = safeZone(activeReg?.timezone);
  const completedCount = sessions.filter((s) => s.studentMarkedDone).length;
  const verifiedCount = sessions.filter((s) => s.meetVerificationStatus === "verified").length;
  const progressRatio = sessions.length > 0 ? completedCount / sessions.length : 0;

  const nextSession = useMemo(() => {
    const now = Date.now();
    return (
      sessions.find((s) => !s.studentMarkedDone && Date.parse(s.scheduledEnd) >= now) ??
      sessions.find((s) => !s.studentMarkedDone) ??
      sessions[sessions.length - 1] ??
      null
    );
  }, [sessions]);

  useEffect(() => {
    if (nextSession) {
      setSelectedWeek(nextSession.weekNumber);
    } else {
      setSelectedWeek(1);
    }
  }, [activeReg?.id, nextSession?.weekNumber]);

  const sessionsByWeek = useMemo(() => {
    const grouped = new Map<number, LessonSessionDto[]>();
    for (const s of sessions) {
      const arr = grouped.get(s.weekNumber) ?? [];
      arr.push(s);
      grouped.set(s.weekNumber, arr);
    }
    return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
  }, [sessions]);

  const totalWeeks = sessionsByWeek.length || 12;
  const currentWeekSessions = useMemo(
    () => sessions.filter((s) => s.weekNumber === selectedWeek),
    [sessions, selectedWeek],
  );

  // Extract distinct recurring weekday slots cleanly from week 1 (never fragile slice(0, 7))
  const recurringSlots = useMemo(() => {
    const week1 = sessions.filter((s) => s.weekNumber === 1);
    const source = week1.length > 0 ? week1 : sessions.slice(0, 3);
    const seen = new Map<string, { dayName: string; time: string; mins: number }>();
    for (const s of source) {
      const d = new Date(s.scheduledStart);
      if (Number.isNaN(d.getTime())) continue;
      const wd = d.toLocaleDateString("en-GB", { weekday: "long", timeZone: lessonZone });
      if (!seen.has(wd)) {
        seen.set(wd, {
          dayName: wd,
          time: fmtTimeRange(s.scheduledStart, s.scheduledEnd, lessonZone),
          mins: s.allottedMinutes,
        });
      }
    }
    return Array.from(seen.values());
  }, [sessions, lessonZone]);

  const handleToggleDone = async (session: LessonSessionDto) => {
    const nextDone = !session.studentMarkedDone;
    setTogglingId(session.id);

    qc.setQueryData<AccountOverview>(["account-overview"], (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        registrations: prev.registrations.map((r) => ({
          ...r,
          sessions: r.sessions.map((s) =>
            s.id === session.id
              ? {
                  ...s,
                  studentMarkedDone: nextDone,
                  studentMarkedAt: nextDone ? new Date().toISOString() : null,
                }
              : s,
          ),
        })),
      };
    });

    try {
      await apiFetch(`/api/account/sessions/${session.id}/toggle`, {
        method: "PATCH",
        body: JSON.stringify({ completed: nextDone }),
      });
      toast.success(
        nextDone
          ? `Class ${String(session.sessionNumber).padStart(2, "0")} marked complete`
          : `Class ${String(session.sessionNumber).padStart(2, "0")} unmarked`,
      );
    } catch (err) {
      void qc.invalidateQueries({ queryKey: ["account-overview"] });
      toast.error(err instanceof Error ? err.message : "Could not update class status.");
    } finally {
      setTogglingId(null);
    }
  };

  const handleJoinMeet = async (session: LessonSessionDto) => {
    window.open(session.meetUrl, "_blank", "noopener,noreferrer");
    try {
      const res = await apiFetch<{
        meetJoinedAt: string;
        meetVerificationStatus: string;
      }>(`/api/account/sessions/${session.id}/join`, {
        method: "POST",
      });
      qc.setQueryData<AccountOverview>(["account-overview"], (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          registrations: prev.registrations.map((r) => ({
            ...r,
            sessions: r.sessions.map((s) =>
              s.id === session.id
                ? {
                    ...s,
                    meetJoinedAt: res.meetJoinedAt,
                    meetVerificationStatus: res.meetVerificationStatus,
                  }
                : s,
            ),
          })),
        };
      });
      toast.info(`Lesson room opened for Class ${session.sessionNumber}.`);
    } catch {
      // Meet tab already opened
    }
  };

  const handleSyncMeet = async (session: LessonSessionDto) => {
    setSyncingId(session.id);
    try {
      const res = await apiFetch<{
        meetVerifiedMinutes: number;
        meetVerificationStatus: string;
        note: string;
      }>(`/api/account/sessions/${session.id}/sync-meet`, {
        method: "POST",
      });
      qc.setQueryData<AccountOverview>(["account-overview"], (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          registrations: prev.registrations.map((r) => ({
            ...r,
            sessions: r.sessions.map((s) =>
              s.id === session.id
                ? {
                    ...s,
                    meetVerifiedMinutes: res.meetVerifiedMinutes,
                    meetVerificationStatus: res.meetVerificationStatus,
                  }
                : s,
            ),
          })),
        };
      });
      toast.info(res.note);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sync lesson attendance.");
    } finally {
      setSyncingId(null);
    }
  };

  const handleCopyMeet = async (session: LessonSessionDto) => {
    try {
      await navigator.clipboard.writeText(session.meetUrl);
      setCopiedId(session.id);
      window.setTimeout(() => setCopiedId((cur) => (cur === session.id ? null : cur)), 1500);
      toast.success("Lesson link copied");
    } catch {
      toast.info(session.meetUrl);
    }
  };

  if (authLoading) {
    return (
      <main id="main-content" className="min-h-svh bg-[var(--canvas)]">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-10 py-10 space-y-8 animate-pulse">
          <div className="h-[240px] rounded-2xl bg-[var(--surface-subtle)]" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-8 h-72 rounded-2xl bg-[var(--surface-subtle)]" />
            <div className="lg:col-span-4 h-72 rounded-2xl bg-[var(--surface-subtle)]" />
          </div>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main
        id="main-content"
        className="min-h-svh bg-[var(--canvas)] flex flex-col items-center justify-center px-5 py-20 text-center space-y-5"
      >
        <AppLink to="/" className="inline-flex items-center gap-2.5 mb-2">
          <BrandMark size={30} />
          <span className="font-editorial text-[20px] text-[var(--ink)]">Shared Soundz</span>
        </AppLink>
        <p className="text-[13px] font-medium text-[var(--brass)]">Student Studio</p>
        <h1 className="font-editorial text-[44px] leading-[1.06] text-[var(--ink)]">
          Sign in to your studio.
        </h1>
        <p className="text-[15px] text-[var(--ink-muted)] max-w-sm leading-relaxed">
          Access your 12-week timetable, private Google Meet rooms, class progress, and store
          orders.
        </p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <AppLink to="/login" className="btn-primary">
            Sign in
            <ArrowUpRight className="h-4 w-4" />
          </AppLink>
          <AppLink to="/" className="btn-secondary">
            Return to site
          </AppLink>
        </div>
      </main>
    );
  }

  const heroImage =
    activeReg?.instrument === "violin" ? "/images/violin-lessons.jpg" : "/images/piano-lessons.jpg";
  const visibleSessions = showAllWeeks ? sessions : currentWeekSessions;

  return (
    <div className="min-h-svh bg-[var(--canvas)] text-[var(--ink)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-[var(--stage)] focus:px-4 focus:py-2.5 focus:text-[13px] focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <main
        id="main-content"
        className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-10 py-6 md:py-10 space-y-8"
      >
        {/* 1. Calm Conservatory Student Header */}
        <section className="relative rounded-2xl overflow-hidden bg-[var(--stage)] text-[var(--ink-on-dark)] border border-[var(--line-strong)]">
          <ConservatoryImage
            src={heroImage}
            alt=""
            aria-hidden="true"
            loading="eager"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-35"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[var(--stage)] via-[var(--stage)]/90 to-[var(--stage)]/65"
          />

          <div className="relative z-10 p-6 sm:p-8 lg:p-10 space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <AppLink to="/" className="inline-flex items-center gap-2.5 text-left">
                  <BrandMark inverted size={26} />
                  <span className="font-editorial text-[19px] text-white">Shared Soundz</span>
                </AppLink>
                <span aria-hidden="true" className="text-white/25">
                  /
                </span>
                <span className="text-[12.5px] font-medium text-[var(--champagne)]">
                  {activeReg ? activeReg.programmeTitle : "Student Studio"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {regs.length > 1 && (
                  <Select
                    ariaLabel="Switch enrolment"
                    value={activeReg?.id ?? ""}
                    onChange={setSelectedRegId}
                    variant="dark"
                    shape="pill"
                    align="end"
                    minMenuWidth={220}
                    options={regs.map((r) => ({
                      value: r.id,
                      label: r.programmeTitle,
                    }))}
                  />
                )}
                <AppLink
                  to="/academy/register"
                  className="inline-flex items-center gap-1.5 h-9 rounded-full bg-[var(--stage-elevated)] border border-white/20 px-3.5 text-[12.5px] font-medium text-white hover:bg-white/15 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Enrol
                </AppLink>
                {user.role === "admin" && (
                  <AppLink
                    to="/admin"
                    className="inline-flex items-center gap-1.5 h-9 rounded-full bg-[var(--stage-elevated)] border border-white/20 px-3.5 text-[12.5px] font-medium text-[var(--champagne)] hover:bg-white/15 transition-colors"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Admin
                  </AppLink>
                )}
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-1.5 h-9 rounded-full border border-white/20 px-3.5 text-[12.5px] font-medium text-white/85 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
              <div className="lg:col-span-7 space-y-2">
                <h1 className="font-editorial text-[clamp(36px,4.5vw,54px)] leading-[1.04] text-white">
                  {user.name}
                </h1>
                <p className="text-[14px] text-[var(--ink-on-dark-muted)] flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span>{user.email}</span>
                  {activeReg && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeReg.preferredDays}, {activeReg.preferredTime}
                      </span>
                    </>
                  )}
                  {(activeReg?.timezone || user.timezone) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{activeReg?.timezone || user.timezone}</span>
                    </>
                  )}
                </p>
              </div>

              {activeReg && nextSession ? (
                <div className="lg:col-span-5 rounded-xl bg-[var(--stage-elevated)] border border-[var(--line-dark)] p-5 space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-medium text-[var(--champagne)]">
                        Up Next · Week {String(nextSession.weekNumber).padStart(2, "0")}, Class{" "}
                        {String(nextSession.sessionNumber).padStart(2, "0")}
                      </span>
                      <span className="font-data text-[var(--ink-on-dark-muted)]">
                        {nextSession.allottedMinutes}m
                      </span>
                    </div>
                    <div className="text-[16px] font-medium text-white leading-snug">
                      {nextSession.topic}
                    </div>
                    <div className="font-data text-[12.5px] text-[var(--ink-on-dark-muted)]">
                      {fmtShortDate(nextSession.scheduledStart, lessonZone)} ·{" "}
                      {fmtTimeRange(nextSession.scheduledStart, nextSession.scheduledEnd, lessonZone)}
                    </div>
                  </div>

                  {nextSession.meetUrl ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleJoinMeet(nextSession)}
                      className="btn-on-dark flex-1 !min-h-10 !py-2"
                    >
                      <Video className="h-4 w-4" strokeWidth={2} />
                      <span>Join lesson</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyMeet(nextSession)}
                      aria-label="Copy lesson link"
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/20 text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      {copiedId === nextSession.id ? (
                        <Check className="h-4 w-4 text-[var(--champagne)]" strokeWidth={2.2} />
                      ) : (
                        <Copy className="h-4 w-4" strokeWidth={1.8} />
                      )}
                    </button>
                  </div>
                  ) : (
                    <p className="text-[13px] leading-relaxed text-[var(--ink-on-dark-muted)]">
                      Your coordinator will add the lesson link here before class.
                    </p>
                  )}
                </div>
              ) : (
                <div className="lg:col-span-5 flex lg:justify-end">
                  <AppLink to="/academy/register" className="btn-on-dark">
                    Begin a 12-Week Term
                    <ArrowUpRight className="h-4 w-4" />
                  </AppLink>
                </div>
              )}
            </div>

            {activeReg && (
              <div className="pt-5 border-t border-[var(--line-dark)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-[var(--ink-on-dark-muted)]">
                  <span>
                    Term:{" "}
                    <strong className="font-medium text-white">
                      {fmtCompactDate(activeReg.termStart, lessonZone)} — {fmtCompactDate(activeReg.termEnd, lessonZone)}
                    </strong>
                  </span>
                  <span className="font-data">
                    {activeReg.programmeDuration} ·{" "}
                    {Math.round((sessions.length * activeReg.allottedMinutes) / 60)} hrs
                  </span>
                </div>

                <div className="flex items-center gap-3 sm:min-w-[240px]">
                  <div className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full w-full origin-left rounded-full bg-[var(--champagne)] transition-transform duration-200"
                      style={{ transform: `scaleX(${progressRatio})` }}
                    />
                  </div>
                  <span className="font-data text-[12.5px] font-medium text-white shrink-0">
                    {completedCount}/{sessions.length}
                  </span>
                </div>
              </div>
            )}
          </div>
        </section>

        <VerifyEmailBanner />

        {/* 2. Error / Loading / Main Workspace */}
        {isError ? (
          <section className="rounded-2xl border border-[var(--status-danger)]/30 bg-[var(--surface)] p-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-[var(--status-danger)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-editorial text-[24px] text-[var(--ink)]">
                  Unable to load your studio records
                </h2>
                <p className="text-[14px] text-[var(--ink-muted)]">
                  We could not reach the server to fetch your timetable and orders.
                </p>
              </div>
            </div>
            <button type="button" onClick={() => void refetch()} className="btn-secondary">
              Retry
            </button>
          </section>
        ) : isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
            <div className="lg:col-span-8 h-80 rounded-2xl bg-[var(--surface-subtle)]" />
            <div className="lg:col-span-4 h-80 rounded-2xl bg-[var(--surface-subtle)]" />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* LEFT MAIN STAGE (8 cols): Focused Weekly Lesson Timeline */}
            <div className="lg:col-span-8 space-y-6">
              {activeReg && sessions.length > 0 ? (
                <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h2 className="font-editorial text-[28px] leading-tight text-[var(--ink)]">
                        Class Timeline
                      </h2>
                      <p className="text-[13.5px] text-[var(--ink-muted)] mt-0.5">
                        Review weekly lessons, check off completed classes, and join your lessons.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!showAllWeeks && (
                        <div className="inline-flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--canvas)] p-1">
                          <button
                            type="button"
                            disabled={selectedWeek <= 1}
                            onClick={() => setSelectedWeek((w) => Math.max(1, w - 1))}
                            aria-label="Previous week"
                            className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface)] disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </button>
                          <Select
                            ariaLabel="Select term week"
                            value={String(selectedWeek)}
                            onChange={(next) => setSelectedWeek(Number(next))}
                            variant="ghost"
                            shape="pill"
                            minMenuWidth={172}
                            className="font-data"
                            menuClassName="font-data"
                            options={sessionsByWeek.map(([weekNum, items]) => {
                              const doneInWeek = items.filter((s) => s.studentMarkedDone).length;
                              return {
                                value: String(weekNum),
                                label: `Week ${String(weekNum).padStart(2, "0")} (${doneInWeek}/${items.length})`,
                              };
                            })}
                          />
                          <button
                            type="button"
                            disabled={selectedWeek >= totalWeeks}
                            onClick={() => setSelectedWeek((w) => Math.min(totalWeeks, w + 1))}
                            aria-label="Next week"
                            className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--surface)] disabled:opacity-35 cursor-pointer"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowAllWeeks((v) => !v)}
                        className="btn-secondary !min-h-10 !py-1.5 !px-3.5 !text-[13px]"
                      >
                        {showAllWeeks
                          ? `Focus Week ${String(selectedWeek).padStart(2, "0")}`
                          : `All ${sessions.length} classes`}
                      </button>
                    </div>
                  </div>

                  {/* Lesson Rows (clean focused view or compact all-classes index) */}
                  <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                    {visibleSessions.map((session) => {
                      const done = session.studentMarkedDone;
                      const isNext = nextSession?.id === session.id && !done;
                      return (
                        <div
                          key={session.id}
                          className="py-5 first:pt-5 last:pb-1 flex flex-col gap-3"
                        >
                          <div className="flex items-start gap-3.5">
                            <button
                              type="button"
                              disabled={togglingId === session.id}
                              onClick={() => void handleToggleDone(session)}
                              aria-label={
                                done
                                  ? `Unmark Class ${session.sessionNumber} as completed`
                                  : `Mark Class ${session.sessionNumber} as completed`
                              }
                              aria-pressed={done}
                              className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border transition-colors cursor-pointer ${
                                done
                                  ? "bg-[var(--accent)] border-[var(--accent)] text-white"
                                  : "bg-[var(--surface)] border-[var(--line-strong)] text-transparent hover:border-[var(--accent)]"
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                            </button>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 font-data text-[12px] text-[var(--ink-muted)]">
                                  <span>
                                    Week {String(session.weekNumber).padStart(2, "0")} · Class{" "}
                                    {String(session.sessionNumber).padStart(2, "0")}
                                  </span>
                                  {isNext && (
                                    <span className="rounded-full bg-[var(--accent-soft)] text-[var(--accent)] px-2 py-0.5 font-sans text-[11px] font-medium">
                                      Up next
                                    </span>
                                  )}
                                </div>
                                <MeetStatusText session={session} />
                              </div>

                              <h3
                                className={`text-[16px] leading-snug ${
                                  done
                                    ? "line-through text-[var(--ink-muted)]"
                                    : "text-[var(--ink)] font-medium"
                                }`}
                              >
                                {session.topic}
                              </h3>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--ink-muted)] font-data">
                                <span>{fmtShortDate(session.scheduledStart, lessonZone)}</span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5" />
                                  {fmtTimeRange(session.scheduledStart, session.scheduledEnd, lessonZone)} (
                                  {session.allottedMinutes}m)
                                </span>
                              </div>
                            </div>
                          </div>

                          {!showAllWeeks && !session.meetUrl && (
                            <p className="pl-9 text-[13px] text-[var(--ink-muted)]">
                              Lesson link coming soon
                            </p>
                          )}
                          {!showAllWeeks && session.meetUrl && (
                            <div className="pl-9 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleJoinMeet(session)}
                                className="btn-dark !min-h-9 !py-1.5 !px-3.5 !text-[12.5px]"
                              >
                                <Video className="h-3.5 w-3.5 text-[var(--champagne)]" />
                                <span>Join lesson</span>
                                <ArrowUpRight className="h-3 w-3 opacity-75" />
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleCopyMeet(session)}
                                className="btn-secondary !min-h-9 !py-1.5 !px-3 !text-[12.5px]"
                              >
                                {copiedId === session.id ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-[var(--accent)]" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    <span>Copy link</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                disabled={syncingId === session.id}
                                onClick={() => void handleSyncMeet(session)}
                                className="inline-flex items-center gap-1.5 min-h-9 rounded-full px-3 text-[12.5px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-45 cursor-pointer"
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${
                                    syncingId === session.id ? "animate-spin" : ""
                                  }`}
                                />
                                <span>Sync attendance</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : (
                <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-8 space-y-3">
                  <h2 className="font-editorial text-[28px] leading-tight text-[var(--ink)]">
                    Your studio timetable awaits.
                  </h2>
                  <p className="text-[14.5px] text-[var(--ink-muted)] max-w-md leading-relaxed">
                    Once your enrolment payment is confirmed, your 12-week schedule and student
                    checklist appear here. Your coordinator then adds your lesson link.
                  </p>
                  <div className="pt-2">
                    <AppLink to="/academy" className="btn-primary">
                      Explore Academy Programmes
                    </AppLink>
                  </div>
                </section>
              )}
            </div>

            {/* RIGHT SIDEBAR (4 cols): Weekly Schedule, Teacher, Store Orders */}
            <aside className="lg:col-span-4 space-y-5">
              {activeReg && (
                <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-editorial text-[24px] leading-none text-[var(--ink)]">
                      Weekly Schedule
                    </h2>
                    <span className="font-data text-[12px] text-[var(--ink-muted)]">
                      {activeReg.allottedMinutes}m / class
                    </span>
                  </div>

                  {recurringSlots.length > 0 && (
                    <div className="space-y-2">
                      {recurringSlots.map((slot) => (
                        <div
                          key={slot.dayName}
                          className="rounded-xl bg-[var(--stage)] text-white px-4 py-2.5 flex items-center justify-between gap-3"
                        >
                          <span className="text-[13.5px] font-medium">{slot.dayName}</span>
                          <span className="font-data text-[12.5px] text-[var(--champagne)]">
                            {slot.time}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <dl className="divide-y divide-[var(--line)] border-t border-[var(--line)] text-[13px]">
                    <div className="py-2.5 flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">Preferred</dt>
                      <dd className="font-medium text-right text-[var(--ink)]">
                        {activeReg.preferredDays} · {activeReg.preferredTime}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">Attendance synced</dt>
                      <dd className="font-data font-medium text-[var(--ink)]">
                        {verifiedCount} / {sessions.length}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">Tuition Paid</dt>
                      <dd className="font-data font-medium text-[var(--ink)]">
                        {formatMoney(activeReg.amount, activeReg.currency as Currency)}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">Reference</dt>
                      <dd className="font-data text-[12px] text-[var(--ink)]">
                        {activeReg.reference}
                      </dd>
                    </div>
                  </dl>
                </section>
              )}

              {activeReg?.assignedTeacher && (
                <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-2">
                  <div className="text-[12px] font-medium text-[var(--brass)]">Assigned Teacher</div>
                  <div className="font-editorial text-[24px] leading-tight text-[var(--ink)]">
                    {activeReg.assignedTeacher.fullName}
                  </div>
                  <p className="text-[13px] text-[var(--ink-2)] leading-relaxed">
                    {activeReg.assignedTeacher.qualifications}
                  </p>
                  <div className="text-[12px] text-[var(--ink-muted)]">
                    {activeReg.assignedTeacher.country}
                  </div>
                </section>
              )}

              <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-editorial text-[24px] leading-none text-[var(--ink)]">
                    Instrument Orders
                  </h2>
                  <AppLink
                    to="/store"
                    className="inline-flex items-center gap-0.5 text-[12.5px] font-medium text-[var(--accent)] hover:underline"
                  >
                    Store
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </AppLink>
                </div>

                {(data?.orders ?? []).length === 0 ? (
                  <p className="text-[13.5px] text-[var(--ink-muted)] leading-relaxed">
                    No instruments ordered yet. Inspected pianos, violins, and accessories ship
                    across Nigeria and worldwide.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                    {data?.orders.map((o) => (
                      <div key={o.id} className="py-3 space-y-1 text-[13px]">
                        <div className="flex justify-between gap-2 font-medium">
                          <span className="font-data text-[12px] text-[var(--ink)]">
                            {o.reference}
                          </span>
                          <span className="font-data text-[var(--ink)]">
                            {formatMoney(o.total, o.currency as Currency)}
                          </span>
                        </div>
                        <div className="text-[12.5px] text-[var(--ink-muted)] line-clamp-1">
                          {o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                        </div>
                        <div className="text-[12px] font-medium capitalize text-[var(--accent)]">
                          {o.paymentStatus} · {o.orderStatus.replace(/_/g, " ")}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <ChangePasswordCard />
            </aside>
          </div>
        )}

        {/* Quiet Portal Footer */}
        <footer className="pt-5 pb-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3 text-[12.5px] text-[var(--ink-muted)]">
          <span>© {new Date().getFullYear()} Shared Soundz Musical Consult</span>
          <div className="flex items-center gap-4">
            <AppLink to="/" className="hover:text-[var(--ink)] transition-colors">
              Website
            </AppLink>
            <AppLink to="/academy" className="hover:text-[var(--ink)] transition-colors">
              Academy
            </AppLink>
            <AppLink to="/store" className="hover:text-[var(--ink)] transition-colors">
              Store
            </AppLink>
            <AppLink to="/contact" className="hover:text-[var(--ink)] transition-colors">
              Support
            </AppLink>
          </div>
        </footer>
      </main>
    </div>
  );
}

function MeetStatusText({ session }: { session: LessonSessionDto }) {
  const status = session.meetVerificationStatus;
  if (status === "verified") {
    return (
      <span className="font-data text-[12px] font-medium text-[var(--status-ok)]">
        Verified · {session.meetVerifiedMinutes ?? session.allottedMinutes}/{session.allottedMinutes}m
      </span>
    );
  }
  if (status === "in_progress") {
    return (
      <span className="font-data text-[12px] font-medium text-[var(--ink)]">
        In session
        {session.meetVerifiedMinutes ? ` · ${session.meetVerifiedMinutes}m` : ""}
      </span>
    );
  }
  if (status === "short_session") {
    return (
      <span className="font-data text-[12px] font-medium text-[var(--status-warn)]">
        Short session · {session.meetVerifiedMinutes ?? 0}/{session.allottedMinutes}m
      </span>
    );
  }
  return (
    <span className="font-data text-[12px] text-[var(--ink-muted)]">
      {session.allottedMinutes}m allotted
    </span>
  );
}

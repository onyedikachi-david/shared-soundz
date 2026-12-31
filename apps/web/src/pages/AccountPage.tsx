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
import { AppLink, ConservatoryImage } from "@/components/StudioPrimitives.tsx";
import { PageHero } from "@/components/Paper.tsx";
import { ChangePasswordCard } from "@/components/ChangePasswordCard.tsx";
import { LessonMoveForm } from "@/components/LessonMoveForm.tsx";
import { LessonTimesPicker } from "@/components/LessonTimesPicker.tsx";
import { PortalHeader } from "@/components/PortalHeader.tsx";
import { Select } from "@/components/Select.tsx";
import { TeacherReviewCard } from "@/components/TeacherReviewCard.tsx";
import { rememberVerificationToken, VerifyEmailBanner } from "@/components/VerifyEmailBanner.tsx";
import { apiFetch } from "@/lib/api.ts";
import { homeFor, useApp } from "@/lib/context.tsx";
import {
  formatDays,
  formatInstant,
  formatStartTime,
  SCHOOL_TIMEZONE,
  scheduleOf,
  slotsFromText,
  type LessonSlots,
} from "@/lib/schedule.ts";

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
  originalStart: string;
  requestedStart: string;
  moveNote: string;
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
  scheduleStatus: "requested" | "proposed" | "approved" | string;
  proposedDays: string;
  proposedTime: string;
  scheduleNote: string;
  createdAt: string;
  termStart: string;
  termEnd: string;
  allottedMinutes: number;
  assignedTeacher: {
    fullName: string;
    qualifications: string;
    country: string;
    photoUrl: string;
  } | null;
  sessions: LessonSessionDto[];
  review: { rating: number; comment: string } | null;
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

const isUnpaid = (r: AccountRegistrationDto) =>
  r.enrolmentStatus === "awaiting_payment" &&
  (r.paymentStatus === "pending" || r.paymentStatus === "failed");

function courseOption(r: AccountRegistrationDto) {
  const note =
    r.enrolmentStatus === "cancelled" ? " (cancelled)" : isUnpaid(r) ? " (not paid)" : "";
  return { value: r.id, label: r.programmeTitle + note };
}

function paymentLabel(r: AccountRegistrationDto) {
  if (r.paymentStatus === "paid") return "You paid";
  if (r.paymentStatus === "refunded") return "Refunded";
  return isUnpaid(r) ? "To pay" : "Price";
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
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  };
  return `${s.toLocaleTimeString("en-GB", opts)} to ${e.toLocaleTimeString("en-GB", opts)}`;
}

export function AccountPage() {
  const { user, authLoading } = useApp();
  const qc = useQueryClient();

  const [selectedRegId, setSelectedRegId] = useState<string | null>(null);
  const [selectedWeek, setSelectedWeek] = useState<number>(1);
  const [showAllWeeks, setShowAllWeeks] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [choosingTimes, setChoosingTimes] = useState(false);
  const [savingTimes, setSavingTimes] = useState(false);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [savingMove, setSavingMove] = useState(false);
  const [paying, setPaying] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => rememberVerificationToken(), []);

  // Pressing Back on the payment page can bring this page back exactly as it was left
  useEffect(() => {
    const reset = () => setPaying(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["account-overview"],
    queryFn: () => apiFetch<AccountOverview>("/api/account/overview"),
    enabled: Boolean(user),
  });

  const regs = data?.registrations ?? [];
  const activeReg = useMemo(() => {
    if (regs.length === 0) return null;
    // A paid course comes before a newer one that was left unpaid or cancelled
    return (
      regs.find((r) => r.id === selectedRegId) ??
      regs.find((r) => r.paymentStatus === "paid" && r.enrolmentStatus !== "cancelled") ??
      regs.find(isUnpaid) ??
      regs[0]!
    );
  }, [regs, selectedRegId]);

  const cancelled = activeReg?.enrolmentStatus === "cancelled";
  const unpaid = activeReg ? isUnpaid(activeReg) : false;
  const sessions = useMemo(
    () => (cancelled ? [] : (activeReg?.sessions ?? [])),
    [cancelled, activeReg],
  );
  const timesOpen =
    activeReg?.paymentStatus === "paid" &&
    activeReg.enrolmentStatus !== "cancelled" &&
    activeReg.enrolmentStatus !== "completed" &&
    activeReg.scheduleStatus !== "approved";
  const suggested = timesOpen && activeReg.scheduleStatus === "proposed";
  const lessonZone = safeZone(activeReg?.timezone);
  const completedCount = sessions.filter((s) => s.studentMarkedDone).length;
  const verifiedCount = sessions.filter((s) => s.meetVerificationStatus === "verified").length;
  const progressRatio = sessions.length > 0 ? completedCount / sessions.length : 0;

  const nextSession = useMemo(() => {
    const now = Date.now();
    // A moved lesson can come before or after its number suggests
    const open = sessions
      .filter((s) => !s.studentMarkedDone)
      .sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));
    return (
      open.find((s) => Date.parse(s.scheduledEnd) >= now) ??
      open[0] ??
      sessions[sessions.length - 1] ??
      null
    );
  }, [sessions]);

  // Lessons that are over but were never ticked hold up the teacher's pay
  const untickedPast = sessions.filter(
    (s) => !s.studentMarkedDone && Date.parse(s.scheduledEnd) < Date.now(),
  );

  const finished =
    activeReg?.enrolmentStatus === "completed" ||
    (sessions.length > 0 &&
      sessions.every((s) => s.studentMarkedDone || Date.parse(s.scheduledEnd) < Date.now()));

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

  const recurringSlots = useMemo(() => {
    // Lessons moved once are left out, so they do not look like a weekly time
    const source = sessions.filter((s) => !s.originalStart);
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

  useEffect(() => setChoosingTimes(false), [activeReg?.id]);

  const sendLessonTimes = async (action: "accept" | "request", days: string, time: string) => {
    if (!activeReg) return;
    setSavingTimes(true);
    try {
      await apiFetch(`/api/account/registrations/${activeReg.id}/lesson-times`, {
        method: "POST",
        body: JSON.stringify({ action, days, time }),
      });
      toast.success(
        action === "accept"
          ? "Your lessons are booked."
          : "Sent. We will email you once a teacher is confirmed.",
      );
      setChoosingTimes(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send your lesson times.");
    } finally {
      await qc.invalidateQueries({ queryKey: ["account-overview"] });
      setSavingTimes(false);
    }
  };

  const sendMoveRequest = async (session: LessonSessionDto, start: string, note = "") => {
    setSavingMove(true);
    try {
      await apiFetch(`/api/account/sessions/${session.id}/move-request`, {
        method: "POST",
        body: JSON.stringify({ start, note }),
      });
      toast.success(
        start ? "Sent. The lesson moves once we confirm it." : "The lesson stays where it was.",
      );
      setMovingId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send your request.");
    } finally {
      await qc.invalidateQueries({ queryKey: ["account-overview"] });
      setSavingMove(false);
    }
  };

  const payNow = async (reg: AccountRegistrationDto) => {
    setPaying(true);
    try {
      const res = await apiFetch<{ status: string; reference: string; checkoutUrl?: string | null }>(
        `/api/account/registrations/${reg.id}/pay`,
        { method: "POST" },
      );
      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        return;
      }
      if (res.status !== "paid") {
        // Test payments have no payment page
        await apiFetch("/api/payments/verify", {
          method: "POST",
          body: JSON.stringify({ reference: res.reference }),
        });
      }
      toast.success("Payment received.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open the payment page.");
    }
    await qc.invalidateQueries({ queryKey: ["account-overview"] });
    setPaying(false);
  };

  const openTimesPicker = () => {
    setChoosingTimes(true);
    document.getElementById("your-lessons")?.scrollIntoView({ block: "start" });
  };

  const requestTimes = (slots: LessonSlots) =>
    void sendLessonTimes("request", formatDays(slots.days), formatStartTime(slots.hour!));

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
          ? `Lesson ${session.sessionNumber} marked as done`
          : `Lesson ${session.sessionNumber} is no longer marked as done`,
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
      <main id="main-content" className="min-h-svh bg-[var(--canvas)]">
        <PageHero
          tone="blue"
          title="Your lessons are inside"
          lead="Sign in to see your timetable, join a lesson or follow an order."
          actions={
            <>
              <AppLink to="/login" className="btn-on-dark">
                Sign in
              </AppLink>
              <AppLink to="/" className="textlink">
                Back to the website
              </AppLink>
            </>
          }
        />
      </main>
    );
  }

  const visibleSessions = showAllWeeks ? sessions : currentWeekSessions;

  return (
    <div className="min-h-svh bg-[var(--canvas)] text-[var(--ink)]">
      <PortalHeader label="Account">
        <AppLink to="/store" className="textlink">
          Store
        </AppLink>
        {user.role !== "student" && (
          <AppLink to={homeFor(user.role)} className="textlink">
            {user.role === "admin" ? "Admin" : "Teaching"}
          </AppLink>
        )}
      </PortalHeader>

      <main id="main-content">
        <section className="phero tone-blue">
          <div className="wrap-page phero-in lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
            <div className="min-w-0 space-y-6">
              <h1>Hello, {user.name.split(" ")[0]}</h1>
              {activeReg ? (
                <>
                  <p className="lead !mt-0">
                    {activeReg.programmeTitle}
                    {!timesOpen && !unpaid && !cancelled &&
                      `. ${activeReg.preferredDays} at ${activeReg.preferredTime}, ${activeReg.timezone || user.timezone} time`}
                    .
                  </p>
                  {sessions.length > 0 && (
                  <div className="max-w-md space-y-2.5">
                    <div
                      role="progressbar"
                      aria-label="Lessons done"
                      aria-valuemin={0}
                      aria-valuemax={sessions.length}
                      aria-valuenow={completedCount}
                      className="h-4 rounded-full bg-[var(--stage)] overflow-hidden"
                    >
                      <div
                        className="h-full w-full origin-left bg-[var(--pear)] transition-transform duration-200"
                        style={{ transform: `scaleX(${progressRatio})` }}
                      />
                    </div>
                    <p className="text-[17px] font-semibold">
                      {completedCount} of {sessions.length} lessons done. Term {finished ? "ended" : "ends"}{" "}
                      {fmtCompactDate(activeReg.termEnd, lessonZone)}.
                    </p>
                  </div>
                  )}
                </>
              ) : (
                <p className="lead !mt-0">You have no lessons booked yet.</p>
              )}
              <div className="flex flex-wrap items-center gap-4">
                {regs.length > 1 && (
                  <Select
                    ariaLabel="Switch course"
                    value={activeReg?.id ?? ""}
                    onChange={setSelectedRegId}
                    variant="dark"
                    shape="pill"
                    minMenuWidth={220}
                    className="!w-auto"
                    options={regs.map(courseOption)}
                  />
                )}
                {!finished && (
                  <AppLink
                    to="/academy/register"
                    className={activeReg ? "textlink" : "btn-on-dark"}
                  >
                    {activeReg ? "Book another course" : "Book your lessons"}
                  </AppLink>
                )}
              </div>
            </div>

            {activeReg && timesOpen && (
              <div className="paper tone-pear px-8 py-12 sm:p-14 space-y-5">
                <h2 className="text-[20px] font-semibold">
                  {suggested ? "Can you do these times instead?" : "We are checking your times"}
                </h2>
                <p className="text-[clamp(1.625rem,2.6vw,2.375rem)] font-bold leading-[1.05] tracking-tight">
                  {suggested ? activeReg.proposedDays : activeReg.preferredDays}{" "}
                  <span className="whitespace-nowrap">
                    at {suggested ? activeReg.proposedTime : activeReg.preferredTime}
                  </span>
                </p>
                <p className="text-[17px]">
                  {activeReg.timezone} time
                  {suggested && activeReg.assignedTeacher
                    ? `, with ${activeReg.assignedTeacher.fullName}`
                    : ""}
                  .
                </p>
                {suggested && activeReg.scheduleNote && (
                  <p className="text-[17px] whitespace-pre-line">“{activeReg.scheduleNote}”</p>
                )}
                {!suggested && (
                  <p className="text-[17px]">
                    We will email you once a teacher is confirmed, or suggest other times.
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-5">
                  {suggested && (
                    <button
                      type="button"
                      disabled={savingTimes}
                      onClick={() =>
                        void sendLessonTimes("accept", activeReg.proposedDays, activeReg.proposedTime)
                      }
                      className="btn-primary"
                    >
                      Accept these times
                    </button>
                  )}
                  <button type="button" onClick={openTimesPicker} className="textlink">
                    Choose other times
                  </button>
                </div>
              </div>
            )}

            {activeReg && unpaid && (
              <div className="paper tone-pear px-8 py-12 sm:p-14 space-y-5">
                <h2 className="text-[20px] font-semibold">You have not paid for this course yet</h2>
                <p className="price-xl">
                  {formatMoney(activeReg.amount, activeReg.currency as Currency)}
                </p>
                <p className="text-[17px]">
                  {activeReg.assignedTeacher
                    ? `${activeReg.preferredDays} at ${activeReg.preferredTime} with ${activeReg.assignedTeacher.fullName}. The times are yours once you have paid.`
                    : `You asked for ${activeReg.preferredDays} at ${activeReg.preferredTime}. We look for a teacher once you have paid.`}
                </p>
                <button
                  type="button"
                  disabled={paying}
                  onClick={() => void payNow(activeReg)}
                  className="btn-primary"
                >
                  {paying ? "Opening payment…" : "Pay now"}
                </button>
              </div>
            )}

            {activeReg && cancelled && (
              <div className="paper tone-pear px-8 py-12 sm:p-14 space-y-5">
                <h2 className="text-[clamp(1.625rem,2.6vw,2.375rem)] font-bold leading-[1.05] tracking-tight">
                  This course was cancelled
                </h2>
                <p className="text-[17px]">
                  {activeReg.paymentStatus === "refunded"
                    ? "There are no more lessons, and your payment was refunded."
                    : activeReg.paymentStatus === "paid"
                      ? "There are no more lessons. Contact us about your payment, or if this is a mistake."
                      : "You were not charged. Contact us if this is a mistake."}
                </p>
                <AppLink to="/contact" className="btn-primary">
                  Contact us
                </AppLink>
              </div>
            )}

            {activeReg && finished && (
              <div className="paper tone-pear px-8 py-12 sm:p-14 space-y-5">
                <h2 className="text-[clamp(1.875rem,3vw,2.75rem)] font-bold leading-[1.02] tracking-tight">
                  Your term has finished
                </h2>
                <p className="text-[18px]">
                  Keep the same days, or pick new ones for your next course.
                </p>
                <AppLink to="/academy/register" className="btn-primary">
                  Book your next course
                </AppLink>
              </div>
            )}

            {activeReg && nextSession && !finished && (
              <div className="paper tone-pear px-8 py-12 sm:p-14 space-y-5">
                <h2 className="text-[20px] font-semibold">Your next lesson</h2>
                <p className="text-[clamp(1.875rem,3vw,2.75rem)] font-bold leading-[1.02] tracking-tight">
                  {new Date(nextSession.scheduledStart).toLocaleDateString("en-GB", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    timeZone: lessonZone,
                  })}
                {" "}
                  <span className="whitespace-nowrap">
                    at{" "}
                    {new Date(nextSession.scheduledStart).toLocaleTimeString("en-GB", {
                      hour: "numeric",
                      minute: "2-digit",
                      hour12: true,
                      timeZone: lessonZone,
                    })}
                  </span>
                </p>
                <p className="text-[18px]">{nextSession.topic}</p>
                {nextSession.meetUrl ? (
                  <button
                    type="button"
                    onClick={() => void handleJoinMeet(nextSession)}
                    className="btn-primary"
                  >
                    <Video className="h-4 w-4" aria-hidden="true" />
                    Join lesson
                  </button>
                ) : (
                  <p className="text-[16px] font-semibold">
                    Your lesson link will appear here before class.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        <div className="wrap-page py-12 md:py-16 space-y-10">
        <VerifyEmailBanner />

        {untickedPast[0] && (
          <section className="card p-6 sm:px-8 flex flex-wrap items-center justify-between gap-5">
            <div className="space-y-1">
              <h2 className="text-[20px] font-semibold">
                Did lesson {untickedPast[0].sessionNumber} happen?
              </h2>
              <p className="text-[16px]">
                {formatInstant(untickedPast[0].scheduledStart, lessonZone ?? SCHOOL_TIMEZONE)}.
                Teachers are paid for the lessons you confirm.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                disabled={togglingId !== null}
                onClick={() => void handleToggleDone(untickedPast[0]!)}
                className="btn-primary"
              >
                Yes, it happened
              </button>
              <AppLink to="/contact" className="textlink">
                No, tell us
              </AppLink>
            </div>
          </section>
        )}

        {/* 2. Error / Loading / Main Workspace */}
        {isError ? (
          <section className="rounded-2xl border border-[var(--status-danger)]/30 bg-[var(--surface)] p-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-[var(--status-danger)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-editorial text-[24px] text-[var(--ink)]">
                  Unable to load your studio records
                </h2>
                <p className="text-[15.5px] text-[var(--ink-muted)]">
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
            <div id="your-lessons" className="lg:col-span-8 space-y-6 min-w-0 scroll-mt-28">
              {activeReg && timesOpen ? (
                choosingTimes ? (
                  <LessonTimesPicker
                    key={activeReg.id}
                    initial={slotsFromText(activeReg.preferredDays, activeReg.preferredTime)}
                    perWeek={scheduleOf({ duration: activeReg.programmeDuration, lessonFrequency: activeReg.lessonFrequency }).sessionsPerWeek}
                    minutes={activeReg.allottedMinutes}
                    timeZone={activeReg.timezone}
                    saving={savingTimes}
                    onSubmit={requestTimes}
                    onCancel={() => setChoosingTimes(false)}
                  />
                ) : (
                  <section className="space-y-5">
                    <h2 className="h-section">Your lessons</h2>
                    <p className="text-[18px] text-[var(--ink-2)] max-w-[44ch] leading-relaxed">
                      Your full timetable appears here once your lesson times are confirmed.
                    </p>
                  </section>
                )
              ) : activeReg && sessions.length > 0 ? (
                <section className="space-y-6">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h2 className="h-section">Your lessons</h2>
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
                                label: `Week ${weekNum} (${doneInWeek} of ${items.length} done)`,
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
                        className="btn-secondary !min-h-10 !py-1.5 !px-3.5 !text-[14.5px]"
                      >
                        {showAllWeeks
                          ? `Show week ${selectedWeek}`
                          : `Show all ${sessions.length}`}
                      </button>
                    </div>
                  </div>

                  {/* Lesson Rows (clean focused view or compact all-classes index) */}
                  <ol className="card divide-y-2 divide-[var(--line)] px-5 sm:px-7">
                    {visibleSessions.map((session) => {
                      const done = session.studentMarkedDone;
                      const isNext = nextSession?.id === session.id && !done && !finished;
                      const start = new Date(session.scheduledStart);
                      const status = attendanceNote(session);
                      return (
                        <li key={session.id} className="py-6 flex items-start gap-4 sm:gap-6">
                          <div
                            className={`paper datebit ${isNext ? "tone-coral" : done ? "tone-sugar" : "tone-pear"}`}
                          >
                            <span>
                              {start.toLocaleDateString("en-GB", {
                                weekday: "short",
                                timeZone: lessonZone,
                              })}
                            </span>
                            <b>
                              {start.toLocaleDateString("en-GB", {
                                day: "numeric",
                                timeZone: lessonZone,
                              })}
                            </b>
                          </div>
                          <div className="flex-1 min-w-0 space-y-2">
                            <h3 className="text-[19px] font-semibold leading-snug">
                              {session.sessionNumber}. {session.topic}
                            </h3>
                            <p className="text-[16px] text-[var(--ink-2)]">
                              {start.toLocaleDateString("en-GB", {
                                month: "long",
                                timeZone: lessonZone,
                              })}
                              , {fmtTimeRange(session.scheduledStart, session.scheduledEnd, lessonZone)}
                            </p>
                            {session.originalStart && (
                              <p className="text-[15px]">
                                Moved from{" "}
                                {formatInstant(session.originalStart, lessonZone ?? SCHOOL_TIMEZONE)}
                              </p>
                            )}
                            {session.requestedStart && !done && (
                              <p className="text-[16px] font-semibold">
                                You asked to move this to{" "}
                                {formatInstant(session.requestedStart, lessonZone ?? SCHOOL_TIMEZONE)}.
                                We will email you.
                              </p>
                            )}
                            {status && <p className="text-[15px] font-semibold">{status}</p>}
                            {!showAllWeeks && !session.meetUrl && !done && !finished && (
                              <p className="text-[16px] text-[var(--ink-muted)]">
                                Lesson link coming soon
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
                              {!showAllWeeks && session.meetUrl && (
                                <>
                                  {!finished && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => void handleJoinMeet(session)}
                                        className={isNext ? "btn-primary" : "btn-secondary"}
                                      >
                                        Join lesson
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleCopyMeet(session)}
                                        className="textlink"
                                      >
                                        {copiedId === session.id ? "Copied" : "Copy link"}
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    disabled={syncingId === session.id}
                                    onClick={() => void handleSyncMeet(session)}
                                    className="textlink"
                                  >
                                    {syncingId === session.id ? "Checking…" : "Check attendance"}
                                  </button>
                                </>
                              )}
                              {(done || start.getTime() <= Date.now()) && (
                              <button
                                type="button"
                                disabled={togglingId === session.id}
                                onClick={() => void handleToggleDone(session)}
                                aria-pressed={done}
                                aria-label={`Lesson ${session.sessionNumber} done`}
                                className="textlink"
                              >
                                {done ? "Done. Undo?" : "Mark as done"}
                              </button>
                              )}
                              {!done && start.getTime() > Date.now() && movingId !== session.id && (
                                <button
                                  type="button"
                                  disabled={savingMove}
                                  onClick={() =>
                                    session.requestedStart
                                      ? void sendMoveRequest(session, "")
                                      : setMovingId(session.id)
                                  }
                                  aria-label={`${session.requestedStart ? "Cancel request to move" : "Move"} lesson ${session.sessionNumber}`}
                                  className="textlink"
                                >
                                  {session.requestedStart ? "Cancel request" : "Move lesson"}
                                </button>
                              )}
                            </div>
                            {movingId === session.id && (
                              <div className="pt-3">
                                <LessonMoveForm
                                  timeZone={lessonZone ?? SCHOOL_TIMEZONE}
                                  noteLabel="Reason (optional)"
                                  submitLabel="Ask to move"
                                  saving={savingMove}
                                  onSubmit={(at, note) => void sendMoveRequest(session, at, note)}
                                  onCancel={() => setMovingId(null)}
                                />
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              ) : unpaid || cancelled || finished ? (
                <section className="space-y-5">
                  <h2 className="h-section">Your lessons</h2>
                  <p className="text-[18px] text-[var(--ink-2)] max-w-[44ch] leading-relaxed">
                    {!unpaid
                      ? "No lessons are booked for this course."
                      : "Your timetable appears here once you have paid and we have confirmed a teacher."}
                  </p>
                </section>
              ) : (
                <section className="space-y-5">
                  <h2 className="h-section">Nothing on your music stand yet</h2>
                  <p className="text-[18px] text-[var(--ink-2)] max-w-[44ch] leading-relaxed">
                    Pick a course and your own lesson times. Your timetable appears here once you have
                    paid and we have confirmed a teacher.
                  </p>
                  <AppLink to="/academy" className="btn-primary">
                    See the courses
                  </AppLink>
                </section>
              )}
            </div>

            {/* RIGHT SIDEBAR (4 cols): Every week, Teacher, Store Orders */}
            <aside className="lg:col-span-4 space-y-5">
              {activeReg && (
                <section className="card p-5 space-y-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="font-editorial text-[24px] leading-none text-[var(--ink)]">
                      {sessions.length > 0 ? "Every week" : "Your course"}
                    </h2>
                    <span className="font-data text-[14px] text-[var(--ink-muted)]">
                      {activeReg.allottedMinutes} minutes each
                    </span>
                  </div>

                  {recurringSlots.length > 0 && (
                    <div className="space-y-2">
                      {recurringSlots.map((slot) => (
                        <div
                          key={slot.dayName}
                          className="rounded-[14px] bg-[var(--sugar)] px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 font-semibold"
                        >
                          <span>{slot.dayName}</span>
                          <span className="font-data">
                            {slot.time}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <dl className="divide-y divide-[var(--line)] border-t border-[var(--line)] text-[14.5px]">
                    {sessions.length > 0 && (
                      <div className="py-2.5 flex justify-between gap-3">
                        <dt className="text-[var(--ink-muted)]">Attendance checked</dt>
                        <dd className="font-data font-medium text-[var(--ink)]">
                          {verifiedCount} / {sessions.length}
                        </dd>
                      </div>
                    )}
                    <div className="py-2.5 flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">{paymentLabel(activeReg)}</dt>
                      <dd className="font-data font-medium text-[var(--ink)]">
                        {formatMoney(activeReg.amount, activeReg.currency as Currency)}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-3">
                      <dt className="text-[var(--ink-muted)]">Reference</dt>
                      <dd className="font-data text-[14px] text-[var(--ink)]">
                        {activeReg.reference}
                      </dd>
                    </div>
                  </dl>
                </section>
              )}

              {activeReg?.assignedTeacher && !timesOpen && !cancelled && (
                <TeacherReviewCard
                  key={activeReg.id}
                  registrationId={activeReg.id}
                  teacher={activeReg.assignedTeacher}
                  review={activeReg.review}
                  canReview={completedCount > 0}
                />
              )}

              <section className="card p-5 space-y-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-editorial text-[24px] leading-none text-[var(--ink)]">
                    Your orders
                  </h2>
                  <AppLink
                    to="/store"
                    className="inline-flex items-center gap-0.5 text-[14px] font-medium text-[var(--accent)] hover:underline"
                  >
                    Store
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </AppLink>
                </div>

                {(data?.orders ?? []).length === 0 ? (
                  <p className="text-[16px]">Nothing ordered yet.</p>
                ) : (
                  <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
                    {data?.orders.map((o) => (
                      <div key={o.id} className="py-3 space-y-1 text-[14.5px]">
                        <div className="flex justify-between gap-2 font-medium">
                          <span className="font-data text-[14px] text-[var(--ink)]">
                            {o.reference}
                          </span>
                          <span className="font-data text-[var(--ink)]">
                            {formatMoney(o.total, o.currency as Currency)}
                          </span>
                        </div>
                        <div className="text-[14px] text-[var(--ink-muted)] line-clamp-1">
                          {o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                        </div>
                        <div className="text-[14px] font-medium capitalize text-[var(--accent)]">
                          {o.paymentStatus}, {o.orderStatus.replace(/_/g, " ")}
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
        <footer className="pt-5 pb-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3 text-[14px] text-[var(--ink-muted)]">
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
        </div>
      </main>
    </div>
  );
}

function attendanceNote(session: LessonSessionDto): string | null {
  const got = session.meetVerifiedMinutes ?? 0;
  switch (session.meetVerificationStatus) {
    case "verified":
      return `Attended for ${got || session.allottedMinutes} of ${session.allottedMinutes} minutes`;
    case "in_progress":
      return "In progress";
    case "short_session":
      return `Shorter than planned: ${got} of ${session.allottedMinutes} minutes`;
    default:
      return null;
  }
}

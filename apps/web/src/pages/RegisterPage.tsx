import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeft, CreditCard, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { formatMoney, type Currency } from "@shared-soundz/core";
import {
  apiFetch,
  type PaymentVerifyResponse,
  type RegistrationResponse,
  type TeacherOptionDto,
} from "@/lib/api.ts";
import { AppLink } from "@/components/StudioPrimitives.tsx";
import { Select } from "@/components/Select.tsx";
import { PageHero } from "@/components/Paper.tsx";
import { LessonWeekPicker } from "@/components/LessonWeekPicker.tsx";
import { TeacherPicker, type TeacherChoice } from "@/components/TeacherPicker.tsx";
import { useApp } from "@/lib/context.tsx";
import {
  courseLabel,
  courseName,
  formatDays,
  formatHour,
  formatStartTime,
  isFreeAt,
  isTimezone,
  registerLink,
  scheduleOf,
  slotsFromQuery,
  timezoneFor,
  timezoneOptions,
  type LessonSlots,
} from "@/lib/schedule.ts";

const NONE_OPEN = new Set<string>();

export function RegisterPage() {
  const { bootstrap, currency, setCurrency, user, authLoading, navigate } = useApp();
  const programmes = bootstrap?.programmes ?? [];

  const experienceOptions = useMemo(
    () => [
      { value: "Complete beginner (0–6 months)", label: "Complete beginner (0–6 months)" },
      { value: "Foundational (6 months – 2 years)", label: "Foundational (6 months – 2 years)" },
      {
        value: "Intermediate (2–4 years / Grade 2–4)",
        label: "Intermediate (2–4 years / Grade 2–4)",
      },
      { value: "Advanced (4+ years / Grade 5+)", label: "Advanced (4+ years / Grade 5+)" },
    ],
    [],
  );

  // Derive available instruments dynamically from active programmes
  const availableInstruments = useMemo(() => {
    const seen: string[] = [];
    for (const p of programmes) {
      const key = p.instrument.toLowerCase();
      if (!seen.includes(key)) seen.push(key);
    }
    return seen.length > 0 ? seen : ["piano", "violin"];
  }, [programmes]);

  const queryParams = useMemo(() => new URLSearchParams(window.location.search), []);
  const queryProgId = queryParams.get("programme") || "";
  const linkTimezone = queryParams.get("tz") || "";
  const queryTimezone = isTimezone(linkTimezone) ? linkTimezone : "";
  const returnReference = queryParams.get("reference") || "";
  const returnCheckoutState = queryParams.get("checkout") || "";

  const [selectedInstrument, setSelectedInstrument] = useState<string>("piano");
  const [programmeId, setProgrammeId] = useState<string>(queryProgId);
  const initialisedProgRef = useRef(false);

  // Sync programme selection once bootstrap programmes arrive
  useEffect(() => {
    if (programmes.length === 0 || initialisedProgRef.current) return;
    const fromUrl = queryProgId ? programmes.find((p) => p.id === queryProgId) : undefined;
    const chosen = fromUrl ?? programmes[0]!;
    setSelectedInstrument(chosen.instrument.toLowerCase());
    setProgrammeId(chosen.id);
    // A link can carry more days than the course has lessons
    setSlots((s) => ({ ...s, days: s.days.slice(-scheduleOf(chosen).sessionsPerWeek) }));
    initialisedProgRef.current = true;
  }, [programmes, queryProgId]);

  const [fullName, setFullName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [country, setCountry] = useState(user?.country ?? "");
  const [timezone, setTimezone] = useState<string>(
    () => queryTimezone || timezoneFor(user),
  );
  const zoneOptions = useMemo(() => timezoneOptions(timezone), [timezone]);
  const [previousExperience, setPreviousExperience] = useState("Complete beginner (0–6 months)");
  const [slots, setSlots] = useState<LessonSlots>(() => slotsFromQuery(queryParams));
  const preferredDays = formatDays(slots.days);
  const preferredTime = slots.hour === null ? "" : formatStartTime(slots.hour);
  const [teacherId, setTeacherId] = useState(queryParams.get("teacher") ?? "");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [forChild, setForChild] = useState(false);
  const [childName, setChildName] = useState("");
  const [childAge, setChildAge] = useState("");

  // Hydrate student profile fields when user loads asynchronously
  const hydratedUserRef = useRef(false);
  useEffect(() => {
    if (!user || hydratedUserRef.current) return;
    hydratedUserRef.current = true;
    setFullName((v) => v || user.name || "");
    setEmail((v) => v || user.email || "");
    setPhone((v) => v || user.phone || "");
    setCountry((v) => v || user.country || "");
    if (!queryTimezone) setTimezone(timezoneFor(user));
  }, [user, queryTimezone]);

  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [pendingReg, setPendingReg] = useState<RegistrationResponse | null>(null);
  const [confirmedReceipt, setConfirmedReceipt] = useState<{
    reference: string;
    programmeTitle: string;
    teacherName: string;
    amount: number;
    currency: Currency;
    email: string;
    preferredDays: string;
    preferredTime: string;
    timezone: string;
  } | null>(null);
  const [returnNotice, setReturnNotice] = useState<{
    tone: "pending" | "cancelled" | "failed";
    reference: string;
    message: string;
  } | null>(null);

  // Reconcile return from hosted Bachs checkout (?reference=...&checkout=success|cancelled)
  const returnHandledRef = useRef(false);
  useEffect(() => {
    if (!returnReference || returnHandledRef.current) return;
    returnHandledRef.current = true;

    if (returnCheckoutState === "cancelled") {
      setReturnNotice({
        tone: "cancelled",
        reference: returnReference,
        message:
          "Checkout was cancelled before payment completed. Your registration remains unpaid until checkout is finished.",
      });
      return;
    }

    if (returnCheckoutState === "success") {
      void verifyReturnedReference(returnReference);
    }
  }, [returnReference, returnCheckoutState]);

  const verifyReturnedReference = async (reference: string) => {
    setVerifying(true);
    try {
      const res = await fetch("/api/payments/verify", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reference }),
      });
      const data = (await res.json().catch(() => ({}))) as PaymentVerifyResponse;
      if (res.ok && data.ok && data.status === "paid") {
        setReturnNotice(null);
        setConfirmedReceipt({
          reference: data.reference,
          programmeTitle: data.details?.programmeTitle || "Online Music Programme",
          teacherName: data.details?.teacherName ?? "",
          amount: data.amount ?? 0,
          currency: data.currency ?? currency,
          email: data.details?.email || email,
          preferredDays: data.details?.preferredDays || preferredDays,
          preferredTime: data.details?.preferredTime || preferredTime,
          timezone: data.details?.timezone || timezone,
        });
        toast.success("Payment received. Your receipt is on its way by email.");
        return;
      }
      if (res.status === 202 || data.status === "pending") {
        setReturnNotice({
          tone: "pending",
          reference,
          message:
            data.error ||
            "Your payment is still being confirmed. Check again in a few seconds.",
        });
        return;
      }
      setReturnNotice({
        tone: "failed",
        reference,
        message:
          data.error ||
          "Payment could not be verified. Your registration remains pending.",
      });
    } catch (err) {
      setReturnNotice({
        tone: "pending",
        reference,
        message:
          err instanceof Error
            ? err.message
            : "Could not verify payment status right now. Please try checking again.",
      });
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (pendingReg || confirmedReceipt || returnNotice) {
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth";
      window.scrollTo({ top: 0, behavior });
    }
  }, [pendingReg, confirmedReceipt, returnNotice]);

  const instrumentProgrammes = programmes.filter(
    (p) => p.instrument.toLowerCase() === selectedInstrument,
  );
  const selectedProgramme =
    programmes.find((p) => p.id === programmeId) ?? instrumentProgrammes[0];
  const schedule = selectedProgramme ? scheduleOf(selectedProgramme) : null;
  const perWeek = schedule?.sessionsPerWeek ?? 2;

  const optionsQ = useQuery({
    queryKey: ["teacher-options", selectedProgramme?.id, timezone, user?.id],
    queryFn: () =>
      apiFetch<{ teachers: TeacherOptionDto[] }>(
        `/api/programmes/${selectedProgramme!.id}/teachers?tz=${encodeURIComponent(timezone)}`,
      ),
    enabled: Boolean(selectedProgramme) && !authLoading,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const teachers = useMemo<TeacherChoice[]>(
    () =>
      (optionsQ.data?.teachers ?? []).flatMap((o) => {
        const t = bootstrap?.faculty.find((f) => f.id === o.id);
        return t ? [{ ...t, ...o, reviewCount: t.reviews }] : [];
      }),
    [optionsQ.data, bootstrap],
  );
  // Until a teacher opens their calendar, the school matches students by hand
  const choosesTeacher = teachers.length > 0;
  const teacher = teachers.find((t) => t.id === teacherId);
  const open = useMemo(
    () =>
      choosesTeacher
        ? new Set(teacher ? teacher.open : teachers.flatMap((t) => t.open))
        : undefined,
    [choosesTeacher, teacher, teachers],
  );
  const timesReady = slots.hour !== null && slots.days.length === perWeek;

  // Lets go of times that somebody else has taken, or that the chosen teacher does not have
  useEffect(() => {
    if (!open || optionsQ.isPlaceholderData) return;
    setSlots((s) => {
      const days = s.days.filter((d) => open.has(`${d}-${s.hour}`));
      return days.length === s.days.length ? s : { hour: days.length ? s.hour : null, days };
    });
  }, [open, optionsQ.isPlaceholderData]);

  const toStep = (id: string) =>
    document.getElementById(id)?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });

  const chooseTeacher = (id: string) => {
    setTeacherId(id);
    const next = teachers.find((t) => t.id === id);
    if (next && !(timesReady && isFreeAt(next.open, slots))) toStep("lesson-week");
  };

  const selectProgramme = (id: string) => {
    setProgrammeId(id);
    const next = programmes.find((p) => p.id === id);
    if (next) setSlots((s) => ({ ...s, days: s.days.slice(-scheduleOf(next).sessionsPerWeek) }));
  };

  const handleInstrumentChange = (inst: string) => {
    setSelectedInstrument(inst);
    const first = programmes.find((p) => p.instrument.toLowerCase() === inst);
    if (first) selectProgramme(first.id);
  };

  const handleCreateRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProgramme) return;
    if (slots.hour === null || slots.days.length !== perWeek) {
      const left = perWeek - (slots.hour === null ? 0 : slots.days.length);
      toast.error(`Choose ${left} more lesson ${left === 1 ? "day" : "days"} on the timetable.`);
      toStep("lesson-week");
      return;
    }
    if (!optionsQ.data) {
      toast.error("We are still loading our teachers’ free times. Try again in a moment.");
      void optionsQ.refetch();
      return;
    }
    if (choosesTeacher && !teacher) {
      toast.error("Choose a teacher.");
      toStep("teachers");
      return;
    }
    if (teacher && !user) {
      // Everything chosen so far waits in the link
      const back = registerLink(selectedProgramme.id, slots, timezone, teacher.id);
      navigate(`/login?mode=register&next=${encodeURIComponent(back)}`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<RegistrationResponse>("/api/registrations", {
        method: "POST",
        body: JSON.stringify({
          programmeId: selectedProgramme.id,
          fullName,
          email,
          phone,
          country,
          timezone,
          previousExperience,
          preferredDays,
          preferredTime,
          additionalInfo: forChild
            ? `Student: ${childName.trim()}, age ${childAge}. Booked by a parent or guardian.\n${additionalInfo}`.trim()
            : additionalInfo,
          currency,
          ...(teacher ? { teacherId: teacher.id } : {}),
        }),
      });
      setPendingReg(res);
      if (res.payment.checkoutUrl) {
        window.location.href = res.payment.checkoutUrl;
      } else {
        toast.info("Registration saved. Complete payment below to confirm your seat.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not submit registration.");
      // Somebody may have taken the times a moment ago
      void optionsQ.refetch();
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyPayment = async (outcome: "paid" | "failed") => {
    if (!pendingReg) return;
    setVerifying(true);
    try {
      const res = await apiFetch<PaymentVerifyResponse>("/api/payments/verify", {
        method: "POST",
        body: JSON.stringify({
          reference: pendingReg.reference,
          sandboxOutcome: outcome,
        }),
      });
      if (res.ok && res.status === "paid") {
        setConfirmedReceipt({
          reference: res.reference,
          programmeTitle: res.details?.programmeTitle || pendingReg.programmeTitle,
          teacherName: res.details?.teacherName ?? "",
          amount: res.amount ?? pendingReg.amount,
          currency: res.currency ?? pendingReg.currency,
          email: res.details?.email || email,
          preferredDays: res.details?.preferredDays || preferredDays,
          preferredTime: res.details?.preferredTime || preferredTime,
          timezone: res.details?.timezone || timezone,
        });
        toast.success("Payment received. Your receipt is on its way by email.");
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Payment could not be verified. Your registration remains pending.",
      );
    } finally {
      setVerifying(false);
    }
  };

  if (confirmedReceipt) {
    return (
      <>
        <PageHero
          compact
          tone="pear"
          title={confirmedReceipt.teacherName ? "You are booked" : "Thank you. Now we find your teacher."}
          lead="Payment received."
        />
        <div className="wrap-page py-14 md:py-20">
        <div className="card max-w-3xl p-7 md:p-10 space-y-6">
          <p className="text-[15px] text-[var(--ink-muted)] leading-relaxed">
            Your registration for{" "}
            <strong className="text-[var(--ink)]">{confirmedReceipt.programmeTitle}</strong> is paid.{" "}
            {confirmedReceipt.teacherName ? (
              <>
                <strong className="text-[var(--ink)]">{confirmedReceipt.teacherName}</strong> has been
                told, and your timetable is ready.
              </>
            ) : (
              <>
                We will email{" "}
                <strong className="text-[var(--ink)]">{confirmedReceipt.email}</strong> once a teacher
                is confirmed for your times, or suggest others if nobody is free.
              </>
            )}
          </p>
          <dl className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-[15.5px]">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[var(--ink-muted)]">Transaction Reference</dt>
              <dd className="font-data text-[14.5px] font-medium text-[var(--ink)]">
                {confirmedReceipt.reference}
              </dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[var(--ink-muted)]">Amount Paid</dt>
              <dd className="font-data font-medium text-[var(--ink)]">
                {formatMoney(confirmedReceipt.amount, confirmedReceipt.currency)}
              </dd>
            </div>
            {confirmedReceipt.preferredDays && (
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-[var(--ink-muted)]">
                  {confirmedReceipt.teacherName ? "Your lessons" : "Times you asked for"}
                </dt>
                <dd className="text-right text-[var(--ink)]">
                  {confirmedReceipt.preferredDays} at {confirmedReceipt.preferredTime} (
                  {confirmedReceipt.timezone})
                </dd>
              </div>
            )}
          </dl>
          <div className="flex flex-wrap gap-3 pt-2">
            {user ? (
              <AppLink to="/account" className="btn-primary">
                Open My Studio
              </AppLink>
            ) : (
              <AppLink to="/login" className="btn-primary">
                Create Account to Track Lessons
              </AppLink>
            )}
            <AppLink to="/store" className="btn-secondary">
              Visit Instrument Store
            </AppLink>
          </div>
        </div>
      </div>
      </>
    );
  }

  return (
    <>
      <PageHero
        compact
        tone="blue"
        title="Choose your lessons"
        lead="Pick a course, your times and your teacher."
      />
      <div className="wrap-page py-14 md:py-20">
      {returnNotice ? (
        <div className="max-w-2xl mx-auto card p-8 space-y-5">
          <div className="inline-flex items-center gap-2 text-[14.5px] font-medium text-[var(--status-warn)]">
            <ShieldAlert className="h-4 w-4" />
            {returnNotice.tone === "pending"
              ? "Confirming Payment"
              : returnNotice.tone === "cancelled"
                ? "Checkout Cancelled"
                : "Payment Not Confirmed"}
          </div>
          <h2 className="font-editorial text-[28px] leading-snug text-[var(--ink)]">
            {returnNotice.tone === "pending"
              ? "Waiting for payment confirmation"
              : "Your registration is still unpaid"}
          </h2>
          <p className="text-[16px] text-[var(--ink-muted)] leading-relaxed">
            Reference:{" "}
            <strong className="font-data text-[var(--ink)]">{returnNotice.reference}</strong>.{" "}
            {returnNotice.message}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            {returnNotice.tone === "pending" && (
              <button
                type="button"
                disabled={verifying}
                onClick={() => void verifyReturnedReference(returnNotice.reference)}
                className="btn-primary"
              >
                {verifying ? "Checking…" : "Check Payment Status"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setReturnNotice(null);
                window.history.replaceState({}, "", "/academy/register");
              }}
              className="btn-secondary"
            >
              Start a New Registration
            </button>
          </div>
        </div>
      ) : pendingReg ? (
        <div className="max-w-2xl mx-auto card p-8 space-y-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="inline-flex items-center gap-2 text-[14.5px] font-medium text-[var(--status-warn)]">
              <ShieldAlert className="h-4 w-4" />
              Awaiting Payment (Not Confirmed)
            </div>
            <button
              type="button"
              disabled={verifying}
              onClick={() => setPendingReg(null)}
              className="inline-flex items-center gap-1.5 text-[14.5px] font-medium text-[var(--ink-2)] hover:text-[var(--accent)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Edit details
            </button>
          </div>

          <h2 className="font-editorial text-[28px] leading-snug text-[var(--ink)]">
            Complete your enrolment payment
          </h2>
          <p className="text-[16px] text-[var(--ink-muted)] leading-relaxed">
            Your registration reference is{" "}
            <strong className="font-data text-[var(--ink)]">{pendingReg.reference}</strong>.
            Unpaid registrations remain pending until payment is verified.
          </p>

          <dl className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-[15.5px]">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[var(--ink-muted)]">Programme</dt>
              <dd className="font-medium text-[var(--ink)]">{pendingReg.programmeTitle}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[var(--ink-muted)]">Student</dt>
              <dd className="text-[var(--ink)]">
                {forChild ? childName : fullName} ({email})
              </dd>
            </div>
            <div className="py-3 flex justify-between gap-4 text-[17px] font-semibold">
              <dt>Total Due</dt>
              <dd className="font-data text-[var(--ink)]">
                {formatMoney(pendingReg.amount, pendingReg.currency)}
              </dd>
            </div>
          </dl>

          {pendingReg.payment.mode === "sandbox" && (
            <div className="rounded-xl bg-[var(--brass-soft)] border border-[var(--brass)]/25 p-3.5 text-[14.5px] text-[var(--ink-2)]">
              Test payment mode is currently active on this server. Confirm below to verify your
              registration.
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={verifying}
              onClick={() => void handleVerifyPayment("paid")}
              className="btn-primary"
            >
              <CreditCard className="h-4 w-4" />
              {verifying
                ? "Verifying…"
                : `Pay ${formatMoney(pendingReg.amount, pendingReg.currency)} Now`}
            </button>
            {import.meta.env.DEV && pendingReg.payment.mode === "sandbox" && (
              <button
                type="button"
                disabled={verifying}
                onClick={() => void handleVerifyPayment("failed")}
                className="btn-secondary"
              >
                Simulate Failed Payment (Dev)
              </button>
            )}
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleCreateRegistration(e)}
          className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-12 xl:gap-20 items-start"
        >
          {/* Left Registration Steps */}
          <div className="min-w-0 space-y-16">
            <section className="space-y-6">
              <h2 className="h-block">What do you want to learn?</h2>
              <div role="radiogroup" aria-label="Instrument" className="flex flex-wrap gap-3">
                {availableInstruments.map((inst) => (
                  <button
                    key={inst}
                    type="button"
                    role="radio"
                    aria-checked={selectedInstrument === inst}
                    onClick={() => handleInstrumentChange(inst)}
                    className="pick capitalize"
                  >
                    {inst}
                  </button>
                ))}
              </div>
              <div role="radiogroup" aria-label="Course" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {instrumentProgrammes.map((p) => {
                  const pace = scheduleOf(p);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={p.id === selectedProgramme?.id}
                      onClick={() => selectProgramme(p.id)}
                      className="pick pick--tall"
                    >
                      <span>{courseLabel(p, programmes)}</span>
                      <span className="text-[1.75rem] font-bold leading-none tracking-tight">
                        {formatMoney(currency === "USD" ? p.feeUsd : p.feeNgn, currency)}
                      </span>
                      <span className="text-[15px] font-medium leading-snug">
                        {pace.sessionsPerWeek} {pace.sessionsPerWeek === 1 ? "lesson" : "lessons"} a week, {pace.allottedMinutes} minutes
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-6">
              <h2 className="h-block">When suits you?</h2>
              <div className="max-w-sm">
                <Field label="Your time zone">
                  <Select
                    ariaLabel="Your time zone"
                    value={timezone}
                    onChange={setTimezone}
                    options={zoneOptions}
                    searchable
                    searchPlaceholder="Search time zones…"
                  />
                </Field>
              </div>
              <div id="lesson-week" className="scroll-mt-24 space-y-4">
                {teacher && (
                  <p className="flex flex-wrap items-center gap-x-4 text-[17px] font-semibold">
                    Showing when {teacher.fullName} is free.
                    <button type="button" className="textlink" onClick={() => setTeacherId("")}>
                      Show every teacher
                    </button>
                  </p>
                )}
                <LessonWeekPicker
                  slots={slots}
                  onChange={setSlots}
                  perWeek={perWeek}
                  minutes={schedule?.allottedMinutes ?? 45}
                  open={optionsQ.isLoading ? NONE_OPEN : open}
                />
                {optionsQ.isError && (
                  <p role="alert" className="text-[16px]">
                    We could not load our teachers’ free times.{" "}
                    <button type="button" className="textlink" onClick={() => void optionsQ.refetch()}>
                      Try again
                    </button>
                  </p>
                )}
              </div>
            </section>

            {optionsQ.isLoading ? (
              <section className="space-y-6" aria-busy="true">
                <h2 className="h-block">Choose your teacher</h2>
                <div className="grid gap-5 xl:grid-cols-2 animate-pulse">
                  {[0, 1].map((i) => (
                    <div key={i} className="h-60 rounded-[20px] bg-[var(--surface-subtle)]" />
                  ))}
                </div>
              </section>
            ) : (
              choosesTeacher && (
                <section id="teachers" className="space-y-6 scroll-mt-24">
                  <h2 className="h-block">Choose your teacher</h2>
                  <TeacherPicker
                    teachers={teachers}
                    slots={slots}
                    ready={timesReady}
                    chosenId={teacherId}
                    onChoose={chooseTeacher}
                  />
                </section>
              )
            )}

            {(!choosesTeacher || user) && (
            <section className="space-y-6">
              <h2 className="h-block">Who are the lessons for?</h2>
              <div role="radiogroup" aria-label="Who are the lessons for?" className="flex flex-wrap gap-3">
                {[false, true].map((child) => (
                  <button
                    key={String(child)}
                    type="button"
                    role="radio"
                    aria-checked={forChild === child}
                    onClick={() => setForChild(child)}
                    className="pick"
                  >
                    {child ? "My child or ward" : "Me"}
                  </button>
                ))}
              </div>
              {forChild && (
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-4">
                  <Field label="Child’s name *">
                    <input
                      required
                      maxLength={80}
                      value={childName}
                      onChange={(e) => setChildName(e.target.value)}
                      className="conservatory-input"
                    />
                  </Field>
                  <Field label="Child’s age *">
                    <input
                      required
                      type="number"
                      min={3}
                      max={17}
                      value={childAge}
                      onChange={(e) => setChildAge(e.target.value)}
                      className="conservatory-input"
                    />
                  </Field>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label={forChild ? "Your name (parent or guardian) *" : "Your name *"}>
                  <input
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Chidinma Okafor"
                    className="conservatory-input"
                  />
                </Field>
                <Field label="Email Address *">
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="conservatory-input"
                  />
                </Field>
                <Field label="Phone / WhatsApp Number *">
                  <input
                    required
                    type="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+234 801 234 5678 or +44..."
                    className="conservatory-input"
                  />
                </Field>
                <Field label="Country of Residence *">
                  <input
                    required
                    autoComplete="country-name"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Nigeria, United Kingdom, USA, Canada…"
                    className="conservatory-input"
                  />
                </Field>
                <Field label={forChild ? "Child’s experience *" : "Your experience *"}>
                  <Select
                    ariaLabel="Previous Musical Experience"
                    value={previousExperience}
                    onChange={setPreviousExperience}
                    options={experienceOptions}
                  />
                </Field>
              </div>

              <Field label="Anything your teacher should know? (optional)">
                <textarea
                  rows={3}
                  value={additionalInfo}
                  onChange={(e) => setAdditionalInfo(e.target.value)}
                  maxLength={800}
                  placeholder="Goals, exams or songs you want to play"
                  className="conservatory-input min-h-[96px]"
                />
              </Field>
            </section>
            )}
          </div>

          <aside className="paper tone-pear px-7 py-11 space-y-6 lg:sticky lg:top-24">
            {selectedProgramme && (
              <div className="space-y-4" aria-live="polite">
                <h2 className="text-[22px] font-semibold leading-snug first-letter:uppercase">
                  {courseName(selectedProgramme, programmes)}
                  {slots.hour !== null && slots.days.length === perWeek
                    ? `, ${formatDays(slots.days, "s")} at ${formatHour(slots.hour)}.`
                    : `. Choose ${perWeek - slots.days.length} more ${perWeek - slots.days.length === 1 ? "day" : "days"}.`}
                </h2>
                <p className="price-xl">
                  {formatMoney(
                    currency === "USD" ? selectedProgramme.feeUsd : selectedProgramme.feeNgn,
                    currency,
                  )}
                </p>
                <p className="text-[16px]">
                  {selectedProgramme.duration}
                  {teacher ? `, with ${teacher.fullName}` : ""}
                </p>
                {choosesTeacher && !teacher && timesReady && (
                  <button type="button" className="textlink" onClick={() => toStep("teachers")}>
                    Now choose your teacher
                  </button>
                )}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <div className="font-semibold mb-2">Pay in</div>
                <div role="radiogroup" aria-label="Billing currency" className="grid grid-cols-2 gap-3">
                  {(["NGN", "USD"] as Currency[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={currency === c}
                      onClick={() => setCurrency(c)}
                      className="pick !px-3"
                    >
                      {c === "NGN" ? "Naira" : "Dollars"}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[15px]">
                {currency === "NGN"
                  ? "Pay by card or Nigerian bank transfer."
                  : "Pay with an international debit or credit card."}
              </p>
            </div>

            <button
              type="submit"
              disabled={submitting || !selectedProgramme}
              className="btn-primary w-full"
            >
              {submitting
                ? "Saving…"
                : choosesTeacher && !user
                  ? "Create an account to book"
                  : "Go to payment"}
            </button>

            <p className="text-[15px]">
              {!choosesTeacher
                ? "After you pay, we confirm these times with a teacher or suggest others."
                : user
                  ? "We keep these times for you for an hour while you pay."
                  : "Your choices will still be here afterwards."}
            </p>
          </aside>
        </form>
      )}
      </div>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[14.5px] font-medium text-[var(--ink)]">{label}</span>
      {children}
    </label>
  );
}

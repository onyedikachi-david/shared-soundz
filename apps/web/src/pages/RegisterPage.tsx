import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, CreditCard, ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { formatMoney, type Currency } from "@shared-soundz/core";
import {
  apiFetch,
  type PaymentVerifyResponse,
  type RegistrationResponse,
} from "@/lib/api.ts";
import { AppLink } from "@/components/StudioPrimitives.tsx";
import { Select } from "@/components/Select.tsx";
import { LessonWeekPicker } from "@/components/LessonWeekPicker.tsx";
import { useApp } from "@/lib/context.tsx";
import {
  detectTimezone,
  formatDays,
  formatStartTime,
  isTimezone,
  PRIORITY_TIMEZONES,
  scheduleOf,
  slotsFromQuery,
  type LessonSlots,
} from "@/lib/schedule.ts";

function buildTimezoneList(): string[] {
  try {
    const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
    const all = intl.supportedValuesOf ? intl.supportedValuesOf("timeZone") : [];
    const rest = all.filter((tz) => !PRIORITY_TIMEZONES.includes(tz));
    return [...PRIORITY_TIMEZONES, ...rest];
  } catch {
    return PRIORITY_TIMEZONES;
  }
}

export function RegisterPage() {
  const { bootstrap, currency, setCurrency, user } = useApp();
  const programmes = bootstrap?.programmes ?? [];

  const timezones = useMemo(() => buildTimezoneList(), []);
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
    initialisedProgRef.current = true;
  }, [programmes, queryProgId]);

  const [fullName, setFullName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [country, setCountry] = useState(user?.country ?? "");
  const [timezone, setTimezone] = useState<string>(
    () => queryTimezone || user?.timezone || detectTimezone(),
  );
  const timezoneOptions = useMemo(
    () =>
      // Browsers can report a zone that is missing from their own list, such as "UTC"
      [...new Set([timezone, ...timezones])].map((tz) => ({
        value: tz,
        label: tz,
        keywords: tz.replace(/[_/]/g, " "),
      })),
    [timezones, timezone],
  );
  const [previousExperience, setPreviousExperience] = useState("Complete beginner (0–6 months)");
  const [slots, setSlots] = useState<LessonSlots>(() => slotsFromQuery(queryParams));
  const preferredDays = formatDays(slots.days);
  const preferredTime = slots.hour === null ? "" : formatStartTime(slots.hour);
  const [additionalInfo, setAdditionalInfo] = useState("");

  // Hydrate student profile fields when user loads asynchronously
  const hydratedUserRef = useRef(false);
  useEffect(() => {
    if (!user || hydratedUserRef.current) return;
    hydratedUserRef.current = true;
    setFullName((v) => v || user.name || "");
    setEmail((v) => v || user.email || "");
    setPhone((v) => v || user.phone || "");
    setCountry((v) => v || user.country || "");
    if (user.timezone && !queryTimezone) setTimezone(user.timezone);
  }, [user, queryTimezone]);

  const [submitting, setSubmitting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [pendingReg, setPendingReg] = useState<RegistrationResponse | null>(null);
  const [confirmedReceipt, setConfirmedReceipt] = useState<{
    reference: string;
    programmeTitle: string;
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
          amount: data.amount ?? 0,
          currency: data.currency ?? currency,
          email: data.details?.email || email,
          preferredDays: data.details?.preferredDays || preferredDays,
          preferredTime: data.details?.preferredTime || preferredTime,
          timezone: data.details?.timezone || timezone,
        });
        toast.success("Payment verified. Your enrolment confirmation email has been sent.");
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
      const left = perWeek - slots.days.length;
      toast.error(`Choose ${left} more lesson ${left === 1 ? "day" : "days"} on the timetable.`);
      document.getElementById("lesson-week")?.scrollIntoView({ block: "center" });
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
          additionalInfo,
          currency,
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
          amount: res.amount ?? pendingReg.amount,
          currency: res.currency ?? pendingReg.currency,
          email: res.details?.email || email,
          preferredDays: res.details?.preferredDays || preferredDays,
          preferredTime: res.details?.preferredTime || preferredTime,
          timezone: res.details?.timezone || timezone,
        });
        toast.success("Payment verified. Your enrolment confirmation email has been sent.");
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
      <div className="mx-auto max-w-2xl px-4 py-14 md:py-20">
        <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--surface)] p-8 md:p-10 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-[var(--status-ok-soft)] text-[var(--status-ok)] px-3.5 py-1 text-[13px] font-medium">
            <CheckCircle2 className="h-4 w-4" />
            Payment Verified · Enrolment Confirmed
          </div>
          <h1 className="font-editorial text-[34px] md:text-[42px] leading-[1.1] text-[var(--ink)]">
            Welcome to Shared Soundz Academy.
          </h1>
          <p className="text-[15px] text-[var(--ink-muted)] leading-relaxed">
            Your registration for{" "}
            <strong className="text-[var(--ink)]">{confirmedReceipt.programmeTitle}</strong> is
            confirmed. An official receipt has been sent to{" "}
            <strong className="text-[var(--ink)]">{confirmedReceipt.email}</strong>.
          </p>
          <dl className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-[14px]">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[var(--ink-muted)]">Transaction Reference</dt>
              <dd className="font-data text-[13px] font-medium text-[var(--ink)]">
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
                <dt className="text-[var(--ink-muted)]">Preferred Schedule</dt>
                <dd className="text-right text-[var(--ink)]">
                  {confirmedReceipt.preferredDays} · {confirmedReceipt.preferredTime} (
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
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-10 py-10 md:py-14 space-y-10">
      <div className="space-y-2.5 pb-6 border-b border-[var(--line)]">
        <p className="text-[13.5px] font-medium text-[var(--brass)]">Online Student Enrolment</p>
        <h1 className="font-editorial text-[clamp(34px,4.4vw,54px)] leading-[1.08] text-[var(--ink)]">
          Enrol in Online Lessons
        </h1>
        <p className="text-[15.5px] text-[var(--ink-muted)] max-w-2xl">
          Choose your instrument and tier, share your preferred weekly schedule and time zone, and
          complete payment to confirm your place.
        </p>
      </div>

      {returnNotice ? (
        <div className="max-w-2xl mx-auto rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-8 space-y-5">
          <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--status-warn)]">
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
          <p className="text-[14.5px] text-[var(--ink-muted)] leading-relaxed">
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
        <div className="max-w-2xl mx-auto rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-8 space-y-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--status-warn)]">
              <ShieldAlert className="h-4 w-4" />
              Awaiting Payment (Not Confirmed)
            </div>
            <button
              type="button"
              disabled={verifying}
              onClick={() => setPendingReg(null)}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-2)] hover:text-[var(--accent)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Edit details
            </button>
          </div>

          <h2 className="font-editorial text-[28px] leading-snug text-[var(--ink)]">
            Complete your enrolment payment
          </h2>
          <p className="text-[14.5px] text-[var(--ink-muted)] leading-relaxed">
            Your registration reference is{" "}
            <strong className="font-data text-[var(--ink)]">{pendingReg.reference}</strong>.
            Unpaid registrations remain pending until payment is verified.
          </p>

          <dl className="divide-y divide-[var(--line)] border-y border-[var(--line)] text-[14px]">
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[var(--ink-muted)]">Programme</dt>
              <dd className="font-medium text-[var(--ink)]">{pendingReg.programmeTitle}</dd>
            </div>
            <div className="py-3 flex justify-between gap-4">
              <dt className="text-[var(--ink-muted)]">Student</dt>
              <dd className="text-[var(--ink)]">
                {fullName} ({email})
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
            <div className="rounded-xl bg-[var(--brass-soft)] border border-[var(--brass)]/25 p-3.5 text-[13px] text-[var(--ink-2)]">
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
          className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start"
        >
          {/* Left Registration Steps */}
          <div className="lg:col-span-8 space-y-10">
            <section className="space-y-5 pb-8 border-b border-[var(--line)]">
              <h2 className="font-editorial text-[24px] text-[var(--ink)]">
                1. Choose instrument and programme
              </h2>

              <div
                role="radiogroup"
                aria-label="Choose instrument"
                className="grid grid-cols-2 sm:grid-cols-3 gap-3"
              >
                {availableInstruments.map((inst) => {
                  const active = selectedInstrument === inst;
                  return (
                    <button
                      key={inst}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleInstrumentChange(inst)}
                      className={`rounded-xl p-4 text-left border transition-colors cursor-pointer ${
                        active
                          ? "bg-[var(--stage)] text-[var(--ink-on-dark)] border-[var(--stage)]"
                          : "bg-[var(--surface)] text-[var(--ink)] border-[var(--line)] hover:border-[var(--line-strong)]"
                      }`}
                    >
                      <div className="text-[12px] opacity-75">Course</div>
                      <div className="text-[17px] font-medium capitalize mt-0.5">
                        Online {inst}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                role="radiogroup"
                aria-label="Choose programme tier"
                className="grid grid-cols-1 md:grid-cols-3 gap-3"
              >
                {instrumentProgrammes.map((p) => {
                  const active = p.id === selectedProgramme?.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => selectProgramme(p.id)}
                      className={`rounded-xl p-4 text-left border transition-colors cursor-pointer ${
                        active
                          ? "bg-[var(--accent-soft)] border-[var(--accent)]"
                          : "bg-[var(--surface)] border-[var(--line)] hover:border-[var(--line-strong)]"
                      }`}
                    >
                      <div className="text-[12px] font-medium capitalize text-[var(--accent)]">
                        {p.tier} tier
                      </div>
                      <div className="font-data font-medium text-[18px] text-[var(--ink)] mt-1">
                        {formatMoney(currency === "USD" ? p.feeUsd : p.feeNgn, currency)}
                      </div>
                      <div className="text-[12.5px] text-[var(--ink-muted)] mt-1">
                        {p.lessonFrequency}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-5">
              <h2 className="font-editorial text-[24px] text-[var(--ink)]">
                2. Student details and preferred schedule
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Full Name *">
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
                <Field label="Time Zone *">
                  <Select
                    ariaLabel="Time Zone"
                    value={timezone}
                    onChange={setTimezone}
                    options={timezoneOptions}
                    searchable
                    searchPlaceholder="Search time zones…"
                  />
                </Field>
                <Field label="Previous Musical Experience *">
                  <Select
                    ariaLabel="Previous Musical Experience"
                    value={previousExperience}
                    onChange={setPreviousExperience}
                    options={experienceOptions}
                  />
                </Field>
              </div>

              <div id="lesson-week" className="py-3">
                <LessonWeekPicker
                  slots={slots}
                  onChange={setSlots}
                  perWeek={perWeek}
                  minutes={schedule?.allottedMinutes ?? 45}
                />
              </div>

              <Field label="Additional Information (Goals, student age, exam targets, or other times you need)">
                <textarea
                  rows={3}
                  value={additionalInfo}
                  onChange={(e) => setAdditionalInfo(e.target.value)}
                  placeholder="Optional notes for your assigned teacher…"
                  className="conservatory-input min-h-[96px]"
                />
              </Field>
            </section>
          </div>

          {/* Right Ebony Summary Rail */}
          <aside className="lg:col-span-4 rounded-2xl bg-[var(--stage)] text-[var(--ink-on-dark)] p-6 md:p-7 space-y-5 lg:sticky lg:top-24">
            <div className="text-[12.5px] font-medium text-[var(--champagne)]">
              Enrolment Summary
            </div>

            {selectedProgramme && (
              <div className="space-y-2.5 border-b border-[var(--line-dark)] pb-5">
                <h2 className="font-editorial text-[22px] leading-snug text-white">
                  {selectedProgramme.title}
                </h2>
                <dl className="text-[13px] text-[var(--ink-on-dark-muted)] space-y-1">
                  <div className="flex justify-between gap-2">
                    <dt>Duration</dt>
                    <dd className="text-white">{selectedProgramme.duration}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>Schedule</dt>
                    <dd className="text-white text-right">{selectedProgramme.lessonFrequency}</dd>
                  </div>
                </dl>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <div className="text-[12px] text-[var(--ink-on-dark-muted)] mb-1.5">Currency</div>
                <div role="radiogroup" aria-label="Billing currency" className="grid grid-cols-2 gap-2">
                  {(["NGN", "USD"] as Currency[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={currency === c}
                      onClick={() => setCurrency(c)}
                      className={`rounded-lg py-2 font-data text-[13px] font-medium border transition-colors cursor-pointer ${
                        currency === c
                          ? "bg-[var(--champagne)] text-[var(--stage)] border-[var(--champagne)]"
                          : "border-white/20 text-white/80 hover:border-white/50"
                      }`}
                    >
                      {c === "NGN" ? "₦ NGN" : "$ USD"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-white/15 bg-white/5 px-3.5 py-2.5 text-[12.5px] text-[var(--ink-on-dark-muted)]">
                <span className="font-medium text-white">Accepted methods:</span>{" "}
                {currency === "NGN"
                  ? "Cards & Nigerian bank transfer"
                  : "International debit & credit cards"}
              </div>
            </div>

            {selectedProgramme && (
              <div className="pt-4 border-t border-[var(--line-dark)] flex items-baseline justify-between">
                <span className="text-[13.5px] text-[var(--ink-on-dark-muted)]">Total Due</span>
                <span className="font-data text-[26px] font-medium text-white">
                  {formatMoney(
                    currency === "USD" ? selectedProgramme.feeUsd : selectedProgramme.feeNgn,
                    currency,
                  )}
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !selectedProgramme}
              className="btn-on-dark w-full"
            >
              {submitting ? "Saving Registration…" : "Proceed to Payment"}
            </button>

            <div className="flex items-start gap-2 text-[12px] text-[var(--ink-on-dark-muted)] leading-relaxed">
              <ShieldCheck className="h-4 w-4 text-[var(--champagne)] shrink-0 mt-0.5" />
              <span>
                Enrolment is confirmed upon verified payment, with an instant email receipt.
              </span>
            </div>
          </aside>
        </form>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[13px] font-medium text-[var(--ink)]">{label}</span>
      {children}
    </label>
  );
}

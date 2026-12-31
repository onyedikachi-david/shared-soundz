import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatMoney } from "@shared-soundz/core";
import { ChangePasswordCard } from "@/components/ChangePasswordCard.tsx";
import { LoadError, PageHero } from "@/components/Paper.tsx";
import { PortalHeader } from "@/components/PortalHeader.tsx";
import { AppLink } from "@/components/StudioPrimitives.tsx";
import { rememberVerificationToken, VerifyEmailBanner } from "@/components/VerifyEmailBanner.tsx";
import { homeFor, useApp } from "@/lib/context.tsx";
import { currentMonth, monthName, opensOn } from "@/lib/teaching.ts";
import { TeacherLessons } from "./teach/TeacherLessons.tsx";
import { TeacherPay } from "./teach/TeacherPay.tsx";
import { TeacherProfile, TeacherTimes } from "./teach/TeacherProfile.tsx";
import { useTeacherAction, type TeacherMe } from "./teach/shared.ts";

const TABS = [
  { id: "lessons", label: "Lessons" },
  { id: "pay", label: "Pay" },
  { id: "times", label: "Times" },
  { id: "profile", label: "Profile" },
] as const;
type Tab = (typeof TABS)[number]["id"];

class ConfirmEmailError extends Error {}

async function loadTeacher(): Promise<TeacherMe> {
  const res = await fetch("/api/teacher/me", { credentials: "include" });
  const data = (await res.json().catch(() => ({}))) as TeacherMe & { error?: string; code?: string };
  if (data.code === "confirm-email") throw new ConfirmEmailError(data.error);
  if (!res.ok) throw new Error(data.error ?? "Could not load your dashboard.");
  return data;
}

export function TeachPage() {
  const { user, authLoading, path, navigate } = useApp();
  const qc = useQueryClient();
  useEffect(() => rememberVerificationToken(), []);

  const meQ = useQuery({
    queryKey: ["teacher-me", user?.emailVerified],
    queryFn: loadTeacher,
    enabled: user?.role === "teacher",
    retry: (count, err) => !(err instanceof ConfirmEmailError) && count < 2,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["teacher-me"] });

  if (!authLoading && user?.role !== "teacher") {
    return (
      <main id="main-content" className="min-h-svh bg-[var(--canvas)]">
        <PageHero
          tone="blue"
          title="Teach with Shared Soundz"
          lead={
            user
              ? "This account is not a teacher account. Sign out to create one."
              : "Sign in to see your students, your times and your pay."
          }
          actions={
            user ? (
              <AppLink to={homeFor(user.role)} className="btn-on-dark">
                Back to your account
              </AppLink>
            ) : (
              <>
                <AppLink to="/login?as=teacher" className="btn-on-dark">
                  Sign in
                </AppLink>
                <AppLink to="/login?mode=register&as=teacher" className="textlink">
                  Create a teacher account
                </AppLink>
              </>
            )
          }
        />
      </main>
    );
  }

  const me = meQ.data;
  const asked = new URLSearchParams(path.split("?")[1] ?? "").get("tab");
  const tab: Tab =
    TABS.find((t) => t.id === asked)?.id ??
    (me && me.profile.reviewStatus === "draft"
      ? me.missing.length === 1 && me.missing[0] === "times"
        ? "times"
        : "profile"
      : "lessons");

  return (
    <div className="min-h-svh bg-[var(--canvas)] text-[var(--ink)]">
      <PortalHeader label="Teacher" />
      <main id="main-content">
        {meQ.error instanceof ConfirmEmailError ? (
          <div className="wrap-page py-16 space-y-8">
            <h1 className="h-section">Confirm your email to continue</h1>
            <p className="text-[18px] max-w-[52ch]">{meQ.error.message}</p>
            <VerifyEmailBanner />
          </div>
        ) : meQ.isError ? (
          <div className="wrap-page py-16">
            <LoadError what="your dashboard" onRetry={() => void meQ.refetch()} />
          </div>
        ) : !me ? (
          <div className="wrap-page py-12 space-y-8 animate-pulse" role="status" aria-label="Loading">
            <div className="h-64 rounded-[20px] bg-[var(--surface-subtle)]" />
            <div className="h-96 rounded-[20px] bg-[var(--surface-subtle)]" />
          </div>
        ) : (
          <>
            <section className="phero tone-blue">
              <div className="wrap-page phero-in lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
                <Greeting me={me} />
                {me.profile.reviewStatus === "approved" ? (
                  <ThisMonth me={me} />
                ) : (
                  <Setup me={me} onSent={refresh} />
                )}
              </div>
            </section>

            <div className="wrap-page py-12 md:py-14 space-y-10">
              <VerifyEmailBanner />
              <nav aria-label="Dashboard" className="flex gap-2 sm:gap-3">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={t.id === tab}
                    onClick={() => navigate(`/teach?tab=${t.id}`)}
                    className="pick max-sm:flex-1 max-sm:!px-2"
                  >
                    {t.label}
                  </button>
                ))}
              </nav>
              {tab === "lessons" && <TeacherLessons me={me} onChanged={refresh} />}
              {tab === "pay" && <TeacherPay me={me} onChanged={refresh} />}
              {tab === "times" && <TeacherTimes me={me} onChanged={refresh} />}
              {tab === "profile" && (
                <div className="grid gap-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] items-start">
                  <TeacherProfile me={me} onChanged={refresh} />
                  <ChangePasswordCard />
                </div>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

function Greeting({ me }: { me: TeacherMe }) {
  const { profile, rating } = me;
  const students = new Set(
    me.lessons.filter((l) => Date.parse(l.end) > Date.now()).map((l) => l.registrationId),
  ).size;
  return (
    <div className="min-w-0 space-y-6">
      <h1>Hello, {profile.fullName.split(" ")[0]}</h1>
      <p className="lead !mt-0">
        {profile.reviewStatus !== "approved"
          ? "Families can book you once your profile is approved."
          : !profile.active
            ? "Your profile is switched off, so families cannot book you. Contact us to change this."
            : profile.availability.length === 0
              ? "Families cannot book you yet. Add the times you can teach."
              : `${students} ${students === 1 ? "student" : "students"} now${rating ? `, rated ${rating.rating} out of 5` : ""}.`}
      </p>
    </div>
  );
}

function ThisMonth({ me }: { me: TeacherMe }) {
  const month = currentMonth();
  const now = me.statements.filter((s) => s.month === month);
  const main = now.find((s) => s.currency === "NGN") ?? now[0];
  const other = now.find((s) => s !== main);
  const ready = me.statements.filter((s) => s.status === "ready" || s.status === "failed");
  return (
    <div className="paper tone-pear px-8 py-12 sm:p-14 space-y-5">
      <h2 className="text-[20px] font-semibold">Your pay for {monthName(month)}</h2>
      <p className="price-xl">{formatMoney(main?.net ?? 0, main?.currency ?? "NGN")}</p>
      {other && <p className="text-[20px] font-bold">and {formatMoney(other.net, other.currency)}</p>}
      <p className="text-[17px]">
        {main
          ? `${now.reduce((n, s) => n + s.taught, 0)} of ${now.reduce((n, s) => n + s.lessons, 0)} lessons confirmed. Withdraw from ${opensOn(month)}, once your students have confirmed them all.`
          : "You have no lessons this month."}
      </p>
      {ready.length > 0 && (
        <AppLink to="/teach?tab=pay" className="btn-primary">
          Withdraw {ready.map((s) => formatMoney(s.net, s.currency)).join(" and ")}
        </AppLink>
      )}
    </div>
  );
}

function Setup({ me, onSent }: { me: TeacherMe; onSent: () => Promise<unknown> }) {
  const [busy, run] = useTeacherAction(onSent);
  if (me.profile.reviewStatus === "submitted") {
    return (
      <div className="paper tone-pear px-8 py-12 sm:p-14 space-y-4">
        <h2 className="text-[clamp(1.625rem,2.6vw,2.375rem)] font-bold leading-[1.05] tracking-tight">
          We are checking your profile
        </h2>
        <p className="text-[17px]">
          You will get an email when it is approved. You can still change it while you wait.
        </p>
      </div>
    );
  }
  const profileLeft = me.missing.filter((m) => m !== "times");
  const timesDone = !me.missing.includes("times");
  const steps = [
    {
      title: "Fill in your profile",
      done: profileLeft.length === 0,
      note: profileLeft.length ? `Still to add: ${profileLeft.join(", ")}` : "Done",
      to: "/teach?tab=profile",
    },
    {
      title: "Choose your times",
      done: timesDone,
      note: timesDone ? "Done" : "The hours families can book",
      to: "/teach?tab=times",
    },
  ];
  return (
    <div className="paper tone-pear px-8 py-12 sm:p-14 space-y-6">
      <h2 className="text-[clamp(1.625rem,2.6vw,2.375rem)] font-bold leading-[1.05] tracking-tight">
        Get ready to be booked
      </h2>
      <ol className="space-y-4">
        {steps.map((s, i) => (
          <li key={s.to} className="flex gap-4">
            <span className="text-[1.75rem] font-extrabold leading-none w-6 shrink-0">{i + 1}</span>
            <div>
              <AppLink to={s.to} className="text-[19px] font-semibold underline underline-offset-4 decoration-2">
                {s.title}
              </AppLink>
              <p className="text-[16px]">{s.note}</p>
            </div>
          </li>
        ))}
      </ol>
      <button
        type="button"
        disabled={busy || me.missing.length > 0}
        onClick={() => void run("POST", "/submit", undefined, "Sent. We will email you.")}
        className="btn-primary"
      >
        {busy ? "Sending…" : "Send for approval"}
      </button>
    </div>
  );
}

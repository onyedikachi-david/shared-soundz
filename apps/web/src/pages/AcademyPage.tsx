import { useEffect, useMemo, useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import { formatMoney, type Currency } from "@shared-soundz/core";
import { Collage, LoadError, PageHero } from "@/components/Paper.tsx";
import { AppLink } from "@/components/StudioPrimitives.tsx";
import type { ProgrammeDto } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";
import { scheduleOf } from "@/lib/schedule.ts";

export function AcademyPage() {
  const { bootstrap, bootstrapLoading, bootstrapError, refetchBootstrap, currency } = useApp();
  const [instrument, setInstrument] = useState<string>("all");
  const [auditioning, setAuditioning] = useState<"piano" | "violin" | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const auditionTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (auditionTimerRef.current !== null) window.clearTimeout(auditionTimerRef.current);
      if (audioRef.current && audioRef.current.state !== "closed") {
        void audioRef.current.close().catch(() => {});
      }
      audioRef.current = null;
    };
  }, []);

  const allProgrammes = bootstrap?.programmes ?? [];

  // Dynamically derive instrument tabs from active programmes so Admin-created courses are always reachable
  const instrumentTabs = useMemo(() => {
    const seen = new Set<string>();
    for (const p of allProgrammes) {
      if (p.instrument) seen.add(p.instrument.toLowerCase());
    }
    return ["all", ...Array.from(seen)];
  }, [allProgrammes]);

  const effectiveInstrument = instrumentTabs.includes(instrument) ? instrument : "all";

  // Explicit opt-in audition ONLY (never plays audio automatically when clicking filter tabs)
  const auditionChord = (kind: "piano" | "violin") => {
    setAuditioning(kind);
    if (auditionTimerRef.current !== null) window.clearTimeout(auditionTimerRef.current);
    auditionTimerRef.current = window.setTimeout(() => {
      auditionTimerRef.current = null;
      setAuditioning(null);
    }, 1050);
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioRef.current) audioRef.current = new Ctor();
      const ctx = audioRef.current;
      if (ctx.state === "suspended") void ctx.resume();
      const notes = kind === "piano" ? [261.63, 329.63, 392.0, 523.25] : [196.0, 293.66, 440.0];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = kind === "piano" ? "triangle" : "sawtooth";
        const start = ctx.currentTime + idx * (kind === "piano" ? 0.08 : 0.14);
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(kind === "piano" ? 0.09 : 0.055, start + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0008, start + 1.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 1.1);
      });
    } catch {
      // Ignore audio restrictions
    }
  };

  const groups = instrumentTabs
    .filter((t) => t !== "all" && (effectiveInstrument === "all" || t === effectiveInstrument))
    .map((t) => ({
      instrument: t,
      courses: allProgrammes.filter((p) => p.instrument.toLowerCase() === t),
    }));

  return (
    <>
      <PageHero
        tone="blue"
        title="Pick a course. Pick your own times."
        lead="Live one-to-one lessons for 12 weeks. You, or a parent, choose the days and the hour."
        actions={
          <div role="group" aria-label="Show courses for" className="flex flex-wrap gap-3">
            {instrumentTabs.map((tab) => (
              <button
                key={tab}
                type="button"
                className="pick capitalize"
                aria-pressed={effectiveInstrument === tab}
                onClick={() => setInstrument(tab)}
              >
                {tab === "all" ? "All courses" : tab}
              </button>
            ))}
          </div>
        }
        aside={
          <Collage
            src="/images/violin-lessons.jpg"
            alt="A violinist playing during a lesson"
            mats={["pear", "coral"]}
          />
        }
      />

      <div className="wrap-page py-16 md:py-24 space-y-24">
        {bootstrapError ? (
          <LoadError what="the courses" onRetry={refetchBootstrap} />
        ) : bootstrapLoading ? (
          <p role="status" className="text-[18px]">
            Loading courses…
          </p>
        ) : groups.length === 0 ? (
          <p className="text-[18px]">Enrolment is closed at the moment. Please check back soon.</p>
        ) : (
          groups.map(({ instrument: name, courses }) => (
            <section key={name} aria-labelledby={`courses-${name}`} className="space-y-10">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <h2 id={`courses-${name}`} className="h-name capitalize">
                  {name}
                </h2>
                {(name === "piano" || name === "violin") && (
                  <button type="button" onClick={() => auditionChord(name)} className="btn-secondary">
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                    {auditioning === name ? "Playing…" : `Hear a ${name}`}
                  </button>
                )}
              </div>
              <div className="courses">
                {courses.map((c, i) => (
                  <CourseSheet key={c.id} course={c} index={i} currency={currency} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </>
  );
}

const TONES = ["tone-pear", "tone-sugar paper--b", "tone-coral"];

function CourseSheet({
  course: c,
  index,
  currency,
}: {
  course: ProgrammeDto;
  index: number;
  currency: Currency;
}) {
  const { sessionsPerWeek, allottedMinutes } = scheduleOf(c);
  return (
    <article id={`prog-${c.id}`} className={`paper course ${TONES[index % 3]} scroll-mt-24`}>
      <h3 className="h-block">{c.title}</h3>
      <p className="price-xl mt-6">
        {formatMoney(currency === "USD" ? c.feeUsd : c.feeNgn, currency)}
      </p>
      <p className="mt-3 text-[17px] font-semibold leading-snug">
        {sessionsPerWeek} {sessionsPerWeek === 1 ? "lesson" : "lessons"} a week, {allottedMinutes} minutes each
      </p>
      <p className="mt-1 text-[16px]">
        {c.duration}, or{" "}
        {currency === "USD" ? formatMoney(c.feeNgn, "NGN") : formatMoney(c.feeUsd, "USD")}
      </p>
      <AppLink to={`/academy/register?programme=${c.id}`} className="btn-primary mt-7">
        Choose times
      </AppLink>
      <details className="fold mt-5 border-t-2 border-[var(--ink)]">
        <summary>What you will learn</summary>
        <div className="space-y-5 pb-3 text-[16px] leading-relaxed">
          <p>{c.overview}</p>
          <ul className="ticks">
            {c.learningObjectives.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </div>
      </details>
      <details className="fold border-t-2 border-[var(--ink)]">
        <summary>What is included and what you need</summary>
        <div className="space-y-4 pb-3 text-[16px]">
          <p>{c.classFormat}</p>
          <h4 className="font-semibold">Included</h4>
          <ul className="ticks">
            {c.benefits.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          <h4 className="font-semibold">You need</h4>
          <ul className="ticks">
            {c.requirements.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      </details>
    </article>
  );
}

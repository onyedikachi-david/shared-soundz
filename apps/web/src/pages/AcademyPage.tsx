import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, Volume2 } from "lucide-react";
import { formatMoney } from "@shared-soundz/core";
import { AppLink } from "@/components/StudioPrimitives.tsx";
import { useApp } from "@/lib/context.tsx";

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
  const programmes = allProgrammes.filter((p) =>
    effectiveInstrument === "all" ? true : p.instrument.toLowerCase() === effectiveInstrument,
  );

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

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 lg:px-10 py-10 md:py-14 space-y-12">
      {/* Compact Editorial Header so courses remain immediately accessible */}
      <section className="space-y-5 pb-8 border-b border-[var(--line)]">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <p className="text-[13.5px] font-medium text-[var(--brass)]">Online Music Academy</p>
            <h1 className="font-editorial text-[clamp(36px,4.5vw,56px)] leading-[1.08] text-[var(--ink)]">
              Live one-on-one programmes.
            </h1>
            <p className="text-[15.5px] text-[var(--ink-muted)] leading-relaxed">
              Structured Beginner, Intermediate, and Premium syllabi scheduled around Nigerian
              (WAT) and international time zones.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {(["piano", "violin"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => auditionChord(kind)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                {auditioning === kind ? `Playing ${kind}…` : `Sample ${kind}`}
              </button>
            ))}
          </div>
        </div>

        {/* Dynamic Instrument Filter Strip */}
        <div
          role="group"
          aria-label="Filter programmes by instrument"
          className="flex flex-wrap items-center gap-2 pt-1"
        >
          {instrumentTabs.map((tab) => {
            const count =
              tab === "all"
                ? allProgrammes.length
                : allProgrammes.filter((p) => p.instrument.toLowerCase() === tab).length;
            const active = effectiveInstrument === tab;
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={active}
                onClick={() => setInstrument(tab)}
                className={`rounded-full px-4 py-2 text-[13.5px] font-medium capitalize transition-colors cursor-pointer ${
                  active
                    ? "bg-[var(--stage)] text-[var(--ink-on-dark)]"
                    : "border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--ink)]"
                }`}
              >
                {tab === "all" ? `All Programmes (${count})` : `${tab} (${count})`}
              </button>
            );
          })}
        </div>
      </section>

      {bootstrapError ? (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-[14.5px] text-[var(--ink-2)]">
            Unable to load academy programmes right now.
          </p>
          <button type="button" onClick={refetchBootstrap} className="btn-secondary">
            Try again
          </button>
        </div>
      ) : bootstrapLoading ? (
        <div className="divide-y divide-[var(--line)] border-b border-[var(--line)] animate-pulse">
          {[1, 2, 3].map((k) => (
            <div key={k} className="py-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-4 space-y-3">
                <div className="h-4 w-28 bg-[var(--surface-subtle)] rounded" />
                <div className="h-7 w-56 bg-[var(--surface-subtle)] rounded" />
              </div>
              <div className="lg:col-span-8 space-y-3">
                <div className="h-4 w-full bg-[var(--surface-subtle)] rounded" />
                <div className="h-4 w-4/5 bg-[var(--surface-subtle)] rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : programmes.length === 0 ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-10 text-center space-y-3">
          <h2 className="font-editorial text-[26px] text-[var(--ink)]">
            No active programmes in this category
          </h2>
          <p className="text-[14.5px] text-[var(--ink-muted)]">
            Check all available instruments or contact admissions for upcoming term dates.
          </p>
          {effectiveInstrument !== "all" && (
            <button
              type="button"
              onClick={() => setInstrument("all")}
              className="btn-secondary mt-2"
            >
              Show all programmes
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Compact At-a-Glance Tier Comparison Table */}
          <section aria-label="Programme comparison table" className="space-y-3">
            <h2 className="text-[14px] font-medium text-[var(--ink-2)]">
              Compare tuition and schedule at a glance
            </h2>
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-x-auto">
              <table className="w-full text-left border-collapse text-[14px]">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[12.5px] font-medium text-[var(--ink-muted)] bg-[var(--canvas)]">
                    <th className="py-3.5 px-5">Programme</th>
                    <th className="py-3.5 px-4">Duration</th>
                    <th className="py-3.5 px-4">Lesson Pace</th>
                    <th className="py-3.5 px-4 text-right">Term Fee</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {programmes.map((prog) => (
                    <tr key={`row-${prog.id}`} className="hover:bg-[var(--canvas)]/60">
                      <td className="py-3.5 px-5">
                        <a
                          href={`#prog-${prog.id}`}
                          className="font-medium text-[var(--ink)] hover:text-[var(--accent)]"
                        >
                          {prog.title}
                        </a>
                        <div className="text-[12px] capitalize text-[var(--ink-muted)]">
                          {prog.instrument} · {prog.tier}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--ink-2)] whitespace-nowrap">
                        {prog.duration}
                      </td>
                      <td className="py-3.5 px-4 text-[var(--ink-2)]">{prog.lessonFrequency}</td>
                      <td className="py-3.5 px-4 text-right font-data font-medium text-[var(--ink)] whitespace-nowrap">
                        {formatMoney(currency === "USD" ? prog.feeUsd : prog.feeNgn, currency)}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <AppLink
                          to={`/academy/register?programme=${prog.id}`}
                          className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent)] hover:underline"
                        >
                          Enrol <ArrowRight className="h-3.5 w-3.5" />
                        </AppLink>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Detailed Curriculum Syllabi */}
          <div className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
            {programmes.map((prog) => (
              <article
                id={`prog-${prog.id}`}
                key={prog.id}
                className="py-10 md:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start scroll-mt-24"
              >
                <div className="lg:col-span-4 space-y-5">
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                    <span className="rounded-full bg-[var(--accent-soft)] text-[var(--accent)] px-3 py-0.5 font-medium capitalize">
                      {prog.instrument}
                    </span>
                    <span className="text-[var(--ink-muted)] capitalize">{prog.tier} tier</span>
                  </div>

                  <h2 className="font-editorial text-[28px] leading-[1.12] text-[var(--ink)]">
                    {prog.title}
                  </h2>

                  <dl className="pt-3 border-t border-[var(--line)] space-y-2.5 text-[13.5px]">
                    <div>
                      <dt className="text-[12px] text-[var(--ink-muted)]">Duration</dt>
                      <dd className="font-medium text-[var(--ink)] mt-0.5">{prog.duration}</dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-[var(--ink-muted)]">Lesson Frequency</dt>
                      <dd className="font-medium text-[var(--ink)] mt-0.5">
                        {prog.lessonFrequency}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[12px] text-[var(--ink-muted)]">Class Format</dt>
                      <dd className="font-medium text-[var(--ink)] mt-0.5">{prog.classFormat}</dd>
                    </div>
                  </dl>

                  <div className="pt-4 border-t border-[var(--line)] flex items-end justify-between gap-4">
                    <div>
                      <div className="text-[12px] text-[var(--ink-muted)]">Term Tuition</div>
                      <div className="font-data text-[26px] font-medium text-[var(--ink)] leading-tight">
                        {formatMoney(currency === "USD" ? prog.feeUsd : prog.feeNgn, currency)}
                      </div>
                      <div className="font-data text-[12px] text-[var(--ink-muted)]">
                        {currency === "USD"
                          ? `${formatMoney(prog.feeNgn, "NGN")} Nigeria`
                          : `${formatMoney(prog.feeUsd, "USD")} International`}
                      </div>
                    </div>
                    <AppLink to={`/academy/register?programme=${prog.id}`} className="btn-primary">
                      Enrol
                      <ArrowRight className="h-4 w-4" />
                    </AppLink>
                  </div>
                </div>

                <div className="lg:col-span-8 space-y-6">
                  <p className="text-[15.5px] leading-[1.65] text-[var(--ink-2)]">{prog.overview}</p>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-5 border-t border-[var(--line)]">
                    <div className="space-y-2.5">
                      <h3 className="text-[13px] font-semibold text-[var(--ink)]">
                        Learning Objectives
                      </h3>
                      <ul className="space-y-2 text-[13.5px] text-[var(--ink-2)] leading-snug">
                        {prog.learningObjectives.map((obj) => (
                          <li key={obj} className="flex items-start gap-2">
                            <Check className="h-3.5 w-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                            <span>{obj}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2.5">
                      <h3 className="text-[13px] font-semibold text-[var(--ink)]">
                        Included in Term
                      </h3>
                      <ul className="space-y-2 text-[13.5px] text-[var(--ink-muted)] leading-snug list-disc pl-4">
                        {prog.benefits.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2.5">
                      <h3 className="text-[13px] font-semibold text-[var(--ink)]">Requirements</h3>
                      <ul className="space-y-2 text-[13.5px] text-[var(--ink-muted)] leading-snug list-disc pl-4">
                        {prog.requirements.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

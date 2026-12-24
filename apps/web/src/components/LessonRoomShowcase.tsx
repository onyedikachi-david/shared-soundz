import { useEffect, useRef, useState } from "react";
import { ArrowRight, Pause, Play } from "lucide-react";
import { useApp } from "@/lib/context.tsx";
import { AppLink, ConservatoryImage, IconSwap } from "./StudioPrimitives.tsx";

interface StaffNote {
  x: number;
  /** Treble clef diatonic grid: F5=26, E5=32, D5=38, C5=44, B4=50, A4=56, G4=62, F4=68, E4=74, D4=80, C4=86 */
  y: number;
  name: string;
  ledgerLine?: boolean;
}

const LESSON_MODULES: Array<{
  id: "piano" | "violin";
  label: string;
  piece: string;
  image: string;
  fallbackTeacher: string;
  studentSlot: string;
  notes: StaffNote[];
  cue: string;
}> = [
  {
    id: "piano",
    label: "Piano · 1-on-1",
    piece: "C Major Arpeggio Study",
    image: "/images/piano-lessons.jpg",
    fallbackTeacher: "Conservatory Piano Faculty",
    studentSlot: "London (GMT) & Lagos (WAT)",
    notes: [
      { x: 108, y: 86, name: "C4", ledgerLine: true },
      { x: 176, y: 74, name: "E4" },
      { x: 244, y: 62, name: "G4" },
      { x: 312, y: 44, name: "C5" },
    ],
    cue: "Keep wrists level on beat 3 and sustain half-pedal cleanly through the cadence.",
  },
  {
    id: "violin",
    label: "Violin · 1-on-1",
    piece: "G Major First-Position Study",
    image: "/images/violin-lessons.jpg",
    fallbackTeacher: "Conservatory Violin Faculty",
    studentSlot: "Toronto (EST) & London (GMT)",
    notes: [
      { x: 108, y: 62, name: "G4" },
      { x: 176, y: 50, name: "B4" },
      { x: 244, y: 38, name: "D5" },
      { x: 312, y: 20, name: "G5" },
    ],
    cue: "Keep the bow parallel to the bridge with even weight across the D and A strings.",
  },
];

export function LessonRoomShowcase() {
  const { bootstrap } = useApp();
  const [selectedId, setSelectedId] = useState<"piano" | "violin">("piano");
  const [bpm, setBpm] = useState<68 | 92 | 116>(92);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [beat, setBeat] = useState(0);
  const audioRef = useRef<AudioContext | null>(null);

  const active = LESSON_MODULES.find((m) => m.id === selectedId) ?? LESSON_MODULES[0]!;
  const liveFaculty = (bootstrap?.faculty ?? []).find((f) =>
    f.instrumentSpecialisation.toLowerCase().includes(active.id),
  );
  const teacherLabel = liveFaculty
    ? `${liveFaculty.fullName} · ${liveFaculty.qualifications}`
    : active.fallbackTeacher;

  // Close AudioContext cleanly on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current && audioRef.current.state !== "closed") {
        void audioRef.current.close().catch(() => {});
      }
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!metronomeOn) return;
    const ms = Math.round((60 / bpm) * 1000);
    const tick = (nextBeat: number) => {
      try {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!audioRef.current) audioRef.current = new Ctor();
        const ctx = audioRef.current;
        if (ctx.state === "suspended") void ctx.resume();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(nextBeat === 0 ? 1046.5 : 783.99, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.06);
      } catch {
        // Ignore audio context errors
      }
    };

    const id = window.setInterval(() => {
      setBeat((b) => {
        const next = (b + 1) % 4;
        tick(next);
        return next;
      });
    }, ms);
    return () => window.clearInterval(id);
  }, [metronomeOn, bpm]);

  return (
    <section
      id="lesson-room"
      className="py-16 md:py-24 px-4 sm:px-6 lg:px-10 border-t border-[var(--line)]"
    >
      <div className="mx-auto max-w-[1280px] grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Left Editorial Summary */}
        <div className="lg:col-span-5 space-y-5">
          <p className="text-[13px] font-medium text-[var(--brass)]">Live 1-on-1 Tuition</p>
          <h2 className="font-editorial text-[clamp(34px,4.2vw,52px)] leading-[1.08] text-[var(--ink)]">
            Structured like a real conservatory studio.
          </h2>
          <p className="text-[15.5px] text-[var(--ink-muted)] leading-relaxed max-w-md">
            Every live Google Meet session pairs overhead keyboard or bow-angle camera feedback
            with weekly repertoire notes, steady tempo work, and real sight-reading progress across
            Nigeria and the diaspora.
          </p>

          <div
            role="group"
            aria-label="Preview studio instrument"
            className="flex flex-wrap items-center gap-2 pt-1"
          >
            {LESSON_MODULES.map((m) => {
              const isSelected = m.id === selectedId;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(m.id)}
                  className={`rounded-full px-4 py-2 text-[13.5px] font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[var(--stage)] text-[var(--ink-on-dark)]"
                      : "border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--ink)]"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          <div className="pt-2">
            <AppLink to="/academy/register" className="btn-primary">
              Enrol for Next Term
              <ArrowRight className="h-4 w-4" />
            </AppLink>
          </div>
        </div>

        {/* Right Conservatory Studio Preview */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl overflow-hidden bg-[var(--stage)] text-[var(--ink-on-dark)] border border-[var(--line-strong)]">
            <div className="px-5 py-3.5 border-b border-[var(--line-dark)] flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <span className="font-medium text-white">{active.piece}</span>
              <span className="font-data text-[11.5px] text-[var(--ink-on-dark-muted)]">
                {active.studentSlot}
              </span>
            </div>

            <div className="relative aspect-[16/9] bg-black overflow-hidden">
              <ConservatoryImage
                src={active.image}
                alt={active.piece}
                width={1344}
                height={756}
                className="w-full h-full object-cover block"
              />
            </div>

            {/* Clean, high-contrast faculty note strip (no decorative frosted blur) */}
            <div className="px-5 py-3.5 bg-[var(--stage-elevated)] border-b border-[var(--line-dark)] text-[13px] space-y-0.5">
              <div className="text-[12px] font-medium text-[var(--champagne)]">{teacherLabel}</div>
              <p className="text-white/90 leading-snug">{active.cue}</p>
            </div>

            {/* Accurate Treble-Clef Engraving + Metronome */}
            <div className="p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center bg-[var(--stage)]">
              <div className="md:col-span-7">
                <svg
                  viewBox="0 0 368 106"
                  className="w-full h-auto"
                  role="img"
                  aria-label={`Treble clef 4/4 phrase: ${active.notes.map((n) => n.name).join(", ")}`}
                >
                  {/* 5 Standard Treble Staff Lines: F5=26, D5=38, B4=50, G4=62, E4=74 */}
                  {[26, 38, 50, 62, 74].map((y) => (
                    <line
                      key={y}
                      x1="12"
                      y1={y}
                      x2="356"
                      y2={y}
                      stroke="rgba(248,248,246,0.24)"
                      strokeWidth="1"
                    />
                  ))}
                  {/* Barlines */}
                  <line x1="12" y1="26" x2="12" y2="74" stroke="rgba(248,248,246,0.45)" strokeWidth="1.2" />
                  <line x1="356" y1="26" x2="356" y2="74" stroke="rgba(248,248,246,0.45)" strokeWidth="1.2" />

                  {/* Treble Clef Glyph + 4/4 Time Signature */}
                  <text
                    x="22"
                    y="69"
                    fill="#e6d5bc"
                    fontSize="58"
                    fontFamily="Georgia, 'Times New Roman', serif"
                    aria-hidden="true"
                  >
                    𝄞
                  </text>
                  <text
                    x="60"
                    y="47"
                    fill="rgba(248,248,246,0.7)"
                    fontSize="16"
                    fontWeight="600"
                    fontFamily="var(--font-serif)"
                  >
                    4
                  </text>
                  <text
                    x="60"
                    y="71"
                    fill="rgba(248,248,246,0.7)"
                    fontSize="16"
                    fontWeight="600"
                    fontFamily="var(--font-serif)"
                  >
                    4
                  </text>

                  {/* Notes on true treble-clef coordinates with standard stem orientation */}
                  {active.notes.map((n, idx) => {
                    const isLit = metronomeOn && idx === beat;
                    const stemDown = n.y <= 50;
                    const stemX = stemDown ? n.x - 5.5 : n.x + 5.5;
                    const stemY2 = stemDown ? n.y + 28 : n.y - 28;
                    const noteColor = isLit ? "#e6d5bc" : "#f8f8f6";
                    return (
                      <g key={`${active.id}-${n.name}-${idx}`}>
                        {n.ledgerLine && (
                          <line
                            x1={n.x - 11}
                            y1={n.y}
                            x2={n.x + 11}
                            y2={n.y}
                            stroke="rgba(248,248,246,0.55)"
                            strokeWidth="1.2"
                          />
                        )}
                        <ellipse
                          cx={n.x}
                          cy={n.y}
                          rx="6.2"
                          ry="4.5"
                          transform={`rotate(-18 ${n.x} ${n.y})`}
                          fill={noteColor}
                        />
                        <line
                          x1={stemX}
                          y1={n.y}
                          x2={stemX}
                          y2={stemY2}
                          stroke={isLit ? "#e6d5bc" : "rgba(248,248,246,0.8)"}
                          strokeWidth="1.4"
                        />
                        <text
                          x={n.x}
                          y="102"
                          textAnchor="middle"
                          fill={isLit ? "#e6d5bc" : "rgba(248,248,246,0.6)"}
                          fontSize="10"
                          fontFamily="var(--font-mono)"
                        >
                          {n.name}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Studio Metronome */}
              <div className="md:col-span-5 md:border-l md:border-[var(--line-dark)] md:pl-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[var(--ink-on-dark-muted)]">
                    Metronome (4/4)
                  </span>
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    {[0, 1, 2, 3].map((dot) => (
                      <span
                        key={dot}
                        className={`h-2 w-2 rounded-full transition-colors ${
                          metronomeOn && beat === dot ? "bg-[var(--champagne)]" : "bg-white/20"
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={metronomeOn}
                    onClick={() => setMetronomeOn((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--champagne)] text-[var(--stage)] px-3.5 py-2 text-[12.5px] font-medium hover:bg-[#f2e6d3] transition-colors cursor-pointer"
                  >
                    <IconSwap swapKey={metronomeOn ? "stop" : "start"}>
                      {metronomeOn ? (
                        <Pause className="h-3.5 w-3.5" strokeWidth={2} />
                      ) : (
                        <Play className="h-3.5 w-3.5 translate-x-[1px]" strokeWidth={2} />
                      )}
                    </IconSwap>
                    {metronomeOn ? "Stop" : "Start"}
                  </button>

                  <div role="group" aria-label="Metronome tempo" className="flex items-center gap-1">
                    {([68, 92, 116] as const).map((tempo) => (
                      <button
                        key={tempo}
                        type="button"
                        aria-pressed={bpm === tempo}
                        onClick={() => setBpm(tempo)}
                        className={`font-data text-[11.5px] rounded-md px-2.5 py-1.5 transition-colors cursor-pointer ${
                          bpm === tempo
                            ? "bg-white text-[var(--stage)] font-medium"
                            : "bg-white/10 text-white/75 hover:text-white"
                        }`}
                      >
                        {tempo}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

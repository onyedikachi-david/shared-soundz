import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, Pause, Play, Volume2 } from "lucide-react";
import { ConservatoryImage, IconSwap } from "./StudioPrimitives.tsx";

interface PianoKey {
  note: string;
  freq: number;
  isBlack: boolean;
  kbd: string;
  whiteIndex: number;
}

const PIANO_KEYS: PianoKey[] = [
  { note: "C4", freq: 261.63, isBlack: false, kbd: "A", whiteIndex: 0 },
  { note: "C#4", freq: 277.18, isBlack: true, kbd: "W", whiteIndex: 0 },
  { note: "D4", freq: 293.66, isBlack: false, kbd: "S", whiteIndex: 1 },
  { note: "D#4", freq: 311.13, isBlack: true, kbd: "E", whiteIndex: 1 },
  { note: "E4", freq: 329.63, isBlack: false, kbd: "D", whiteIndex: 2 },
  { note: "F4", freq: 349.23, isBlack: false, kbd: "F", whiteIndex: 3 },
  { note: "F#4", freq: 369.99, isBlack: true, kbd: "T", whiteIndex: 3 },
  { note: "G4", freq: 392.0, isBlack: false, kbd: "G", whiteIndex: 4 },
  { note: "G#4", freq: 415.3, isBlack: true, kbd: "Y", whiteIndex: 4 },
  { note: "A4", freq: 440.0, isBlack: false, kbd: "H", whiteIndex: 5 },
  { note: "A#4", freq: 466.16, isBlack: true, kbd: "U", whiteIndex: 5 },
  { note: "B4", freq: 493.88, isBlack: false, kbd: "J", whiteIndex: 6 },
  { note: "C5", freq: 523.25, isBlack: false, kbd: "K", whiteIndex: 7 },
];

const VIOLIN_STRINGS = [
  { id: "G3", label: "G String", freq: 196.0, gauge: 3.0 },
  { id: "D4", label: "D String", freq: 293.66, gauge: 2.4 },
  { id: "A4", label: "A String", freq: 440.0, gauge: 1.8 },
  { id: "E5", label: "E String", freq: 659.25, gauge: 1.3 },
];

const ETUDE_SCORE: Array<{ note: string; freq: number; violinString: string }> = [
  { note: "C4", freq: 261.63, violinString: "G3" },
  { note: "E4", freq: 329.63, violinString: "D4" },
  { note: "G4", freq: 392.0, violinString: "D4" },
  { note: "C5", freq: 523.25, violinString: "A4" },
  { note: "B4", freq: 493.88, violinString: "A4" },
  { note: "G4", freq: 392.0, violinString: "D4" },
  { note: "E4", freq: 329.63, violinString: "D4" },
  { note: "G4", freq: 392.0, violinString: "D4" },
  { note: "D4", freq: 293.66, violinString: "D4" },
  { note: "F4", freq: 349.23, violinString: "D4" },
  { note: "A4", freq: 440.0, violinString: "A4" },
  { note: "C5", freq: 523.25, violinString: "A4" },
  { note: "B4", freq: 493.88, violinString: "A4" },
  { note: "G4", freq: 392.0, violinString: "D4" },
  { note: "D4", freq: 293.66, violinString: "D4" },
  { note: "G4", freq: 392.0, violinString: "G3" },
];

export function usePlayableConservatory() {
  const [instrument, setInstrument] = useState<"piano" | "violin">("piano");
  const [activeNotes, setActiveNotes] = useState<Set<string>>(() => new Set());
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);
  const [lastPlayed, setLastPlayed] = useState("C4 · 262 Hz");
  const [vibrateString, setVibrateString] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveEnergyRef = useRef(0.2);
  const waveFreqRef = useRef(261.63);
  const pointerTriggeredRef = useRef(false);

  // Close AudioContext cleanly on unmount
  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close().catch(() => {});
      }
      audioCtxRef.current = null;
    };
  }, []);

  const triggerSound = useCallback(
    (note: string, freq: number, timbre: "piano" | "violin", stringId?: string) => {
      setLastPlayed(`${note} · ${Math.round(freq)} Hz`);
      waveEnergyRef.current = 1.0;
      waveFreqRef.current = freq;

      setActiveNotes((prev) => {
        const next = new Set(prev);
        next.add(note);
        return next;
      });
      window.setTimeout(() => {
        setActiveNotes((prev) => {
          const next = new Set(prev);
          next.delete(note);
          return next;
        });
      }, 300);

      if (timbre === "violin") {
        const target = stringId ?? note;
        setVibrateString(target);
        window.setTimeout(() => setVibrateString((cur) => (cur === target ? null : cur)), 520);
      }

      try {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!audioCtxRef.current) audioCtxRef.current = new Ctor();
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") void ctx.resume();

        const now = ctx.currentTime;
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        if (timbre === "piano") {
          osc1.type = "triangle";
          osc2.type = "sine";
          osc1.frequency.setValueAtTime(freq, now);
          osc2.frequency.setValueAtTime(freq * 2, now);
          filter.type = "lowpass";
          filter.frequency.setValueAtTime(2400, now);
          filter.frequency.exponentialRampToValueAtTime(620, now + 0.9);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.15, now + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.1);
        } else {
          osc1.type = "sawtooth";
          osc2.type = "triangle";
          osc1.frequency.setValueAtTime(freq, now);
          osc2.frequency.setValueAtTime(freq * 1.003, now);
          filter.type = "lowpass";
          filter.frequency.setValueAtTime(1600, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.1, now + 0.14);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.3);
        }

        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 1.35);
        osc2.stop(now + 1.35);
      } catch {
        // Audio context may wait for user gesture
      }
    },
    [],
  );

  // Scoped keyboard handler (ONLY fires when the stage itself has focus — never hijacks page shortcuts)
  const handleStageKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const upper = e.key.toUpperCase();
      const match = PIANO_KEYS.find((k) => k.kbd === upper);
      if (match) {
        e.preventDefault();
        triggerSound(match.note, match.freq, instrument);
      }
    },
    [instrument, triggerSound],
  );

  // Etude auto-playback plays the true melody on both Piano and Violin timbres
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setStep((prev) => {
        const next = (prev + 1) % ETUDE_SCORE.length;
        const entry = ETUDE_SCORE[next]!;
        triggerSound(entry.note, entry.freq, instrument, entry.violinString);
        return next;
      });
    }, 340);
    return () => window.clearInterval(id);
  }, [playing, instrument, triggerSound]);

  // Real-time pinned standing-wave harmonic canvas (honors prefers-reduced-motion)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let t = 0;

    const drawFrame = () => {
      const energy = waveEnergyRef.current;
      const freqFactor = Math.min(3.4, Math.max(1.1, waveFreqRef.current / 220));
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const layers = [
        { amp: 24 * energy, speed: 1.0, phase: 0, color: "rgba(230, 213, 188, 0.9)", width: 2.0 },
        { amp: 15 * energy, speed: 1.35, phase: 1.4, color: "rgba(248, 248, 246, 0.55)", width: 1.2 },
        { amp: 10 * energy, speed: 0.75, phase: 2.8, color: "rgba(140, 98, 48, 0.55)", width: 1.0 },
      ];

      for (const layer of layers) {
        ctx.beginPath();
        for (let x = 0; x <= w; x += 4) {
          const norm = x / w;
          const envelope = Math.sin(norm * Math.PI);
          const y =
            h / 2 +
            Math.sin(norm * Math.PI * 2 * freqFactor + t * layer.speed + layer.phase) *
              layer.amp *
              envelope;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = layer.color;
        ctx.lineWidth = layer.width;
        ctx.stroke();
      }
    };

    const render = () => {
      t += 0.045;
      waveEnergyRef.current = Math.max(0.16, waveEnergyRef.current * 0.955);
      drawFrame();
      raf = requestAnimationFrame(render);
    };

    if (mq.matches) {
      waveEnergyRef.current = 0.4;
      drawFrame();
      return;
    }

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  const whiteKeys = PIANO_KEYS.filter((k) => !k.isBlack);
  const blackKeys = PIANO_KEYS.filter((k) => k.isBlack);

  const stage = (
    <div
      tabIndex={0}
      onKeyDown={handleStageKeyDown}
      aria-label="Interactive conservatory instrument stage. Focus and press keys A through K, or activate individual keys."
      className="rounded-2xl overflow-hidden bg-[var(--stage)] text-[var(--ink-on-dark)] border border-[var(--line-strong)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-2"
    >
      {/* Top Studio Photograph + Harmonic Standing-Wave Canvas */}
      <div className="relative overflow-hidden">
        <ConservatoryImage
          src="/images/hero-conservatory.jpg"
          alt="Concert grand piano keyboard and warm copper strings"
          loading="eager"
          width={1152}
          height={864}
          className="w-full aspect-[16/10] object-cover block opacity-90"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[var(--stage)] via-[var(--stage)]/20 to-transparent"
        />

        <div className="absolute inset-x-3.5 top-3.5 flex items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Choose playable instrument"
            className="inline-flex rounded-full bg-[var(--stage)]/90 border border-white/15 p-0.5 text-[12px]"
          >
            {(["piano", "violin"] as const).map((inst) => (
              <button
                key={inst}
                type="button"
                aria-pressed={instrument === inst}
                onClick={() => setInstrument(inst)}
                className={`rounded-full px-3 py-1 font-medium capitalize transition-colors cursor-pointer ${
                  instrument === inst
                    ? "bg-[var(--champagne)] text-[var(--stage)]"
                    : "text-white/80 hover:text-white"
                }`}
              >
                {inst}
              </button>
            ))}
          </div>

          <div className="font-data inline-flex items-center gap-1.5 rounded-full bg-[var(--stage)]/90 border border-white/15 px-3 py-1 text-[11px] text-white/90">
            <Volume2 className="h-3 w-3 text-[var(--champagne)]" aria-hidden="true" />
            <span>{lastPlayed}</span>
          </div>
        </div>

        <canvas
          ref={canvasRef}
          width={640}
          height={96}
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 w-full h-24 pointer-events-none"
        />
      </div>

      {/* Playable Deck */}
      <div className="px-4 pt-2 pb-4 space-y-2.5 bg-[var(--stage)]">
        {instrument === "piano" ? (
          <div
            className="relative h-[104px] select-none"
            role="group"
            aria-label="Playable concert piano keyboard"
          >
            <div className="grid grid-cols-8 gap-1 h-full">
              {whiteKeys.map((k) => {
                const active = activeNotes.has(k.note);
                return (
                  <button
                    key={k.note}
                    type="button"
                    data-active={active ? "true" : "false"}
                    onPointerDown={(e) => {
                      pointerTriggeredRef.current = true;
                      e.preventDefault();
                      triggerSound(k.note, k.freq, "piano");
                    }}
                    onClick={() => {
                      if (pointerTriggeredRef.current) {
                        pointerTriggeredRef.current = false;
                        return;
                      }
                      triggerSound(k.note, k.freq, "piano");
                    }}
                    className="piano-white-key relative flex flex-col justify-end items-center pb-2 cursor-pointer text-[var(--ink-muted)]"
                    aria-label={`Play piano note ${k.note}`}
                  >
                    <span className="font-data text-[10px]">{k.note}</span>
                  </button>
                );
              })}
            </div>

            {blackKeys.map((k) => {
              const active = activeNotes.has(k.note);
              const leftPct = ((k.whiteIndex + 1) / 8) * 100;
              return (
                <button
                  key={k.note}
                  type="button"
                  data-active={active ? "true" : "false"}
                  onPointerDown={(e) => {
                    pointerTriggeredRef.current = true;
                    e.preventDefault();
                    triggerSound(k.note, k.freq, "piano");
                  }}
                  onClick={() => {
                    if (pointerTriggeredRef.current) {
                      pointerTriggeredRef.current = false;
                      return;
                    }
                    triggerSound(k.note, k.freq, "piano");
                  }}
                  style={{ left: `calc(${leftPct}% - 4.4%)`, width: "8.8%" }}
                  className="piano-black-key absolute top-0 h-[62%] cursor-pointer z-10"
                  aria-label={`Play piano note ${k.note}`}
                />
              );
            })}
          </div>
        ) : (
          <div
            className="h-[104px] flex flex-col justify-between py-1 select-none"
            role="group"
            aria-label="Playable violin strings"
          >
            {VIOLIN_STRINGS.map((str) => {
              const vibrating = vibrateString === str.id;
              return (
                <button
                  key={str.id}
                  type="button"
                  onPointerDown={() => {
                    pointerTriggeredRef.current = true;
                    triggerSound(str.id, str.freq, "violin", str.id);
                  }}
                  onClick={() => {
                    if (pointerTriggeredRef.current) {
                      pointerTriggeredRef.current = false;
                      return;
                    }
                    triggerSound(str.id, str.freq, "violin", str.id);
                  }}
                  onPointerEnter={(e) => {
                    if (e.buttons === 1 && !playing) {
                      triggerSound(str.id, str.freq, "violin", str.id);
                    }
                  }}
                  className="group relative flex items-center gap-3 w-full py-1.5 cursor-pointer"
                  aria-label={`Bow violin ${str.label} (${str.id})`}
                >
                  <span className="font-data text-[11px] w-16 text-left text-white/75 group-hover:text-[var(--champagne)] transition-colors">
                    {str.id} · {str.label.split(" ")[0]}
                  </span>
                  <svg viewBox="0 0 400 18" className="flex-1 h-4 overflow-visible" aria-hidden="true">
                    <path
                      d={vibrating ? "M0 9 Q100 1 200 9 T400 9" : "M0 9 Q200 9 400 9"}
                      fill="none"
                      stroke={vibrating ? "#e6d5bc" : "rgba(248,248,246,0.6)"}
                      strokeWidth={str.gauge}
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="font-data text-[10.5px] text-white/55 w-12 text-right">
                    {Math.round(str.freq)}Hz
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--ink-on-dark-muted)] pt-0.5">
          <span>
            {instrument === "piano"
              ? "Click keys, or focus this stage and press A–K"
              : "Click or press-and-drag across G–D–A–E strings"}
          </span>
          <span className="text-[11px] font-medium text-[var(--champagne)]">
            Interactive Audition
          </span>
        </div>
      </div>
    </div>
  );

  const scrollToLessonRoom = () => {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
    document.getElementById("lesson-room")?.scrollIntoView({ behavior });
  };

  const transport = (
    <div className="flex flex-wrap items-center justify-between gap-4 py-4">
      <div className="flex flex-1 min-w-[240px] items-center gap-4">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          aria-pressed={playing}
          aria-label={playing ? "Pause conservatory étude" : "Play conservatory étude"}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--stage)] text-[var(--ink-on-dark)] hover:bg-[var(--accent)] transition-colors cursor-pointer"
        >
          <IconSwap swapKey={playing ? "pause" : "play"}>
            {playing ? (
              <Pause className="h-4 w-4" strokeWidth={2} />
            ) : (
              <Play className="h-4 w-4 translate-x-[1.5px]" strokeWidth={2} />
            )}
          </IconSwap>
        </button>

        <span className="font-data text-[12px] text-[var(--ink-2)]">
          Bar {String(Math.floor(step / 4) + 1).padStart(2, "0")}:{String((step % 4) + 1).padStart(2, "0")}
        </span>

        <div className="relative flex-1 h-9 flex items-center max-w-md rounded-lg focus-within:outline-2 focus-within:outline-[var(--accent)] focus-within:outline-offset-2 px-1">
          <div className="w-full flex items-center justify-between pointer-events-none" aria-hidden="true">
            {Array.from({ length: 24 }).map((_, i) => (
              <span
                key={i}
                className="w-px bg-[var(--ink)]/25"
                style={{ height: i % 6 === 0 ? "16px" : i % 3 === 0 ? "11px" : "6px" }}
              />
            ))}
          </div>
          <input
            type="range"
            min={0}
            max={ETUDE_SCORE.length - 1}
            value={step}
            aria-label="Scrub musical étude score"
            onChange={(e) => {
              setPlaying(false);
              const next = Number(e.target.value);
              setStep(next);
              const entry = ETUDE_SCORE[next]!;
              triggerSound(entry.note, entry.freq, instrument, entry.violinString);
            }}
            className="absolute inset-0 w-full opacity-0 cursor-ew-resize"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-1 right-4 overflow-visible"
          >
            <div
              className="h-full w-full transition-transform duration-150"
              style={{
                transform: `translate3d(${(step / (ETUDE_SCORE.length - 1)) * 100}%, 0, 0)`,
              }}
            >
              <span className="absolute top-1/2 left-0 -translate-y-1/2 h-3.5 w-3.5 rounded-full bg-[var(--accent)] border-2 border-[var(--surface)]" />
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={scrollToLessonRoom}
        className="inline-flex items-center gap-2 text-[13.5px] font-medium text-[var(--ink-2)] hover:text-[var(--accent)] transition-colors cursor-pointer whitespace-nowrap"
      >
        Inside a Live Lesson
        <ArrowDown className="h-4 w-4 text-[var(--accent)]" />
      </button>
    </div>
  );

  return { stage, transport };
}

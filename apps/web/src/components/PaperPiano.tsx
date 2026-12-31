import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { playNote } from "@/lib/pianoSynth.ts";

const WHITE = [
  ["C", 60],
  ["D", 62],
  ["E", 64],
  ["F", 65],
  ["G", 67],
  ["A", 69],
  ["B", 71],
  ["C", 72],
] as const;
const BLACK = [
  ["C sharp", 61, 1],
  ["D sharp", 63, 2],
  ["F sharp", 66, 4],
  ["G sharp", 68, 5],
  ["A sharp", 70, 6],
] as const;

/** When the Saints Go Marching In: [note, beats] */
const TUNE = [
  [60, 1],
  [64, 1],
  [65, 1],
  [67, 4],
  [60, 1],
  [64, 1],
  [65, 1],
  [67, 4],
  [60, 1],
  [64, 1],
  [65, 1],
  [67, 2],
  [64, 2],
  [60, 2],
  [64, 2],
  [62, 4],
] as const;
const BEAT_MS = 230;

/** The hero: its words, plus a paper octave that teaches a visitor one tune. */
export function PaperPiano({
  children,
}: {
  children: (listen: { play: () => void; playing: boolean }) => ReactNode;
}) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [hint, setHint] = useState("Start here");
  const [down, setDown] = useState<number | null>(null);
  const timers = useRef<number[]>([]);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const strike = (midi: number, seconds?: number) => {
    playNote(midi, seconds);
    setDown(midi);
    later(() => setDown((d) => (d === midi ? null : d)), 190);
  };

  const press = (midi: number) => {
    if (playing) return;
    strike(midi);
    if (midi !== TUNE[step]?.[0]) return;
    const next = step + 1;
    setStep(next);
    if (next < TUNE.length) {
      setHint("Now me");
      return;
    }
    setHint("When the Saints Go Marching In. Well played.");
    later(() => {
      setStep(0);
      setHint("Play it again?");
    }, 3200);
  };

  const play = () => {
    if (playing) return;
    setPlaying(true);
    setStep(0);
    setHint("");
    let at = 80;
    for (const [midi, beats] of TUNE) {
      later(() => strike(midi, 1.5), at);
      at += beats * BEAT_MS;
    }
    later(() => {
      setPlaying(false);
      setHint("Your turn");
    }, at);
  };

  const wanted = playing ? undefined : TUNE[step]?.[0];
  const pointsAt = WHITE.findIndex(([, m]) => m === TUNE[Math.min(step, TUNE.length - 1)]![0]);
  const state = (m: number) => `${m === wanted ? " next" : ""}${m === down ? " down" : ""}`;
  const handlers = (midi: number) => ({
    onPointerDown: () => press(midi),
    // Keyboard and assistive-technology presses arrive as clicks with no pointer detail
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 0) press(midi);
    },
  });

  return (
    <section className="hero">
      {children({ play, playing })}
      <div
        className="bed"
        role="group"
        aria-label="Paper piano, one octave"
        style={{ "--at": pointsAt } as CSSProperties}
      >
        {WHITE.map(([name, midi], i) => (
          <button
            key={midi}
            type="button"
            className={`key t${(i % 4) + 1} ${i % 2 ? "c-blue" : "c-coral"}${state(midi)}`}
            aria-label={`Play ${midi === 72 ? "high " : ""}${name}`}
            {...handlers(midi)}
          >
            <span>{name}</span>
          </button>
        ))}
        {BLACK.map(([name, midi, x], i) => (
          <button
            key={midi}
            type="button"
            className={`key bk t${(i % 4) + 1}${state(midi)}`}
            style={{ "--x": x } as CSSProperties}
            aria-label={`Play ${name}`}
            {...handlers(midi)}
          />
        ))}
        <p className="tag" role="status">
          {hint}
        </p>
      </div>
    </section>
  );
}

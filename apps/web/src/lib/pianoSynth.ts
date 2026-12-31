let ctx: AudioContext | null = null;

/** Plays one soft plucked-piano note. Must first be called from a click or key press. */
export function playNote(midi: number, seconds = 1.3) {
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  const frequency = 440 * 2 ** ((midi - 69) / 12);
  const start = ctx.currentTime;
  const end = start + seconds;

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(frequency * 7, start);
  filter.frequency.exponentialRampToValueAtTime(frequency * 2, end);

  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0, start);
  envelope.gain.linearRampToValueAtTime(0.24, start + 0.006);
  envelope.gain.exponentialRampToValueAtTime(0.0007, end);
  filter.connect(envelope).connect(ctx.destination);

  const partials: Array<[number, OscillatorType, number]> = [
    [1, "triangle", 1],
    [2, "sine", 0.4],
    [4, "sine", 0.12],
  ];
  for (const [multiple, type, level] of partials) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = frequency * multiple;
    gain.gain.value = level;
    osc.connect(gain).connect(filter);
    osc.start(start);
    osc.stop(end);
  }
}

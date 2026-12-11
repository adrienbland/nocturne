import { getPrefs } from "./prefs";

/** Tiny Web Audio cues, synthesized (no files). Silent unless the sound preference is on. */
let ctx: AudioContext | null = null;

function tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0, slideTo?: number) {
  ctx ??= new AudioContext();
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  /** Wax seal pressed: low thud. */
  seal() {
    if (!getPrefs().sound) return;
    tone(140, 0.18, "sine", 0.35, 0, 60);
    tone(900, 0.04, "triangle", 0.05);
  },
  /** Level up: three rising bell partials. */
  ascend() {
    if (!getPrefs().sound) return;
    [523, 659, 988].forEach((f, i) => tone(f, 0.9, "sine", 0.12, i * 0.12));
  },
  /** Focus finished: anvil ring. */
  anvil() {
    if (!getPrefs().sound) return;
    tone(1250, 1.2, "triangle", 0.12);
    tone(1870, 0.8, "sine", 0.05);
  },
};

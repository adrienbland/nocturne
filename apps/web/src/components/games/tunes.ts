import { getPrefs } from "../../lib/prefs";

/**
 * The instruments of the games: a string, a drum, a hammer, at the height asked for. Like the sounds
 * of the app (lib/sound.ts), nothing is heard, or even opened, unless "Sons" is on.
 */
let ctx: AudioContext | null = null;
let out: GainNode;
let noise: AudioBuffer;
let sleep = 0;
function open(): AudioContext | null {
  if (!getPrefs().sound || typeof AudioContext === "undefined") return null;
  if (!ctx) {
    ctx = new AudioContext();
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -18;
    lim.ratio.value = 6;
    out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(lim).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  clearTimeout(sleep);
  sleep = window.setTimeout(() => void ctx?.suspend().catch(() => undefined), 6000);
  return ctx;
}
function voice(c: AudioContext, at: number, g: number, d: number, a = 0.004) {
  const v = c.createGain();
  const t = c.currentTime + Math.max(0, at);
  v.gain.setValueAtTime(0.0001, t);
  v.gain.exponentialRampToValueAtTime(g, t + a);
  v.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  v.connect(out);
  return { v, t, end: t + a + d + 0.02 };
}
function tone(c: AudioContext, type: OscillatorType, f: number, at: number, g: number, d: number, to?: number) {
  const { v, t, end } = voice(c, at, g, d);
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, end);
  o.connect(v);
  o.start(t);
  o.stop(end);
}
function air(c: AudioContext, type: BiquadFilterType, f: number, at: number, g: number, d: number, to?: number, q = 1) {
  const { v, t, end } = voice(c, at, g, d);
  const s = c.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  const b = c.createBiquadFilter();
  b.type = type;
  b.Q.value = q;
  b.frequency.setValueAtTime(f, t);
  if (to) b.frequency.exponentialRampToValueAtTime(to, end);
  s.connect(b).connect(v);
  s.start(t, Math.random() * 0.5);
  s.stop(end);
}

/** Notes of a scale of five, D E♭ G A B♭: old, dark, and any two of them go together. */
const SCALE = [0, 1, 5, 7, 8];
export const pitch = (step: number, base = 146.83) => base * 2 ** ((SCALE[((step % 5) + 5) % 5]! + 12 * Math.floor(step / 5)) / 12);

/** `at`: seconds from now. */
export const tune = {
  /** A plucked string over a struck bar. */
  hammer(step: number, at = 0, soft = 1) {
    const c = open();
    if (!c) return;
    const f = pitch(step, 293.66);
    tone(c, "triangle", f, at, 0.2 * soft, 0.5);
    tone(c, "sine", f * 2.76, at, 0.07 * soft, 0.25);
    tone(c, "sine", f * 5.4, at, 0.035 * soft, 0.12);
    air(c, "highpass", 3800, at, 0.05 * soft, 0.03);
  },
  bass(step: number, at = 0) {
    const c = open();
    if (!c) return;
    tone(c, "triangle", pitch(step, 73.42), at, 0.26, 0.42);
  },
  drum(at = 0, g = 0.5) {
    const c = open();
    if (!c) return;
    tone(c, "sine", 108, at, g, 0.26, 44);
    air(c, "lowpass", 700, at, g * 0.25, 0.05);
  },
  tick(at = 0) {
    const c = open();
    if (c) air(c, "bandpass", 5200, at, 0.05, 0.03, undefined, 3);
  },
  /** Steel on steel. */
  clash(sharp = 1) {
    const c = open();
    if (!c) return;
    const f = 1150 + Math.random() * 260;
    for (const [k, g] of [[1, 0.1], [1.48, 0.08], [2.31, 0.06], [3.62, 0.04]] as const) tone(c, "sine", f * k * (0.9 + sharp * 0.15), 0, g * sharp, 0.4 / k + 0.12);
    air(c, "highpass", 4200, 0, 0.14 * sharp, 0.06);
  },
  /** The blade goes through the air. */
  swish(g = 0.16) {
    const c = open();
    if (c) air(c, "bandpass", 900, 0, g, 0.16, 4200, 1.4);
  },
  cut() {
    const c = open();
    if (!c) return;
    air(c, "bandpass", 5200, 0, 0.26, 0.24, 500, 0.9);
    tone(c, "sine", 88, 0.03, 0.5, 0.4, 32);
  },
  thud(g = 0.5) {
    const c = open();
    if (!c) return;
    tone(c, "sine", 120, 0, g, 0.2, 40);
    air(c, "lowpass", 480, 0, g * 0.4, 0.09, 140);
  },
  coin(step = 0) {
    const c = open();
    if (!c) return;
    const f = pitch(5 + (step % 10), 587.33);
    tone(c, "sine", f, 0, 0.1, 0.35);
    tone(c, "sine", f * 1.5, 0.05, 0.08, 0.4);
  },
  key(step: number) {
    const c = open();
    if (!c) return;
    tone(c, "triangle", pitch(step, 293.66), 0, 0.09, 0.22);
  },
  wrong() {
    const c = open();
    if (!c) return;
    tone(c, "sawtooth", 96, 0, 0.12, 0.26, 58);
    air(c, "lowpass", 380, 0, 0.18, 0.14);
  },
};

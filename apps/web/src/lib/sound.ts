import { getPrefs } from "./prefs";

/**
 * The sounds of the app, synthesised when they are asked for (no file). Silent unless "Sons" is on.
 *
 *   sound.play("relic");            sfx.seal();   // the older form, still there
 *
 * They all go through one quiet mixer: a little stone around them, and a limiter, so that ten seals
 * in a row are not ten times louder.
 */
export type SoundName = "seal" | "unseal" | "anvil" | "rune" | "drop" | "stone" | "page" | "breath" | "slain" | "level" | "rank" | "relic" | "squeak" | "hourglass" | "snuff";

interface Desk {
  ctx: AudioContext;
  /** Dry, and through the vault. */
  dry: GainNode;
  wet: GainNode;
  noise: AudioBuffer;
}
let desk: Desk | null = null;

function open(): Desk {
  if (desk) return desk;
  const ctx = new AudioContext();
  const out = ctx.createDynamicsCompressor();
  out.threshold.value = -20;
  out.ratio.value = 5;
  const master = ctx.createGain();
  master.gain.value = 0.62;
  out.connect(master).connect(ctx.destination);
  const dry = ctx.createGain();
  dry.connect(out);
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // The room: noise dying out in a second and a half, darker and darker.
  const n = Math.floor(ctx.sampleRate * 1.7);
  const room = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const r = room.getChannelData(c);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const f = i / n;
      low += (Math.random() * 2 - 1 - low) * (0.5 - 0.42 * f);
      r[i] = low * (1 - f) ** 3.2;
    }
  }
  const verb = ctx.createConvolver();
  verb.buffer = room;
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  wet.connect(verb).connect(out);
  return (desk = { ctx, dry, wet, noise });
}

interface Voice {
  /** Seconds from now, attack, length. */
  at?: number;
  a?: number;
  d: number;
  g: number;
  /** Share sent to the room, 0 to 1. */
  room?: number;
}
function envelope(k: Desk, { at = 0, a = 0.006, d, g, room = 0 }: Voice) {
  const t = k.ctx.currentTime + at;
  const v = k.ctx.createGain();
  v.gain.setValueAtTime(0.0001, t);
  v.gain.exponentialRampToValueAtTime(g, t + a);
  v.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  v.connect(k.dry);
  if (room) {
    const s = k.ctx.createGain();
    s.gain.value = room;
    v.connect(s).connect(k.wet);
  }
  return { v, t, end: t + a + d + 0.03 };
}
function tone(k: Desk, type: OscillatorType, freq: number, o: Voice & { to?: number; cut?: number }) {
  const { v, t, end } = envelope(k, o);
  const s = k.ctx.createOscillator();
  s.type = type;
  s.frequency.setValueAtTime(freq, t);
  if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, end);
  if (o.cut) {
    const f = k.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = o.cut;
    s.connect(f).connect(v);
  } else s.connect(v);
  s.start(t);
  s.stop(end);
}
/** Air, sand, fire, paper: noise through a moving filter. */
function air(k: Desk, type: BiquadFilterType, freq: number, o: Voice & { to?: number; q?: number }) {
  const { v, t, end } = envelope(k, o);
  const s = k.ctx.createBufferSource();
  s.buffer = k.noise;
  s.loop = true;
  const f = k.ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = o.q ?? 0.8;
  f.frequency.setValueAtTime(freq, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, end);
  s.connect(f).connect(v);
  s.start(t, Math.random());
  s.stop(end);
}
/** A struck body: partials that are not harmonic, the high ones dying first. */
const bell = (k: Desk, f: number, g: number, d: number, at = 0, room = 0.5, partials = [1, 2.01, 2.74, 4.07, 5.4]) =>
  partials.forEach((p, i) => tone(k, "sine", f * p, { at, d: d / (1 + i * 0.75), g: g / (1 + i * 1.5), room }));

const SOUNDS: Record<SoundName, (k: Desk) => void> = {
  /** The stamp comes down in the wax. */
  seal(k) {
    tone(k, "sine", 150, { d: 0.32, g: 0.8, to: 50 });
    air(k, "lowpass", 900, { d: 0.12, g: 0.34, to: 200 });
    air(k, "bandpass", 2600, { at: 0.03, d: 0.07, g: 0.07, q: 2 });
  },
  /** The wax cracks. */
  unseal(k) {
    air(k, "bandpass", 1900, { d: 0.07, g: 0.3, q: 3 });
    air(k, "bandpass", 1200, { at: 0.05, d: 0.09, g: 0.2, q: 3 });
    tone(k, "sine", 90, { at: 0.02, d: 0.16, g: 0.12, to: 130 });
  },
  anvil(k) {
    air(k, "highpass", 3200, { d: 0.03, g: 0.09 });
    bell(k, 830, 0.2, 0.9, 0, 0.35, [1, 1.51, 2.32, 3.13, 4.9]);
    bell(k, 840, 0.045, 0.6, 0.17, 0.3, [1, 1.51, 2.32]);
  },
  /** A line of light drawn on glass, then the circle closes. */
  rune(k) {
    [0, 0.07, 0.14, 0.21].forEach((at, i) => tone(k, "sine", [880, 1108, 1318, 1760][i]!, { at, a: 0.03, d: 0.5, g: 0.06, room: 0.9 }));
    tone(k, "sine", 220, { at: 0.1, a: 0.12, d: 0.6, g: 0.05, room: 0.6 });
    air(k, "bandpass", 5200, { a: 0.12, d: 0.3, g: 0.012, to: 8000, q: 4, room: 0.5 });
  },
  drop(k) {
    tone(k, "sine", 430, { d: 0.09, g: 0.16, to: 980, room: 0.8 });
    tone(k, "sine", 62, { at: 0.13, d: 0.2, g: 0.3, to: 46, room: 0.2 });
    tone(k, "sine", 58, { at: 0.36, d: 0.2, g: 0.2, to: 44, room: 0.2 });
  },
  /** A block set on another. */
  stone(k) {
    air(k, "lowpass", 260, { a: 0.03, d: 0.26, g: 0.34, to: 120, room: 0.5 });
    tone(k, "sine", 74, { at: 0.13, d: 0.2, g: 0.36, to: 40, room: 0.4 });
    air(k, "bandpass", 700, { at: 0.13, d: 0.08, g: 0.07, q: 1.5, room: 0.4 });
  },
  page(k) {
    air(k, "bandpass", 1400, { a: 0.05, d: 0.16, g: 0.14, to: 4200, q: 0.9 });
    air(k, "highpass", 5000, { at: 0.1, a: 0.02, d: 0.07, g: 0.05 });
  },
  /** A dragon breathes out: it swells, roars, gutters. */
  breath(k) {
    air(k, "lowpass", 300, { a: 0.3, d: 0.95, g: 0.7, to: 900, room: 0.25 });
    air(k, "bandpass", 620, { at: 0.1, a: 0.22, d: 0.7, g: 0.17, to: 240, q: 0.7, room: 0.2 });
    tone(k, "sawtooth", 58, { a: 0.18, d: 0.8, g: 0.08, to: 38, cut: 240 });
    for (let i = 0; i < 7; i++) air(k, "bandpass", 1500 + Math.random() * 2400, { at: 0.25 + Math.random() * 0.7, d: 0.02, g: 0.05, q: 4 });
  },
  /** It falls: a long low sigh, then its embers. */
  slain(k) {
    tone(k, "sawtooth", 110, { a: 0.08, d: 1.5, g: 0.12, to: 30, cut: 420, room: 0.6 });
    tone(k, "sine", 55, { at: 0.1, d: 1.2, g: 0.3, to: 28, room: 0.3 });
    air(k, "lowpass", 800, { a: 0.2, d: 1.6, g: 0.12, to: 160, room: 0.5 });
    for (let i = 0; i < 14; i++) air(k, "bandpass", 2200 + Math.random() * 3000, { at: 0.4 + Math.random() * 1.5, d: 0.018, g: 0.035, q: 5, room: 0.4 });
    bell(k, 196, 0.07, 2, 1.15, 0.9, [1, 1.5, 2.01, 2.99]);
  },
  level(k) {
    [392, 523.3, 784].forEach((f, i) => bell(k, f, 0.07, 1, i * 0.11, 0.7, [1, 2, 3.01]));
  },
  /** An organ far away, and a bell above it. */
  rank(k) {
    ([[146.8, 0], [220, 0.12], [293.7, 0.24], [349.2, 0.36], [440, 0.5]] as const).forEach(([f, at]) => {
      tone(k, "triangle", f, { at, a: 0.3, d: 2.3, g: 0.055, room: 0.9 });
      tone(k, "sine", f * 2.003, { at, a: 0.4, d: 1.9, g: 0.018, room: 0.9 });
    });
    tone(k, "sine", 73.4, { a: 0.12, d: 2.6, g: 0.24, room: 0.4 });
    bell(k, 587.3, 0.07, 2.6, 0.95, 1);
  },
  relic(k) {
    bell(k, 659.3, 0.055, 1.6, 0, 0.9, [1, 2.76, 5.4]);
    bell(k, 987.8, 0.045, 1.9, 0.16, 1, [1, 2.76, 5.4]);
    air(k, "bandpass", 6000, { a: 0.3, d: 0.6, g: 0.008, q: 5, room: 0.8 });
  },
  squeak(k) {
    [0, 0.07, 0.12].forEach((at, i) => tone(k, "sine", 5200 + i * 500, { at, a: 0.004, d: 0.05, g: 0.06, to: 7600, room: 0.4 }));
  },
  /** The glass is turned. */
  hourglass(k) {
    tone(k, "triangle", 1900, { d: 0.07, g: 0.07, room: 0.4 });
    air(k, "highpass", 4200, { at: 0.05, a: 0.1, d: 0.6, g: 0.05 });
  },
  /** A flame pinched between two fingers. */
  snuff(k) {
    air(k, "highpass", 2600, { a: 0.01, d: 0.28, g: 0.1, to: 7000 });
    bell(k, 523.3, 0.07, 2.2, 0.2, 0.9, [1, 2.01, 2.74]);
    bell(k, 392, 0.06, 2.6, 0.75, 0.9, [1, 2.01, 2.74]);
  },
};

const last = new Map<SoundName, number>();
/** An open mixer keeps the processor awake, even silent: it sleeps once the longest sound has died. */
let sleep = 0;
export const sound = {
  play(name: SoundName) {
    if (!getPrefs().sound || typeof AudioContext === "undefined" || document.hidden) return;
    const now = performance.now();
    // The same one twice in a breath is heard once.
    if (now - (last.get(name) ?? -1e9) < 70) return;
    last.set(name, now);
    try {
      const k = open();
      if (k.ctx.state === "suspended") void k.ctx.resume().catch(() => undefined);
      SOUNDS[name](k);
      clearTimeout(sleep);
      sleep = window.setTimeout(() => void k.ctx.suspend().catch(() => undefined), 9000);
    } catch {
      // No device to play it: the app goes on in silence.
    }
  },
  names: Object.keys(SOUNDS) as SoundName[],
};

export const sfx = {
  /** Wax seal pressed: low thud. */
  seal: () => sound.play("seal"),
  /** Level up. */
  ascend: () => sound.play("level"),
  anvil: () => sound.play("anvil"),
};

import { useEffect } from "react";
import type { WorkerSource } from "./source";

/** Very small sounds, made on the spot, and only when asked for: what the figures do can be heard. */

const KEY = "nocturne.lab.sound";
export const heard = () => localStorage.getItem(KEY) === "1";
export const hear = (on: boolean) => localStorage.setItem(KEY, on ? "1" : "0");

class Voice {
  private ctx = new AudioContext();
  private out = this.ctx.createGain();
  constructor() {
    this.out.gain.value = 0.16;
    this.out.connect(this.ctx.destination);
  }
  note(hz: number, at: number, length: number, type: OscillatorType = "sine", power = 1) {
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(power, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + length);
  }
  stop() {
    void this.ctx.close();
  }
}
/** Figures that ring when they grow, and those that knock when they fall. */
const UP = ["caught", "goals", "us", "them", "found", "out", "food", "delivered", "done"];
const DOWN = ["alive"];

/** `on`: the person asked for it. A record climbs, a new generation knocks softly, the rest ticks. */
export function useSound(source: WorkerSource | null, on: boolean) {
  useEffect(() => {
    if (!source || !on) return;
    const v = new Voice();
    let was: Record<string, number> | null = null;
    let events = source.diary.events.length;
    const i = setInterval(() => {
      const h = source.cur?.hud;
      if (!h || document.hidden) return;
      if (was) {
        const n = source.diary.events.length;
        if (n > events) [523, 659, 784].forEach((f, k) => v.note(f, k * 0.09, 0.5, "sine", 0.8));
        else if ((h.best ?? 0) > (was.best ?? 0)) (v.note(659, 0, 0.35), v.note(880, 0.08, 0.45));
        else if ((h.shown ?? h.generation) !== (was.shown ?? was.generation)) v.note(110, 0, 0.18, "triangle", 0.9);
        else if (UP.some((k) => h[k]! > was![k]!)) v.note(740, 0, 0.16, "sine", 0.5);
        else if (DOWN.some((k) => h[k]! < was![k]!)) v.note(150, 0, 0.09, "triangle", 0.5);
        events = n;
      }
      was = h;
    }, 160);
    return () => (clearInterval(i), v.stop());
  }, [source, on]);
}

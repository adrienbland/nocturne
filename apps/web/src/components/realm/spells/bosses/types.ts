import type { P } from "../ink";

/** The plate a beast is engraved on, in its own units; the ground is at 560. */
export const W = 900;
export const H = 600;
export const GROUND = 560;

/** Everything a beast is, at one moment. */
export interface Mood {
  /** Seconds; a still picture always asks for the same one. */
  t: number;
  /** What is left of it, 0 to 1: wounds, broken horns, torn wings follow. */
  hp: number;
  /** 0 calm, 1 enraged. */
  rage: number;
  /** 0 to 1: thrown back by a blow. */
  recoil: number;
  /** 0 to 1: head down, mouth open, breathing on what is under it. */
  strike: number;
}
/** Where things are, for what leaves the plate or lands on it. */
export interface Marks {
  mouth: P;
  /** Angle of the breath. */
  aim: number;
  /** Where a blow lands: the last wound open. */
  hurt: P;
}
export type Draw = (g: CanvasRenderingContext2D, m: Mood) => Marks;

export const mix = (a: number, b: number, f: number) => a + (b - a) * f;
/** One pose going to another, point by point. */
export const blend = (a: P[], b: P[], f: number): P[] => (f <= 0 ? a : a.map((p, i) => [mix(p[0], b[i]![0], f), mix(p[1], b[i]![1], f)]));
/** How open the i-th of n wounds is: they come one after the other as the hit points go. */
export const open = (hp: number, i: number, n: number) => Math.max(0, Math.min(1, (1 - hp) * (n + 0.35) - i));

import type { Burin } from "../ink";

/** 0 hatchling, 1 young, 2 grown, 3 great, 4 elder. */
export type Stage = 0 | 1 | 2 | 3 | 4;
/** A posture is a handful of numbers: what moves is made by changing them. */
export type Pose = Record<string, number>;

export interface Beast {
  /** Size of the picture, in units; everything it does stays inside. */
  w: number;
  h: number;
  /** Where the light comes from when no pointer says otherwise. */
  light: number;
  rest: Pose;
  /** Its own act: the posture at `t` seconds, over what it was at rest. */
  act: (t: number, stage: Stage) => Pose;
  /** Length of the act, seconds. */
  lasts: number;
  /** What does not move (moon, branch, rock), drawn once. */
  scene: (b: Burin, stage: Stage) => void;
  draw: (b: Burin, p: Pose, stage: Stage, t: number) => void;
}

/** Keys [second, value]: goes from one to the next, softly. */
export function track(t: number, keys: readonly (readonly [number, number])[]): number {
  if (t <= keys[0]![0]) return keys[0]![1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i]!;
    if (t < t1) {
      const [t0, v0] = keys[i - 1]!;
      const f = (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * f * f * (3 - 2 * f);
    }
  }
  return keys[keys.length - 1]![1];
}
/** Goes past its end, then settles: for what has weight. */
export const settle = (t: number, from: number, time: number, wobble = 0.12) => {
  const f = Math.min(1, Math.max(0, (t - from) / time));
  return f === 0 ? 0 : f === 1 ? 1 : 1 - Math.cos(f * Math.PI * 2.5) * (1 - f) ** (2 / (wobble * 8 + 0.6));
};

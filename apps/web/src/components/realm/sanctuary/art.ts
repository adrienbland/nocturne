import type { Citadel } from "./state";
import type { Sky } from "./season";
import type { G } from "./pen";
import type { Box, RoomId } from "./world";

/** What the rooms are given, and what they give back. */
export interface Light {
  x: number;
  y: number;
  r: number;
  /** 0 to 1 each. */
  c: readonly [number, number, number];
  a: number;
  /** Trembles like a flame; the number shifts it from its neighbours. */
  flame?: number;
}
export const WARM = [1, 0.74, 0.44] as const;
export const EMBERS = [1, 0.52, 0.2] as const;
export const COOL = [0.66, 0.74, 1] as const;
export const BLOODY = [0.95, 0.2, 0.24] as const;
export const PALE = [0.94, 0.92, 0.88] as const;

export interface Frame {
  /** Seconds, for the movement. */
  t: number;
  dt: number;
  sky: Sky;
  hero: { x: number; y: number; vx: number };
  /** What has been found, and what is open. */
  open: { cell: boolean; ledger: boolean };
  /** What the one who works here is doing, once in place. */
  at(r: RoomId): string | null;
  /** Something at x, `r` wide on each side, is on screen. */
  sees(x: number, r: number): boolean;
  /** Draws a light in a box, behind those who pass there. */
  behind(box: Box, paint: (g: G) => void, g: G): void;
  /** Seconds since the bell was struck. */
  rung: number;
}
/** Something with a name: shown when one comes near it. */
export interface Named {
  x: number;
  y: number;
  r: number;
  name: string;
  /** Facts: a key of i18n (sanctuary.at.*) and its numbers. */
  say?: string;
  n?: number;
  m?: number;
}
export interface RoomArt {
  /** Darker or lighter than the others without a lamp (1). */
  dim?: number;
  /** Changes when the still drawing must be made again. */
  key?(s: Citadel, sky: Sky): string;
  back(g: G, s: Citadel, sky: Sky): void;
  /** Moves, drawn over `back` before the light is taken away. */
  live?(g: G, s: Citadel, f: Frame): void;
  /** Over the people, before the light. */
  front?(g: G, s: Citadel, f: Frame): void;
  /** Flames and embers: over the darkness. */
  glow?(g: G, s: Citadel, f: Frame): void;
  lights(s: Citadel, f: Frame): Light[];
  named?(s: Citadel): Named[];
}

import { FIGURE_NAMES, FIGURES, STAR_NAMES, STARS } from "./stars";
import { stand, type Place } from "./heavens";

/** The stars above a place, ready to be drawn. Unpacked once, the first time somebody looks up. */
export interface Star {
  ra: number;
  dec: number;
  mag: number;
  /** 0 blue to 9 red. */
  tint: number;
  name?: string;
}
const n36 = (s: string, i: number, l: number) => parseInt(s.slice(i, i + l), 36);
const spot = (s: string, i: number): [number, number] => [n36(s, i, 3) / 10, n36(s, i + 3, 3) / 10 - 90];
let stars: Star[] | undefined;
export const allStars = () =>
  (stars ??= Array.from({ length: STARS.length / 8 }, (_, i) => {
    const [ra, dec] = spot(STARS, i * 8);
    return { ra, dec, mag: n36(STARS, i * 8 + 6, 1) / 5 - 1.5, tint: Number(STARS[i * 8 + 7]), name: STAR_NAMES[i] };
  }));
let figures: [number, number][][] | undefined;
export const allFigures = () => (figures ??= FIGURES.split("/").map((l) => Array.from({ length: l.length / 6 }, (_, i) => spot(l, i * 6))));
export const figureNames = (fr: boolean) =>
  FIGURE_NAMES.split("/").map((l) => {
    const [ra, dec] = spot(l, 0);
    return { ra, dec, name: l.slice(6).split("|")[fr ? 0 : 1]! };
  });

/** The colour of a star, from ice to ember. */
export const TINTS = ["206,220,255", "214,226,255", "226,234,255", "242,240,238", "250,244,232", "255,240,214", "255,228,190", "255,214,170", "255,198,150", "255,180,136"];

/**
 * A flat window on the sky: looks to `az` (its middle, at `x`), the horizon at `y`, `k` pixels a
 * degree. Returns where a point of the sky falls on it, or null when it is under the ground.
 */
export function pane(ms: number, place: Place, view: { az: number; x: number; y: number; k: number }) {
  return (ra: number, dec: number): [number, number, number] | null => {
    const s = stand(ra, dec, ms, place);
    if (s.alt < -2) return null;
    const d = ((s.az - view.az + 540) % 360) - 180;
    return [view.x + d * view.k, view.y - s.alt * view.k, s.alt];
  };
}

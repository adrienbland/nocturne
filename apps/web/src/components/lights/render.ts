import type { LightEffect, LightPicture } from "@nocturne/shared";
import { KEYS } from "../learn/typing/keyboard";

/** The keyboard lights drawn on screen, the way the keyboards show them (the server draws the same for the laptop). */

/** The row above the numbers, which the typing page does not show. */
export const UPPER = ["Escape", ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`), "Delete"].map((code, i) => ({ code, x: i, w: code === "Delete" ? 2 : 1, row: -1, label: code === "Escape" ? "Échap" : code === "Delete" ? "Suppr" : code }));
const PLACES = new Map<string, [number, number]>([...UPPER, ...KEYS].map((k) => [k.code, [k.x + k.w / 2, k.row]]));

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, k: number) => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * k).toString(16).padStart(2, "0")).join("")}`;
};
export const span = (e: LightEffect) => ("flash" in e ? e.flash.ms : e.wave.ms);

/** The colour of one key, `t` ms after the effect began. */
export function colourOf(code: string, p: LightPicture, e: LightEffect | null, t: number): string {
  const c = p.keys[code] ?? p.base;
  if (!e) return c;
  if ("flash" in e) {
    if (e.flash.keys && !e.flash.keys.includes(code)) return c;
    return mix(c, e.flash.color, Math.min(1, Math.max(0, 1.5 * (1 - t / e.flash.ms))));
  }
  const place = PLACES.get(code);
  if (!place) return c;
  const [x0, y0] = (e.wave.from && PLACES.get(e.wave.from)) || [7.5, 2];
  const r = (t / e.wave.ms) * (Math.max(x0, 15 - x0) + 2.5);
  const k = 1 - Math.abs(Math.hypot(place[0] - x0, place[1] - y0) - r) / 2.2;
  return k > 0 ? mix(c, e.wave.color, k) : c;
}
/** How bright it looks, 0 to 1: dark letters on a light key. */
export const luma = (h: string) => {
  const [r, g, b] = rgb(h);
  return (0.3 * r! + 0.59 * g! + 0.11 * b!) / 255;
};

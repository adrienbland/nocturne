import { moonIllumination, moonPhase } from "./moon";

/**
 * The one light of the app (drawn by `body::before`, styles.css). Tonight's phase gives its strength,
 * the hour its tint, the space its place in the sky. It only moves when one of the three changes.
 */
const EMBER = "238 138 58";
const IVORY = "242 237 227";
const CRIMSON = "215 38 61";

export type Hour = "dawn" | "day" | "dusk" | "night";
export const hourName = (h = new Date().getHours()): Hour => (h >= 5 && h < 9 ? "dawn" : h >= 9 && h < 17 ? "day" : h >= 17 && h < 21 ? "dusk" : "night");

/** [moonlight, tint, strength of the tint] */
const LIGHT: Record<Hour, [number, string, number]> = {
  dawn: [0.055, EMBER, 0.13],
  day: [0.075, CRIMSON, 0.07],
  dusk: [0.045, CRIMSON, 0.16],
  night: [0.05, CRIMSON, 0.13],
};

/** `place`: 0 (right) to 1 (left), the space's position on the way across the sky. */
export function setSky(place: number) {
  const hour = hourName();
  const [base, tint, a] = LIGHT[hour];
  const moon = moonIllumination(moonPhase());
  const up = hour === "night" || hour === "dusk" ? 0.06 * moon : 0;
  const s = document.documentElement.style;
  s.setProperty("--moon-light", `rgb(${IVORY} / ${(base + up).toFixed(3)})`);
  s.setProperty("--sky-tint", `rgb(${tint} / ${a})`);
  s.setProperty("--sky-x", `${Math.round(30 - place * 54)}vw`);
}

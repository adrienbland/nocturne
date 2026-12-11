/** Moon phase from a reference new moon (2000-01-06 18:14 UTC), synodic month 29.530588853 days. */
const SYNODIC = 29.530588853;
const REF = Date.UTC(2000, 0, 6, 18, 14);

/** 0 = new, 0.5 = full, back to 1. */
export function moonPhase(date: Date = new Date()): number {
  const days = (date.getTime() - REF) / 86_400_000;
  return (((days % SYNODIC) + SYNODIC) % SYNODIC) / SYNODIC;
}

/** Illuminated fraction 0..1. */
export function moonIllumination(phase: number): number {
  return (1 - Math.cos(phase * 2 * Math.PI)) / 2;
}

export type MoonPhaseName = "new" | "waxingCrescent" | "firstQuarter" | "waxingGibbous" | "full" | "waningGibbous" | "lastQuarter" | "waningCrescent";

export function moonPhaseName(phase: number): MoonPhaseName {
  const names: MoonPhaseName[] = ["new", "waxingCrescent", "firstQuarter", "waxingGibbous", "full", "waningGibbous", "lastQuarter", "waningCrescent"];
  return names[Math.round(phase * 8) % 8];
}

/**
 * SVG path of the lit part of a moon of radius r centred at (r, r).
 * The terminator is an ellipse whose x-radius shrinks to 0 at the quarters.
 */
export function moonLitPath(phase: number, r: number): string {
  const waxing = phase < 0.5;
  const k = Math.cos(phase * 2 * Math.PI); // 1 new → -1 full → 1 new
  const rx = Math.abs(k) * r;
  const top = `${r} 0`;
  const bottom = `${r} ${2 * r}`;
  // Outer limb: right half when waxing, left half when waning.
  const limbSweep = waxing ? 1 : 0;
  // Terminator bulges toward the lit side after the quarter (gibbous), away before it (crescent).
  const gibbous = k < 0;
  const termSweep = waxing ? (gibbous ? 1 : 0) : gibbous ? 0 : 1;
  return `M ${top} A ${r} ${r} 0 0 ${limbSweep} ${bottom} A ${rx} ${r} 0 0 ${termSweep} ${top} Z`;
}

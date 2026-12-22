import { memo } from "react";
import { moonPhase } from "../lib/moon";

/**
 * The moon as an engraver would cut it: parallels of latitude whose thickness carries the light.
 * Everything is computed (sphere, sun direction from the phase, seas, craters), then kept: a phase
 * and a number of lines always give the same path.
 */

/** Seas: x, y (−1..1 on the disc, y down), radius, depth. */
const SEAS: [number, number, number, number][] = [
  [-0.3, -0.42, 0.29, 0.5],
  [0.2, -0.36, 0.19, 0.52],
  [0.36, -0.08, 0.23, 0.5],
  [0.67, -0.28, 0.1, 0.5],
  [-0.62, -0.12, 0.3, 0.42],
  [-0.52, 0.12, 0.2, 0.36],
  [-0.2, 0.3, 0.2, 0.38],
  [-0.5, 0.42, 0.11, 0.42],
  [0.58, 0.12, 0.16, 0.42],
  [0.44, 0.28, 0.09, 0.4],
  [0.0, -0.78, 0.13, 0.25],
  [-0.05, 0.02, 0.12, 0.28],
];
/** Craters: x, y, radius. The first one is Tycho, with its rays. */
const CRATERS: [number, number, number][] = [
  [-0.12, 0.68, 0.055],
  [-0.33, -0.16, 0.06],
  [-0.6, -0.22, 0.035],
  [-0.12, -0.7, 0.045],
  [0.1, 0.52, 0.06],
  [0.3, 0.62, 0.05],
  [0.02, 0.36, 0.045],
  [0.55, 0.5, 0.06],
  [-0.42, 0.66, 0.05],
  [0.24, 0.84, 0.05],
  [0.72, -0.02, 0.04],
  [0.48, -0.62, 0.045],
];

const bump = (d: number, r: number) => Math.exp(-(d * d) / (2 * r * r));

/** Light at a point of the disc, 0 to 1. */
function light(x: number, y: number, sun: [number, number]): number {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  const lambert = x * sun[0] + z * sun[1];
  if (lambert <= 0) return 0;
  let albedo = 1;
  for (const [sx, sy, r, depth] of SEAS) {
    const d = Math.hypot(x - sx, y - sy) / r;
    albedo -= depth * (1 / (1 + Math.exp((d - 1) * 7)));
  }
  albedo = Math.max(0.34, albedo);
  for (const [cx, cy, r] of CRATERS) {
    const d = Math.hypot(x - cx, y - cy);
    if (d < r * 2) albedo += 0.34 * bump(d - r, r * 0.28) - 0.4 * bump(d, r * 0.5);
  }
  const [tx, ty] = CRATERS[0]!;
  const d = Math.hypot(x - tx, y - ty);
  const ray = Math.pow(Math.abs(Math.cos(Math.atan2(y - ty, x - tx) * 4.5)), 14) * Math.max(0, 1 - d / 0.85);
  albedo += 0.22 * ray;
  return Math.min(1, Math.pow(lambert, 0.62) * Math.max(0.12, albedo));
}

const cache = new Map<string, string>();

/** Ribbons, one per parallel, in a 200 × 200 box. */
export function moonEngraving(phase: number, lines = 74): string {
  const key = `${Math.round(phase * 60)}/${lines}`;
  const known = cache.get(key);
  if (known) return known;
  const a = (Math.round(phase * 60) / 60) * 2 * Math.PI;
  const sun: [number, number] = [Math.sin(a), -Math.cos(a)];
  const tilt = 0.22;
  const step = 200 / lines;
  const samples = Math.round(lines * 0.9);
  let path = "";
  for (let i = 0; i < lines; i++) {
    const s = -1 + (2 * (i + 0.5)) / lines; // sin of the latitude, evenly spaced: even lines
    const c = Math.sqrt(1 - s * s);
    const top: string[] = [];
    const bottom: string[] = [];
    for (let k = 0; k <= samples; k++) {
      const lon = -Math.PI / 2 + (Math.PI * k) / samples;
      const x = c * Math.sin(lon);
      const y = s * Math.cos(tilt) + c * Math.cos(lon) * Math.sin(tilt) * 0.55;
      if (x * x + y * y > 1) continue;
      const w = (0.09 + 0.8 * light(x, y, sun)) * step * 0.5;
      const px = 100 + 100 * x;
      const py = 100 + 100 * y;
      top.push(`${px.toFixed(1)} ${(py - w).toFixed(2)}`);
      bottom.push(`${px.toFixed(1)} ${(py + w).toFixed(2)}`);
    }
    if (top.length > 1) path += `M${top.join("L")}L${bottom.reverse().join("L")}Z`;
  }
  cache.set(key, path);
  return path;
}

/** The engraved moon alone. Below 60 px, use `PhaseDisc`: lines that thin only make a grey. */
export const Etching = memo(function Etching({ phase = moonPhase(), lines, className = "", color = "#F2EDE3" }: { phase?: number; lines?: number; className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true">
      <circle cx="100" cy="100" r="99.5" fill="#0E0E10" />
      <path d={moonEngraving(phase, lines)} fill={color} />
    </svg>
  );
});

/**
 * Where the moon and the sun really are, without asking anyone: the main terms of Meeus'
 * "Astronomical Algorithms" (chapters 25, 40, 47, 48, 53). Within a minute of arc or two, which is a
 * few minutes of time for a new moon and one or two for a rise. Pure: no page, no clock of its own.
 */
const RAD = Math.PI / 180;
const DAY = 86_400_000;
const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);
const atan2 = (y: number, x: number) => Math.atan2(y, x) / RAD;
const asin = (v: number) => Math.asin(Math.max(-1, Math.min(1, v))) / RAD;
export const turn = (d: number) => ((d % 360) + 360) % 360;
/** −180 to 180. */
export const half = (d: number) => turn(d + 180) - 180;

export interface Place {
  lat: number;
  lon: number;
}

/** Centuries since 2000, in the even time of the planets (it runs about 70 s ahead of ours). */
const century = (ms: number) => (ms + 70_000 - Date.UTC(2000, 0, 1, 12)) / DAY / 36_525;

/* D, M, M', F, then the sine for the longitude (10⁻⁶ °) and the cosine for the distance (m). */
const LON: readonly (readonly [number, number, number, number, number, number])[] = [
  [0, 0, 1, 0, 6288774, -20905355],
  [2, 0, -1, 0, 1274027, -3699111],
  [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158],
  [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620],
  [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755],
  [2, 0, 0, -2, 15327, 10321],
  [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782],
  [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636],
  [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379],
  [1, 1, 0, 0, 4987, -16675],
  [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445],
  [4, 0, 0, 0, 3861, -11650],
  [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003],
  [2, 0, -1, 2, -2602, 0],
  [2, -1, -2, 0, 2390, 10056],
  [1, 0, 1, 0, -2348, 6322],
  [2, -2, 0, 0, 2236, -9884],
];
const LAT: readonly (readonly [number, number, number, number, number])[] = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
  [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200],
  [2, 1, 0, -1, -3359],
  [2, -1, -1, 1, 2463],
  [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065],
  [0, 1, -1, -1, -1870],
];

/** On the path of the planets: longitude, latitude (°), distance (km). */
export function moonAt(ms: number) {
  const T = century(ms);
  const L = 218.3164477 + 481267.88123421 * T;
  const D = 297.8501921 + 445267.1114034 * T;
  const M = 357.5291092 + 35999.0502909 * T;
  const N = 134.9633964 + 477198.8675055 * T;
  const F = 93.272095 + 483202.0175233 * T;
  const E = 1 - 0.002516 * T;
  let l = 3958 * sin(119.75 + 131.849 * T) + 1962 * sin(L - F);
  let r = 0;
  for (const [d, m, n, f, a, b] of LON) {
    const w = d * D + m * M + n * N + f * F;
    const e = m ? E ** Math.abs(m) : 1;
    l += a * e * sin(w);
    r += b * e * cos(w);
  }
  let b = -2235 * sin(L);
  for (const [d, m, n, f, a] of LAT) b += a * (m ? E : 1) * sin(d * D + m * M + n * N + f * F);
  return { lon: turn(L + l / 1e6), lat: b / 1e6, km: 385000.56 + r / 1000, F: turn(F) };
}
export function sunAt(ms: number) {
  const T = century(ms);
  const M = 357.52911 + 35999.05029 * T;
  const c = (1.914602 - 0.004817 * T) * sin(M) + 0.019993 * sin(2 * M) + 0.000289 * sin(3 * M);
  return { lon: turn(280.46646 + 36000.76983 * T + c - 0.00569) };
}
const tilt = (ms: number) => 23.439291 - 0.0130042 * century(ms);
/** Right ascension and declination. */
function equator(lon: number, lat: number, eps: number) {
  return {
    ra: turn(atan2(sin(lon) * cos(eps) - Math.tan(lat * RAD) * sin(eps), cos(lon))),
    dec: asin(sin(lat) * cos(eps) + cos(lat) * sin(eps) * sin(lon)),
  };
}
/** The angle of the sky over a longitude. */
export function skyTurn(ms: number, lon: number) {
  const d = (ms - Date.UTC(2000, 0, 1, 12)) / DAY;
  return turn(280.46061837 + 360.98564736629 * d + lon);
}
/** Height, bearing (0 north, 90 east), and how much what is there leans from its upright. */
export function stand(ra: number, dec: number, ms: number, p: Place) {
  const h = half(skyTurn(ms, p.lon) - ra);
  const alt = asin(sin(p.lat) * sin(dec) + cos(p.lat) * cos(dec) * cos(h));
  return {
    alt,
    az: turn(atan2(sin(h), cos(h) * sin(p.lat) - Math.tan(dec * RAD) * cos(p.lat)) + 180),
    lean: atan2(sin(h), Math.tan(p.lat * RAD) * cos(dec) - sin(dec) * cos(h)),
  };
}

/** 0 new, 0.25 first quarter, 0.5 full, back to 1. */
export const phaseAt = (ms: number) => turn(moonAt(ms).lon - sunAt(ms).lon) / 360;

/** The next time the phase is `target`, after `ms` (before it with `way` −1). */
export function phaseTime(target: number, ms: number, way: 1 | -1 = 1): number {
  const month = 29.530588853 * DAY;
  let gap = way * turn(way * (target - phaseAt(ms)) * 360) / 360;
  // Within ten minutes of it, it is this one that is passing.
  if (Math.abs(gap) > 1 - 10 / 42_524) gap = 0;
  let t = ms + gap * month;
  for (let i = 0; i < 8; i++) {
    const d = half((target - phaseAt(t)) * 360) / 360;
    t += d * month;
    if (Math.abs(d) < 1e-6) break;
  }
  return t;
}

export interface MoonNow {
  phase: number;
  lit: number;
  km: number;
  /** The sun as the moon sees it from us: x right, y up, z towards us. North up. */
  sun: [number, number, number];
  /** Her pole, from north, anticlockwise (°); what she shows of her sides (°). */
  roll: number;
  look: [lon: number, lat: number];
  ra: number;
  dec: number;
}
export function moonNow(ms: number): MoonNow {
  const m = moonAt(ms);
  const s = sunAt(ms);
  const eps = tilt(ms);
  const { ra, dec } = equator(m.lon, m.lat, eps);
  const sun = equator(s.lon, 0, eps);
  const phase = turn(m.lon - s.lon) / 360;
  // Angle at the moon between us and the sun, and the side the light comes from.
  const psi = Math.acos(Math.max(-1, Math.min(1, cos(m.lat) * cos(m.lon - s.lon)))) / RAD;
  const i = atan2(149_598_000 * sin(psi), m.km - 149_598_000 * cos(psi));
  const limb = atan2(cos(sun.dec) * sin(sun.ra - ra), sin(sun.dec) * cos(dec) - cos(sun.dec) * sin(dec) * cos(sun.ra - ra));
  // Her own axis (chapter 53).
  const I = 1.54242;
  const node = 125.0445479 - 1934.1362891 * century(ms);
  const W = m.lon - node;
  const A = atan2(sin(W) * cos(m.lat) * cos(I) - sin(m.lat) * sin(I), cos(W) * cos(m.lat));
  const b = asin(-sin(W) * cos(m.lat) * sin(I) - sin(m.lat) * cos(I));
  const X = sin(I) * sin(node);
  const Y = sin(I) * cos(node) * cos(eps) - cos(I) * sin(eps);
  const roll = asin((Math.hypot(X, Y) * cos(ra - atan2(X, Y))) / cos(b));
  return {
    phase,
    lit: (1 + cos(i)) / 2,
    km: m.km,
    sun: [-sin(i) * sin(limb), sin(i) * cos(limb), cos(i)],
    roll,
    look: [half(A - m.F), b],
    ra,
    dec,
  };
}

/** Days since she was new. */
export const ageAt = (ms: number) => Math.max(0, (ms - phaseTime(0, ms, -1)) / DAY);

/** Height of the two lights over a place. */
export function lights(ms: number, p: Place) {
  const m = moonAt(ms);
  const eps = tilt(ms);
  const a = equator(m.lon, m.lat, eps);
  const b = equator(sunAt(ms).lon, 0, eps);
  const moon = stand(a.ra, a.dec, ms, p);
  const near = asin(6378.14 / m.km);
  return { moon: { ...moon, alt: moon.alt - near * cos(moon.alt) }, sun: stand(b.ra, b.dec, ms, p) };
}

export interface Day {
  moonrise: number | null;
  moonset: number | null;
  sunrise: number | null;
  sunset: number | null;
  /** The moon at her highest, and how high. */
  top: number;
  height: number;
  /** One height every ten minutes from midnight to midnight. */
  curve: { t: number; moon: number; sun: number }[];
}
/** What rises and sets on the day that begins at `from` and ends at `to`. */
export function daySky(from: number, to: number, p: Place): Day {
  const step = 600_000;
  const curve: Day["curve"] = [];
  for (let t = from; t <= to; t += step) {
    const l = lights(t, p);
    curve.push({ t, moon: l.moon.alt, sun: l.sun.alt });
  }
  const out: Day = { moonrise: null, moonset: null, sunrise: null, sunset: null, top: from, height: -90, curve };
  const cross = (k: "moon" | "sun", edge: number, up: "moonrise" | "sunrise", down: "moonset" | "sunset") => {
    for (let i = 1; i < curve.length; i++) {
      const [a, b] = [curve[i - 1]![k] - edge, curve[i]![k] - edge];
      if (a < 0 === b < 0) continue;
      const t = curve[i - 1]!.t + (step * a) / (a - b);
      out[a < 0 ? up : down] ??= t;
    }
  };
  // The upper edge at the horizon, lifted by the air.
  cross("moon", -0.83, "moonrise", "moonset");
  cross("sun", -0.833, "sunrise", "sunset");
  for (const c of curve) if (c.moon > out.height) ((out.height = c.moon), (out.top = c.t));
  return out;
}

/** The shadow of the Earth where the moon is: how far its middle is from hers and how large it is, in moon radii; north up. */
export function shadowAt(ms: number): { x: number; y: number; r: number; soft: number } {
  const m = moonAt(ms);
  const s = sunAt(ms);
  const px = asin(6378.14 / m.km);
  const own = 0.272481 * px;
  const eps = tilt(ms);
  const a = equator(m.lon, m.lat, eps);
  const b = equator(s.lon + 180, 0, eps);
  return {
    x: (-half(b.ra - a.ra) * cos(a.dec)) / own,
    y: (b.dec - a.dec) / own,
    r: (1.02 * (px + 0.00244 - 0.2666)) / own,
    soft: (1.02 * (px + 0.00244 + 0.2666)) / own,
  };
}
export interface Eclipse {
  at: number;
  /** Part of her width in the shadow: 1 and more is total. */
  depth: number;
  kind: "total" | "partial";
}
/** The next eclipses of the moon after `ms` (the pale ones that nobody sees are left out). */
export function eclipses(ms: number, count: number, years = 12): Eclipse[] {
  const out: Eclipse[] = [];
  for (let t = phaseTime(0.5, ms - DAY / 4), n = 0; out.length < count && n < years * 12.4; t = phaseTime(0.5, t + 20 * DAY), n++) {
    if (Math.abs(moonAt(t).lat) > 1.7) continue;
    let best = { at: t, d: 99, r: 0 };
    for (let k = -90; k <= 90; k += 2) {
      const s = shadowAt(t + k * 60_000);
      const d = Math.hypot(s.x, s.y);
      if (d < best.d) best = { at: t + k * 60_000, d, r: s.r };
    }
    const depth = (best.r + 1 - best.d) / 2;
    if (depth > 0.02 && best.at + 7_200_000 > ms) out.push({ at: best.at, depth, kind: depth >= 1 ? "total" : "partial" });
  }
  return out;
}

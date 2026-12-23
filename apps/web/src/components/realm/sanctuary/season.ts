import { moonIllumination, moonPhase } from "../../../lib/moon";

/** The hour, the moon and the time of year over the citadel. Pure: given a date, always the same sky. */
export type Feast = "yule" | "hallows" | "saint-jean" | "none";
export type Weather = "clear" | "flakes" | "rain" | "leaves" | "petals" | "fireflies";
export interface Sky {
  /** 0 to 24. */
  hour: number;
  rise: number;
  set: number;
  /** 0 night, 1 full day. */
  day: number;
  /** 0 to 1, around sunrise and around sunset. */
  dawn: number;
  dusk: number;
  /** 0 new, 0.5 full. */
  phase: number;
  /** Light the moon gives now, 0 to 1. */
  moon: number;
  /** Where it is, 0 (rising, left) to 1 (setting, right), and how high, 0 to 1. */
  moonX: number;
  moonY: number;
  season: "winter" | "spring" | "summer" | "autumn";
  feast: Feast;
  weather: Weather;
  /** 0 to 1. */
  /** White on roofs and ledges, 0 to 1. */
  frost: number;
  asleep: boolean;
}

const smooth = (a: number, b: number, v: number) => {
  const f = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return f * f * (3 - 2 * f);
};
/** The same number for the same day: the weather does not change at each visit. */
const dice = (d: Date, salt: number) => {
  const n = Math.sin((d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate()) * 12.9898 + salt * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

export function feastOf(d: Date): Feast {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (m === 12 || (m === 1 && day <= 6)) return "yule";
  if ((m === 10 && day >= 18) || (m === 11 && day <= 2)) return "hallows";
  if (m === 6 && day >= 20 && day <= 26) return "saint-jean";
  return "none";
}

export function skyOf(d: Date): Sky {
  const hour = d.getHours() + d.getMinutes() / 60;
  const doy = (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 86_400_000;
  const c = Math.cos(((doy + 10) / 365.25) * 2 * Math.PI); // 1 in the heart of winter
  const rise = 7.35 + 1.35 * c;
  const set = 19.4 - 2.4 * c;
  const day = smooth(rise - 0.7, rise + 1.4, hour) * (1 - smooth(set - 1.4, set + 0.7, hour));
  const dawn = smooth(rise - 1.4, rise, hour) * (1 - smooth(rise, rise + 1.8, hour));
  const dusk = smooth(set - 1.8, set, hour) * (1 - smooth(set, set + 1.6, hour));
  // The moon crosses the sky from dusk to dawn; by day it is only a pale coin, where it was.
  const long = 24 - (set - rise) + 1.6;
  const since = (hour - (set - 0.8) + 24) % 24;
  const moonX = Math.min(1, since / long);
  const phase = moonPhase(d);
  const m = d.getMonth() + 1;
  const feast = feastOf(d);
  const luck = dice(d, 3);
  const cold = feast === "yule" || ((m === 1 || m === 2) && dice(d, 1) < 0.5);
  const weather: Weather = cold ? "flakes" : m === 10 || m === 11 ? (luck < 0.3 ? "rain" : "leaves") : m === 3 || m === 2 ? (luck < 0.4 ? "rain" : "clear") : m === 4 || m === 5 ? (luck < 0.2 ? "rain" : "petals") : m >= 6 && m <= 8 ? (luck < 0.12 ? "rain" : day < 0.5 ? "fireflies" : "clear") : "clear";
  return {
    hour,
    rise,
    set,
    day,
    dawn,
    dusk,
    phase,
    moon: moonIllumination(phase) * (1 - day * 0.92) * (weather === "rain" ? 0.4 : 1),
    moonX,
    moonY: Math.sin(Math.PI * Math.min(1, Math.max(0, moonX))),
    season: m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "autumn",
    feast,
    weather,
    frost: cold ? 1 : 0,
    asleep: hour >= 23 || hour < 6,
  };
}

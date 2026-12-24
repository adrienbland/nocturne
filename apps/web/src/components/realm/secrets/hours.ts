import { queryClient } from "../../../lib/queries";
import { life, onceToday } from "../alive";
import { eclipses, daySky, lights, sunAt } from "../moon/heavens";
import { getTown } from "../moon/place";
import { whenFree } from "./gate";
import { hot, nobodyUp, elite, risen } from "./play";
import type { Pulse } from "../../server/Pulse";

/** What comes at its hour: 3:33, 13:37, and the moon when she really rises over the chosen town. */
const HOT = 85;
const at = (h: number, m: number, now: Date) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).getTime();
  return d > now.getTime() ? d : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, h, m).getTime();
};
export function moonriseOn(d: Date): number | null {
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return daySky(from, from + 86_400_000, getTown()).moonrise;
}

export function hours(): () => void {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (when: number, run: () => void) => {
    const id = setTimeout(() => (timers.delete(id), run()), Math.max(0, when - Date.now()) + 60);
    timers.add(id);
  };
  /** Said in its own minutes or not at all: the browser may have slept. */
  const say = (key: string, when: number, late: number, play: () => number) =>
    whenFree(() => (Date.now() - when > late || !life() || !onceToday(key) ? 0 : play()));
  const minute = (h: number, m: number, key: string, play: () => number) => {
    const now = new Date();
    if (now.getHours() === h && now.getMinutes() === m) later(Date.now() + 3000, () => say(key, new Date(now).setSeconds(0, 0), 60_000, play));
    const next = () => {
      const when = at(h, m, new Date());
      later(when, () => (say(key, when, 60_000, play), next()));
    };
    next();
  };
  minute(3, 33, "hour.wolf", nobodyUp);
  minute(13, 37, "hour.leet", elite);

  const moon = () => {
    const now = new Date();
    const today = moonriseOn(now);
    const next = today && today > now.getTime() - 180_000 ? today : moonriseOn(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    // Some days she does not rise: looked at again at midnight.
    if (!next) return later(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime(), moon);
    later(next, () => {
      say("sky.moonrise", next, 240_000, risen);
      later(Date.now() + 600_000, moon);
    });
  };
  // Not while the app is still opening.
  later(Date.now() + 6000, moon);
  return () => timers.forEach(clearTimeout);
}

/** Going down to the server while it is really hot. */
export function tooHot() {
  const temp = queryClient.getQueryData<Pulse>(["pulse"])?.cpu.temp ?? null;
  if (temp !== null && temp >= HOT) whenFree(() => (life() && onceToday("state.heat") ? hot(Math.round(temp)) : 0));
}

/* ── Days that the sky decides ── */

const noon = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** The day the sun crosses the equator, whatever the calendar says. */
export function isEquinox(d: Date): boolean {
  if (![2, 8].includes(d.getMonth())) return false;
  const [a, b] = [sunAt(noon(d)).lon, sunAt(noon(d) + 86_400_000).lon];
  return a > 350 && b < 10 ? true : a < 180 && b >= 180;
}
/** The shadow is on her now, and she can be seen from the chosen town. */
export function eclipseNow(d: Date): boolean {
  const e = eclipses(d.getTime() - 5_400_000, 1, 0.05)[0];
  return !!e && Math.abs(e.at - d.getTime()) < 5_400_000 && lights(d.getTime(), getTown()).moon.alt > 0;
}

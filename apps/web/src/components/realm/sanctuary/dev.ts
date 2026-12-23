import { moonPhase } from "../../../lib/moon";
import type { Engine } from "./engine";
import { skyOf } from "./season";
import type { RoomId } from "./world";

/**
 * Only in development: `__sanctuary` in the console, to look at any place, at any hour of any day.
 *   __sanctuary.room("crypt"); __sanctuary.at("2026-10-31T23:30"); __sanctuary.moon("full"); __sanctuary.hour(6.5)
 */
export function expose(engine: Engine) {
  const now = () => new Date(engine.frozen ?? Date.now());
  const show = (d: Date | null) => {
    engine.frozen = d;
    engine.sky = skyOf(d ?? new Date());
    engine.wake();
    if (engine.life === 0) engine.still();
  };
  const all = {
    engine,
    /** Teleports. */
    put: (floor: string, x: number) => (engine.put(floor, x), engine.wake()),
    room: (id: RoomId) => engine.jump(id),
    /** A date, or null for now. */
    at: (d: string | null) => show(d ? new Date(d) : null),
    hour(h: number) {
      const d = now();
      d.setHours(Math.floor(h), Math.round((h % 1) * 60));
      show(d);
    },
    /** The nearest night with this moon. */
    moon(p: "new" | "first" | "full" | "last") {
      const want = { new: 0, first: 0.25, full: 0.5, last: 0.75 }[p];
      const off = (d: Date) => Math.min(Math.abs(moonPhase(d) - want), 1 - Math.abs(moonPhase(d) - want));
      const days = Array.from({ length: 30 }, (_, i) => new Date(+now() + (i - 15) * 86_400_000));
      show(days.sort((a, b) => off(a) - off(b))[0]!);
    },
    season(s: "winter" | "spring" | "summer" | "autumn" | "yule" | "hallows") {
      const d = now();
      const [m, day] = { winter: [1, 3], spring: [4, 5], summer: [6, 12], autumn: [9, 8], yule: [11, 24], hallows: [9, 31] }[s] as [number, number];
      d.setMonth(m, day);
      show(d);
    },
    /** A fixed camera: x, y, zoom. Nothing: it follows again. */
    shot: (x?: number, y?: number, z = 1.4) => ((engine.shot = x === undefined ? null : { x, y: y!, z }), engine.wake()),
    cost: () => ({ ...engine.cost }),
  };
  (window as unknown as { __sanctuary: unknown }).__sanctuary = all;
  return () => void delete (window as unknown as { __sanctuary?: unknown }).__sanctuary;
}

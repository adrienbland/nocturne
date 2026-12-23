import type { RpgStat } from "@nocturne/shared";

/**
 * What happens in the app, told to those who live in it. A page says it once, in one line; the
 * familiar, the spells, the sounds and the secrets listen. Nobody waits for an answer.
 *
 *   tell({ kind: "stamp", stat: "forge", at: center(e.currentTarget) });
 */
export type Moment =
  /** A contract, a habit or a deadline sealed; `undone` when the seal is taken back. */
  | { kind: "stamp"; stat?: RpgStat; at?: Spot; undone?: boolean }
  /** Essence gained or lost, from anywhere. */
  | { kind: "essence"; stat: RpgStat; delta: number }
  | { kind: "level"; level: number; rank: string; newRank: boolean }
  /** A step of a boss done; `hp` is what is left, 0 to 1. */
  | { kind: "blow"; boss: string; hp: number; at?: Spot }
  | { kind: "slain"; boss: string }
  | { kind: "focus"; state: "start" | "done" | "cancel"; stat?: RpgStat }
  /** Something of the machine: a push, a build, a container, an alert. */
  | { kind: "machine"; what: string; good: boolean }
  | { kind: "page"; path: string; space: string }
  | { kind: "relic"; id: string }
  | { kind: "secret"; id: string }
  /** The familiar was touched, or called. */
  | { kind: "familiar"; how: "pet" | "call" };

/** A point of the window, in CSS pixels. */
export interface Spot {
  x: number;
  y: number;
}
export const center = (el: Element): Spot => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

type Listener = (m: Moment) => void;
const listeners = new Set<Listener>();
export const tell = (m: Moment) =>
  listeners.forEach((l) => {
    try {
      l(m);
    } catch (e) {
      // Nothing of the realm may break the page.
      console.error(e);
    }
  });
export const hear = (l: Listener) => (listeners.add(l), () => void listeners.delete(l));

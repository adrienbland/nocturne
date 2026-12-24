import type { MessageKey } from "../../i18n";
import type { WorldId } from "./sim/core";

/** What the page needs to know about each world: its figures, its shape, what a hand can do in it. */

export type Hud = Record<string, number>;
/** One formatter per number of decimals: making a new one at each figure costs more than drawing. */
const FORMATS = Array.from({ length: 5 }, (_, d) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const num = (v: number, d = 0) => FORMATS[d]!.format(+v.toFixed(d) || 0);
export const SPEEDS = [0.25, 1, 4, 20, 100, -1] as const;
const clock = (h: number) => `${Math.floor(h)} h ${String(Math.floor((h % 1) * 6) * 10).padStart(2, "0")}`;

/** The figures under the picture: value, unit, name. */
export const HUD: Record<WorldId, (h: Hud) => [string, string, MessageKey, Record<string, number>?][]> = {
  circuit: (h) => [
    [num(h.generation!), "", "lab.h.generation"],
    [num(h.score!, 2), "", "lab.h.laps"],
    [num(h.best!, 2), "", "lab.h.bestLaps"],
    [num(h.alive!), `/ ${h.total}`, "lab.h.alive"],
    [h.lap ? num(h.lap, 1) : "–", h.lap ? "s" : "", "lab.h.lap"],
    [num(h.speed!), "", "lab.h.speed"],
  ],
  marcheurs: (h) => [
    [num(h.generation!), "", "lab.h.generation"],
    [num(h.score!, 1), "m", "lab.h.meters"],
    [num(h.best!, 1), "m", "lab.h.record"],
    [num(h.alive!), `/ ${h.total}`, "lab.h.alive"],
    [num(h.left!, 1), "s", "lab.h.left"],
  ],
  labyrinthe: (h) => [
    [num(h.generation!), "", "lab.h.episode"],
    [num(h.score!, 2), "", "lab.h.score"],
    [h.path ? num(h.path) : "–", "", "lab.h.path"],
    [h.shortest ? num(h.shortest) : "–", "", "lab.h.shortest"],
  ],
  chasse: (h) => [
    [num(h.generation!), "", "lab.h.generation"],
    [num(h.caught!), `/ ${h.total}`, "lab.h.caught", { n: h.round! }],
    [num(h.hunterSkill!), "/ 100", "lab.h.hunterSkill"],
    [num(h.preySkill!), "/ 100", "lab.h.preySkill"],
    [num(h.left!, 1), "s", "lab.h.left"],
  ],
  equilibre: (h) => [
    [num(h.generation!), "", "lab.h.update"],
    [num(h.up!, 1), "s", "lab.h.up"],
    [num(h.score!, 1), "s", "lab.h.mean"],
    [num(h.noise! * 100), "%", "lab.h.noise"],
  ],
  ecosysteme: (h) => [
    [num(Math.floor(h.year!) + 1), "", "lab.h.year"],
    [num(h.grazers!), "", "lab.h.grazers"],
    [num(h.hunters!), "", "lab.h.hunters"],
    [num(h.plants!), "", "lab.h.plants"],
    [num(h.oldest!), "", "lab.h.oldest"],
  ],
  cachecache: (h) => [
    [num(h.generation!), "", "lab.h.generation"],
    [num(h.found!), `/ ${h.total}`, "lab.h.found"],
    [num(h.seekSkill!), "/ 100", "lab.h.seekSkill"],
    [num(h.hideSkill!), "/ 100", "lab.h.hideSkill"],
    [num(h.waiting! > 0 ? h.waiting! : h.left!, 1), "s", h.waiting! > 0 ? "lab.h.waiting" : "lab.h.left"],
  ],
  village: (h) => [
    [num(h.generation! + 1), "", "lab.h.day"],
    [clock(h.hour!), "", "lab.h.hour"],
    [num(h.score!), "/ 100", "lab.h.wellbeing"],
    [num(h.faints!), "", "lab.h.faints"],
    [num(h.meal!, 1), "", "lab.h.mealPrice"],
  ],
  football: (h) => [
    [num(h.generation!), "", "lab.h.generation"],
    [`${h.us} – ${h.them}`, "", "lab.h.match"],
    [num(h.goals!, 1), "", "lab.h.goals"],
    [num(h.taken!, 1), "", "lab.h.taken"],
    [num(h.left!, 1), "s", "lab.h.whistle"],
  ],
};
export const ASPECT: Record<WorldId, string> = {
  circuit: "aspect-[5/3]",
  marcheurs: "aspect-[5/4] sm:aspect-[2/1]",
  labyrinthe: "aspect-[5/3]",
  chasse: "aspect-[5/3]",
  equilibre: "aspect-[5/4] sm:aspect-[2/1]",
  ecosysteme: "aspect-[5/3]",
  cachecache: "aspect-[8/5]",
  village: "aspect-[8/5]",
  football: "aspect-[3/2]",
};
/** Worlds where the camera can stay with someone. */
export const FOLLOW: readonly WorldId[] = ["circuit", "chasse", "ecosysteme", "cachecache", "village", "football"];
/** Where two sides meet: two brains can be set against each other. */
export const DUEL: readonly WorldId[] = ["chasse", "cachecache", "football"];
/** Decimals of the mean result of a round, when two brains are compared. */
export const DIGITS: Record<WorldId, number> = { circuit: 2, marcheurs: 1, labyrinthe: 2, equilibre: 1, village: 0, chasse: 1, cachecache: 1, football: 1, ecosysteme: 0 };

export interface Tool {
  id: string;
  label: MessageKey;
  /** Message to the engine; `drag` ones paint while the finger moves. */
  type: string;
  value?: unknown;
  drag?: boolean;
}
/** What a hand can put in each world, beside watching. */
export const TOOLS: Partial<Record<WorldId, Tool[]>> = {
  circuit: [{ id: "cone", label: "lab.hand.cone", type: "block" }],
  marcheurs: [
    { id: "bump", label: "lab.hand.bump", type: "bump", value: "bump" },
    { id: "hole", label: "lab.hand.hole", type: "bump", value: "hole" },
  ],
  chasse: [{ id: "rock", label: "lab.hand.rock", type: "block" }],
  ecosysteme: [{ id: "sow", label: "lab.life.sow", type: "sow", drag: true }],
  cachecache: [
    { id: "wall", label: "lab.brush.wall", type: "paint", value: 1, drag: true },
    { id: "free", label: "lab.brush.free", type: "paint", value: 0, drag: true },
    { id: "crate", label: "lab.hand.crate", type: "block" },
  ],
  football: [{ id: "post", label: "lab.hand.post", type: "block" }],
  village: [
    { id: "bush", label: "lab.hand.bush", type: "paint", value: 2, drag: true },
    { id: "tree", label: "lab.hand.tree", type: "paint", value: 1, drag: true },
    { id: "water", label: "lab.hand.water", type: "paint", value: 3, drag: true },
    { id: "grass", label: "lab.hand.grass", type: "paint", value: 0, drag: true },
  ],
};
/** Distance between two dabs of a dragged tool, in the unit of the world. */
export const DAB: Partial<Record<WorldId, number>> = { ecosysteme: 28, cachecache: 16, village: 20 };

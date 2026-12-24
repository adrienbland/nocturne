import type { ParamDef, SystemId } from "../core";
import type { Trial } from "../../Sweep";

/** What the page needs to know of each system: settings, figures, curves, what a hand can do, what can be measured. */
export interface SystemDef {
  params: ParamDef[];
  /** Figure, decimals, unit. */
  hud: [string, number, string?][];
  charts: { id: string; lines: [string, string][]; max?: number; digits?: number }[];
  tools: { id: string; type: string; value?: unknown; drag?: number }[];
  actions: { id: string; type: string; value?: unknown }[];
  /** Figures of the header read at the end of a try. */
  measures: [string, number][];
  /** Simulated seconds of a try. */
  seconds: number;
  trials: (Trial | null)[];
  aspect: string;
}
const RED = "#D7263D";
const SAGE = "#4FA884";
const BLUE = "#6C8FD6";
const IVORY = "#CFC9BE";
const OCHRE = "#C98B2E";

export const SYSTEM: Record<SystemId, SystemDef> = {
  fourmis: {
    params: [
      { id: "ground", min: 0, max: 2, step: 1, value: 1, choice: 3, reset: true },
      { id: "ants", min: 40, max: 600, step: 20, value: 260 },
      { id: "evaporation", min: 0.01, max: 0.6, step: 0.01, value: 0.08 },
      { id: "wander", min: 0, max: 1, step: 0.05, value: 0.25 },
      { id: "endless", min: 0, max: 1, step: 1, value: 1, choice: 2 },
    ],
    hud: [["food", 0], ["rate", 0], ["trip", 1, "s"], ["short", 0, "%"]],
    charts: [{ id: "rate", lines: [["rate", RED]], digits: 0 }, { id: "short", lines: [["short", BLUE]], max: 100, digits: 0 }],
    tools: [{ id: "wall", type: "wall", value: 1, drag: 8 }, { id: "free", type: "wall", value: 0, drag: 8 }, { id: "food", type: "food" }],
    actions: [{ id: "wash", type: "wash" }],
    measures: [["rate", 0], ["short", 0], ["trip", 1]],
    seconds: 240,
    trials: [{ param: "evaporation", measure: "rate" }, { param: "ants", measure: "rate" }],
    aspect: "aspect-[8/5]",
  },
  epidemie: {
    params: [
      { id: "people", min: 100, max: 400, step: 50, value: 300, reset: true },
      { id: "contagion", min: 0.1, max: 2, step: 0.1, value: 0.7 },
      { id: "length", min: 3, max: 15, step: 1, value: 8 },
      { id: "vaccinated", min: 0, max: 0.9, step: 0.1, value: 0, reset: true },
      { id: "home", min: 0, max: 0.9, step: 0.1, value: 0, reset: true },
      { id: "apart", min: 0, max: 1, step: 0.1, value: 0 },
      { id: "moves", min: 0.4, max: 2, step: 0.1, value: 1 },
    ],
    hud: [["day", 0], ["ill", 0], ["ever", 0, "%"], ["peak", 0, "%"], ["r", 1]],
    charts: [{ id: "town", lines: [["healthy", IVORY], ["safe", SAGE], ["ill", RED]], max: 100, digits: 0 }],
    tools: [{ id: "ill", type: "ill" }],
    actions: [{ id: "vaccine", type: "vaccine" }],
    measures: [["ever", 0], ["peak", 0]],
    seconds: 240,
    trials: [{ param: "vaccinated", measure: "ever" }, { param: "apart", measure: "peak" }],
    aspect: "aspect-[8/5]",
  },
  evacuation: {
    params: [
      { id: "plan", min: 0, max: 2, step: 1, value: 0, choice: 3, reset: true },
      { id: "people", min: 40, max: 400, step: 40, value: 240, reset: true },
      { id: "speed", min: 0.6, max: 3, step: 0.2, value: 1.4 },
    ],
    hud: [["left", 0], ["clock", 0, "s"], ["t95", 0, "s"], ["dense", 0]],
    charts: [{ id: "inside", lines: [["inside", RED]], digits: 0 }],
    tools: [{ id: "wall", type: "wall", drag: 8 }, { id: "floor", type: "floor", drag: 8 }, { id: "exit", type: "exit", drag: 8 }],
    actions: [{ id: "again", type: "again" }],
    measures: [["t95", 0], ["dense", 0]],
    seconds: 200,
    trials: [{ param: "speed", measure: "t95" }, { param: "people", measure: "t95" }],
    aspect: "aspect-[30/19]",
  },
  serveur: {
    params: [
      { id: "rate", min: 1, max: 30, step: 1, value: 8 },
      { id: "work", min: 0.1, max: 1.5, step: 0.1, value: 0.5 },
      { id: "servers", min: 1, max: 12, step: 1, value: 5 },
      { id: "policy", min: 0, max: 3, step: 1, value: 0, choice: 4 },
      { id: "swell", min: 0, max: 0.9, step: 0.1, value: 0 },
      { id: "auto", min: 0, max: 1, step: 1, value: 0, choice: 2 },
    ],
    hud: [["load", 0, "%"], ["p50", 1, "s"], ["p95", 1, "s"], ["wait", 2, "s"], ["theory", 2, "s"], ["refused", 1, "%"]],
    charts: [{ id: "time", lines: [["p50", IVORY], ["p95", RED]], digits: 1 }, { id: "desks", lines: [["servers", BLUE], ["rate", OCHRE]], digits: 0 }],
    tools: [{ id: "break", type: "break" }],
    actions: [{ id: "rush", type: "rush" }],
    measures: [["p95", 1], ["wait", 2], ["refused", 1]],
    seconds: 300,
    trials: [{ param: "policy", measure: "p95" }, { param: "rate", measure: "wait", from: 1, to: 9 }],
    aspect: "aspect-[8/5]",
  },
  reseau: {
    params: [
      { id: "routing", min: 0, max: 2, step: 1, value: 1, choice: 3 },
      { id: "traffic", min: 2, max: 40, step: 2, value: 10 },
      { id: "focus", min: 0, max: 1, step: 0.1, value: 0.3 },
    ],
    hud: [["now", 0, "%"], ["ok", 0], ["lost", 0], ["delay", 1, "s"], ["hops", 1], ["waiting", 0]],
    charts: [{ id: "now", lines: [["now", SAGE]], max: 100, digits: 0 }, { id: "delay", lines: [["delay", RED]], digits: 1 }],
    tools: [{ id: "cut", type: "cut" }],
    actions: [{ id: "repair", type: "repair" }],
    measures: [["share", 0], ["delay", 1], ["waiting", 0]],
    seconds: 150,
    trials: [{ param: "traffic", measure: "share" }, null],
    aspect: "aspect-[8/5]",
  },
  neurones: {
    params: [
      { id: "drawing", min: 0, max: 3, step: 1, value: 0, choice: 4, reset: true },
      { id: "layers", min: 1, max: 3, step: 1, value: 2, reset: true },
      { id: "width", min: 1, max: 16, step: 1, value: 8, reset: true },
      { id: "rate", min: 0.1, max: 10, step: 0.1, value: 2 },
      { id: "noise", min: 0, max: 1, step: 0.1, value: 0.2, reset: true },
    ],
    hud: [["steps", 0], ["loss", 1], ["train", 0, "%"], ["exam", 0, "%"], ["weights", 0]],
    charts: [{ id: "marks", lines: [["train", IVORY], ["exam", RED]], max: 100, digits: 0 }, { id: "loss", lines: [["loss", BLUE]], digits: 1 }],
    tools: [{ id: "red", type: "dot", value: 1, drag: 22 }, { id: "blue", type: "dot", value: -1, drag: 22 }],
    actions: [{ id: "forget", type: "forget" }, { id: "clear", type: "clear" }],
    measures: [["exam", 0], ["train", 0], ["loss", 1]],
    seconds: 25,
    trials: [{ param: "width", measure: "exam" }, { param: "noise", measure: "exam" }],
    aspect: "aspect-[8/5]",
  },
  planning: {
    params: [
      { id: "people", min: 10, max: 200, step: 10, value: 80, reset: true },
      { id: "mutation", min: 0, max: 5, step: 0.5, value: 1 },
      { id: "mix", min: 0, max: 1, step: 0.1, value: 0.7 },
    ],
    hud: [["generation", 0], ["best", 0, "/ 100"], ["simple", 0, "/ 100"], ["luck", 0, "/ 100"], ["late", 0]],
    charts: [{ id: "score", lines: [["simple", OCHRE], ["median", IVORY], ["best", RED]], max: 100, digits: 0 }],
    tools: [],
    actions: [],
    measures: [["best", 1], ["median", 1]],
    seconds: 20,
    trials: [{ param: "mutation", measure: "best" }, { param: "people", measure: "best" }],
    aspect: "aspect-[4/3] sm:aspect-[2/1]",
  },
  ascenseur: {
    params: [
      { id: "policy", min: 0, max: 2, step: 1, value: 2, choice: 3 },
      { id: "lifts", min: 1, max: 4, step: 1, value: 2, reset: true },
      { id: "crowd", min: 5, max: 60, step: 5, value: 20 },
      { id: "hour", min: 0, max: 2, step: 1, value: 2, choice: 3 },
    ],
    hud: [["wait", 1, "s"], ["p90", 0, "s"], ["waiting", 0], ["moved", 0], ["empty", 0, "%"]],
    charts: [{ id: "wait", lines: [["recent", IVORY], ["p90", RED]], digits: 0 }, { id: "waiting", lines: [["waiting", BLUE]], digits: 0 }],
    tools: [],
    actions: [],
    measures: [["wait", 1], ["p90", 0], ["empty", 0]],
    seconds: 600,
    trials: [{ param: "policy", measure: "wait" }, { param: "lifts", measure: "wait" }],
    aspect: "aspect-[8/5]",
  },
};

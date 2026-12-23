import { typing } from "../alive";
import { hear } from "../moments";
import { shown } from "./overlays";

/**
 * One staged moment at a time, and never on top of somebody's work: what wants the window waits here
 * until nobody types, no dialog is open and nothing else is being played.
 */
let until = 0;
let ending: (() => void) | null = null;
const waiting: { run: () => number; tries: number }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

// The scenes of the others: they last this long.
hear((m) => {
  const ms = m.kind === "level" ? (m.newRank ? 5500 : 2600) : m.kind === "slain" ? 3200 : 0;
  if (ms) until = Math.max(until, Date.now() + ms);
});

const busy = () => typing() || document.hidden || !!shown() || Date.now() < until || !!document.querySelector('[aria-modal="true"]');

function look() {
  timer = null;
  const first = waiting[0];
  if (!first) return;
  if (!busy()) {
    waiting.shift();
    until = Date.now() + first.run() + 600;
  }
  if (waiting.length) timer = setTimeout(look, 700);
}
/** Plays when the window is free. `run` returns how long it lasts, in ms. */
export function whenFree(run: () => number) {
  waiting.push({ run, tries: 0 });
  timer ??= setTimeout(look, 0);
}

/** An effect asked for by hand: what was playing ends, this one begins. Returns what ends it. */
export function takeStage(end: () => void, ms: number): () => void {
  ending?.();
  let over = false;
  const stop = () => {
    if (over) return;
    over = true;
    clearTimeout(t);
    if (ending === stop) ((ending = null), (until = Date.now() + 200));
    end();
  };
  const t = setTimeout(stop, ms);
  until = Date.now() + ms;
  ending = stop;
  return stop;
}
/** Escape: whatever is playing ends. */
export const clearStage = () => (ending ? (ending(), true) : false);

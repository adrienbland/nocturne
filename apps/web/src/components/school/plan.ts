/** What to do each day until an exam, from what counts and what is not known yet. */
export interface PlanUnit {
  id: string;
  /** 0 to 3 in the exam; unknown counts as likely. */
  weight: number | null;
  /** 0 to 1, null when nothing was done. */
  ready: number | null;
}
export type PlanDay = { kind: "unit"; id: string; step: 0 | 1 | 2 } | { kind: "papers" } | { kind: "eve" } | { kind: "rest" };

/** At most four weeks: before that the cards of the day are enough. */
export const PLAN_DAYS = 28;

export function planOf(units: PlanUnit[], daysLeft: number): PlanDay[] {
  const n = Math.min(PLAN_DAYS, Math.max(0, daysLeft));
  if (!n) return [];
  const end: PlanDay[] = [{ kind: "eve" }];
  const papers = n >= 8 ? 2 : n >= 3 ? 1 : 0;
  for (let i = 0; i < papers; i++) end.unshift({ kind: "papers" });
  const room = n - end.length;
  const need = units
    .filter((u) => u.weight !== 0)
    .map((u) => ({ id: u.id, need: (u.weight ?? 2) * (1 - (u.ready ?? 0)), times: (u.ready ?? 0) >= 0.8 ? 1 : (u.weight ?? 2) >= 2 && (u.ready ?? 0) < 0.5 ? 3 : 2, from: (u.ready ?? 0) >= 0.5 ? 1 : 0 }))
    .sort((a, b) => b.need - a.need);
  // Round by round: every unit once before any comes back, so that each is met again after some days.
  const work: PlanDay[] = [];
  for (let round = 0; round < 3; round++) for (const u of need) if (round < u.times) work.push({ kind: "unit", id: u.id, step: Math.min(2, u.from + round) as 0 | 1 | 2 });
  const kept = work.slice(0, room);
  // More days than work: the breaths are spread among them.
  const days: PlanDay[] = [];
  let done = 0;
  for (let i = 0; i < room; i++) {
    const due = Math.ceil(((i + 1) * kept.length) / room);
    if (due > done && done < kept.length) days.push(kept[done++]!);
    else days.push({ kind: "rest" });
  }
  return [...days, ...end];
}

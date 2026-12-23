import type { LangPlanBlock, LearnLevel } from "@nocturne/shared";

/** What a guided session is made of, and how a placement test chooses. Pure: the facts come from lang-practice.ts. */

export interface PlanFacts {
  /** Steps the cards could fill today (a new word takes two). */
  cardSteps: number;
  mistakes: number;
  lesson: { id: string; title: string } | null;
  text: { id: string; title: string } | null;
  dictation: boolean;
  verbs: boolean;
  /** Guided sessions already finished: what is short of room takes turns. */
  turn: number;
}
export const DAY_LENGTHS = [5, 10, 15, 20, 30] as const;
const COST = { grammar: 4, reading: 5, dictation: 3, verbs: 3 } as const;

/** Cards for half of the time, then what was missed, then a grammar point, then the rest in turn. */
export function planDay(minutes: number, f: PlanFacts): LangPlanBlock[] {
  const others: LangPlanBlock[] = [
    ...(f.lesson ? [{ kind: "grammar" as const, minutes: COST.grammar, ref: f.lesson.id, title: f.lesson.title }] : []),
    ...rotate(
      [
        ...(f.text ? [{ kind: "reading" as const, minutes: COST.reading, ref: f.text.id, title: f.text.title }] : []),
        ...(f.dictation ? [{ kind: "dictation" as const, minutes: COST.dictation, ref: "", title: "" }] : []),
        ...(f.verbs ? [{ kind: "verbs" as const, minutes: COST.verbs, ref: "", title: "" }] : []),
      ],
      f.turn,
    ),
  ];
  const mistakes: LangPlanBlock[] = f.mistakes ? [{ kind: "mistakes", minutes: f.mistakes > 6 ? 3 : 2, ref: "", title: "" }] : [];
  const cardsMax = Math.ceil(f.cardSteps / 4);
  const cards = f.cardSteps ? Math.max(2, Math.min(cardsMax, others.length || mistakes.length ? Math.ceil(minutes / 2) : minutes)) : 0;
  const blocks: LangPlanBlock[] = cards ? [{ kind: "cards", minutes: cards, ref: "", title: "" }] : [];
  let left = minutes - cards;
  // In five minutes there is room for one thing more: a different one each time.
  for (const b of [...mistakes, ...(minutes <= 5 ? rotate(others, f.turn) : others)]) {
    if (left < 2) break;
    if (b.minutes > left + 2) continue;
    blocks.push(b);
    left -= b.minutes;
  }
  if (!blocks.length && others.length) blocks.push(others[0]!);
  // Time left goes to the cards, as far as there are any.
  if (left > 0 && cards) blocks[0]!.minutes = Math.max(cards, Math.min(cardsMax, cards + left));
  return blocks;
}
function rotate<T>(l: T[], by: number): T[] {
  const k = l.length ? by % l.length : 0;
  return [...l.slice(k), ...l.slice(0, k)];
}

/** The next lesson or text: at the student's level first, then below, then above; when all is done, the oldest one. */
export function nextUp<T extends { id: string; level: LearnLevel }>(all: T[], level: LearnLevel, done: (id: string) => { ok: boolean; at: string } | null): T | null {
  const at = LEVEL_ORDER.indexOf(level);
  const far = (x: T) => {
    const d = LEVEL_ORDER.indexOf(x.level) - at;
    return d <= 0 ? -d : 10 + d;
  };
  const todo = all.filter((x) => !done(x.id)?.ok);
  if (todo.length) return [...todo].sort((a, b) => far(a) - far(b))[0]!;
  return [...all].sort((a, b) => done(a.id)!.at.localeCompare(done(b.id)!.at))[0] ?? null;
}
const LEVEL_ORDER: LearnLevel[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

/* ── Placement ── */

export const PLACEMENT_MAX = 16;
const PLACEMENT_MIN = 10;
const FOUND: LearnLevel[] = ["A1", "A2", "B1", "B2", "C1"];

/** How likely each level is, after these answers: an easy question missed weighs more than a hard one. */
export function levelOdds(answers: { level: string; right: boolean }[]): number[] {
  const odds = FOUND.map(() => 1);
  for (const a of answers) {
    const q = FOUND.indexOf(a.level as LearnLevel);
    odds.forEach((_, l) => {
      const p = l > q ? 0.96 : l === q ? 0.88 : l === q - 1 ? 0.5 : 0.35;
      odds[l]! *= a.right ? p : 1 - p;
    });
  }
  const sum = odds.reduce((a, b) => a + b, 0);
  return odds.map((x) => x / sum);
}

/** The level to ask next, or the level found. `left`: questions not asked yet, by level. */
export function placementStep(answers: { level: string; right: boolean }[], left: Record<string, number>): { ask: LearnLevel } | { found: LearnLevel } {
  const odds = levelOdds(answers);
  let sum = 0;
  const middle = odds.findIndex((o) => (sum += o) >= 0.5);
  const best = odds.indexOf(Math.max(...odds));
  if (answers.length >= PLACEMENT_MAX || (answers.length >= PLACEMENT_MIN && odds[best]! >= 0.85)) return { found: FOUND[best]! };
  // A question of a level tells it from the one below: ask where the doubt is.
  const want = (odds[middle + 1] ?? 0) > (odds[middle - 1] ?? 0) ? middle + 1 : middle;
  const ask = FOUND.map((l, i) => ({ l, far: Math.abs(i - want) }))
    .sort((a, b) => a.far - b.far)
    .find(({ l }) => (left[l] ?? 0) > 0);
  return ask ? { ask: ask.l } : { found: FOUND[best]! };
}

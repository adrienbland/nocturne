import { pick, shuffle, type Rand } from "./gates";

/** The cards of a duel: what is asked, one right answer, and others that could have been. */
export interface Card {
  id: string;
  unitId: string;
  front: string;
  back: string;
}
export interface Round {
  id: string;
  ask: string;
  answers: string[];
  right: number;
  /** It was due: the answer counts. */
  real: boolean;
}

const SIGNS: Record<string, string> = { chi: "χ", omega: "ω", alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", lambda: "λ", mu: "μ", sigma: "σ", Sigma: "Σ", pi: "π", theta: "θ", phi: "φ", epsilon: "ε", leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", times: "×", cdot: "·", infty: "∞", sum: "Σ", prod: "Π", in: "∈", subset: "⊂", cup: "∪", cap: "∩", to: "→", rightarrow: "→", Rightarrow: "⇒", approx: "≈", sqrt: "√", forall: "∀", exists: "∃", emptyset: "∅", pm: "±", log: "log", min: "min", max: "max" };
const LOW = "₀₁₂₃₄₅₆₇₈₉";
const HIGH = "⁰¹²³⁴⁵⁶⁷⁸⁹";
/** Formulas between dollars, as plain signs: short ones are all a card holds. A lone dollar is left as it is. */
export function plain(text: string): string {
  return text
    .replace(/\$([^$\n]+)\$/g, (_, m: string) =>
      m
        .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "$1/$2")
        .replace(/\\(?:text|mathrm|mathbb|mathcal)\{([^{}]*)\}/g, "$1")
        .replace(/\\([a-zA-Z]+)/g, (all, name: string) => SIGNS[name] ?? (all.length > 2 ? name : ""))
        .replace(/_\{?(\d+)\}?/g, (_, d: string) => [...d].map((c) => LOW[Number(c)]).join(""))
        .replace(/\^\{?(\d+)\}?/g, (_, d: string) => [...d].map((c) => HIGH[Number(c)]).join(""))
        .replace(/_\{?(\w)\}?/g, "$1")
        .replace(/[{}\\]/g, ""),
    )
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function table(r: Rand, due: Card[], all: Card[], count: number, choices: number): Round[] {
  const backs = new Map(all.map((c) => [plain(c.back).toLowerCase(), c]));
  if (backs.size < choices) return [];
  const asked = shuffle(r, due).slice(0, count);
  const ids = new Set(due.map((c) => c.id));
  // Not enough of them due: others come to practise.
  if (asked.length < count) asked.push(...shuffle(r, all.filter((c) => !ids.has(c.id))).slice(0, count - asked.length));
  return asked.map((c) => {
    const back = plain(c.back);
    const others = [...backs.values()].filter((o) => o.id !== c.id && plain(o.back).toLowerCase() !== back.toLowerCase() && o.front.toLowerCase() !== c.front.toLowerCase());
    // From the same course, and about as long: the answer must not be known by its size.
    const near = others.map((o) => [Math.abs(plain(o.back).length - back.length) / (back.length + 12) + (o.unitId === c.unitId ? 0 : 0.8) + r() * 0.35, o] as const).sort((a, b) => a[0] - b[0]);
    const pool = near.slice(0, Math.max(choices + 1, 6)).map(([, o]) => o);
    const wrong: string[] = [];
    while (wrong.length < choices - 1 && pool.length) {
      const o = pick(r, pool);
      pool.splice(pool.indexOf(o), 1);
      const text = plain(o.back);
      if (!wrong.includes(text)) wrong.push(text);
    }
    const right = Math.floor(r() * choices);
    const answers = [...wrong];
    answers.splice(right, 0, back);
    return { id: c.id, ask: plain(c.front), answers, right: answers.indexOf(back), real: ids.has(c.id) };
  });
}

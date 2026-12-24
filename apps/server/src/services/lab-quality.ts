import type { LabFlaw, LabFlawed, LabPair, LabQuality } from "@nocturne/shared";
import type Database from "better-sqlite3";
import type { Agent } from "./agent.js";
import type { Chat } from "./ai.js";
import { checkRows, promptKey } from "./lab-data.js";
import { LabError } from "./lab-loop.js";
import { features, folds, learnLabels, reader } from "./lab-math.js";
import { metricOf } from "./lab-score.js";
import { Sets, type PairRow } from "./lab-sets.js";

/** Care of the examples: what is wrong with them, what can be repaired at once, and new ones written by a bigger model. */

const flat = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/* ── What must not be learned by heart ── */

const luhn = (d: string) => [...d].reverse().reduce((s, c, i) => s + (i % 2 ? ((n) => (n > 9 ? n - 9 : n))(Number(c) * 2) : Number(c)), 0) % 10 === 0;
const PRIVATE: [RegExp, string, ((m: string) => boolean)?][] = [
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, "[adresse mail]"],
  [/(?<![\d.])(?:\+33|0033|0)\s?[1-9](?:[\s.-]?\d\d){4}(?!\d)/g, "[téléphone]"],
  [/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/g, "[compte]"],
  [/\b(?:\d[ -]?){13,19}\b/g, "[carte]", (m) => luhn(m.replace(/\D/g, ""))],
  [/\b(?:sk-|ghp_|gho_|github_pat_|xox[bp]-|AKIA|glpat-)[\w-]{12,}/g, "[clé]"],
  [/\b(mot de passe|password|passwd|secret|token|api[_ -]?key)\b\s*[:=]\s*\S{4,}/gi, "$1 : [secret]"],
];
/** Mail addresses, telephones, accounts, cards and keys put out of sight. */
export const mask = (s: string) => PRIVATE.reduce((t, [re, by, ok]) => t.replace(re, (m, ...a) => (ok && !ok(m) ? m : by.replace("$1", String(a[0])))), s);

/* ── Reading a set over ── */

const known = new WeakMap<Database.Database, Map<string, { at: string; doubt: LabFlawed[] }>>();
/** Rows whose label the others would not have given: learned on four fifths, asked on the last one. */
async function doubts(rows: PairRow[]): Promise<LabFlawed[]> {
  const used = rows.slice(-2500);
  if (used.length < 30 || new Set(used.map((r) => r.answer)).size < 2 || new Set(used.map((r) => r.answer)).size > 60) return [];
  const at = folds(used.map((r) => features(r.prompt).join(" ")), 4);
  const out: (LabFlawed & { p: number })[] = [];
  for (let f = 0; f < 4; f++) {
    const m = reader(await learnLabels(used.filter((_, i) => at[i] !== f), { rounds: 15 }));
    used.forEach((r, i) => {
      if (at[i] !== f) return;
      const [best] = m(r.prompt);
      if (best && best.label !== r.answer && best.p > 0.75) out.push({ id: r.id, flaw: "doubt", prompt: r.prompt.slice(0, 400), answer: r.answer, other: best.label, otherId: null, p: best.p });
    });
  }
  return out.sort((a, b) => b.p - a.p).slice(0, 60).map(({ p, ...x }) => x);
}

export async function quality(db: Database.Database, id: string): Promise<LabQuality> {
  const sets = new Sets(db);
  const d = sets.one(id);
  if (!d) throw new LabError("Introuvable.", 404);
  const rows = sets.rows(id);
  const labels = metricOf(rows) === "exact";
  const flawed: LabFlawed[] = [];
  const add = (r: PairRow, flaw: LabFlaw, other: string | null = null, otherId: number | null = null) => flawed.push({ id: r.id, flaw, prompt: r.prompt.slice(0, 400), answer: r.answer.slice(0, 400), other: other?.slice(0, 400) ?? null, otherId });

  const first = new Map<string, PairRow>();
  const near = new Map<string, PairRow>();
  const bad = checkRows(rows, d.system);
  for (const r of rows) {
    const issues = bad.get(r.id) ?? [];
    if (issues.includes("empty")) {
      add(r, "empty");
      continue;
    }
    if (issues.includes("long")) add(r, "long");
    const k = promptKey(r.prompt);
    const twin = first.get(k);
    if (twin) add(r, flat(twin.answer) === flat(r.answer) ? "twin" : "clash", twin.answer, twin.id);
    else {
      first.set(k, r);
      // Almost the same question on both sides of the exam: the mark would flatter.
      const words = [...new Set(features(r.prompt))].sort();
      const same = words.length > 3 ? near.get(words.join(" ")) : undefined;
      if (same && same.split !== r.split) add(same.split === "test" ? same : r, "leak", (same.split === "test" ? r : same).prompt, (same.split === "test" ? r : same).id);
      else if (!same) near.set(words.join(" "), r);
    }
    const text = `${r.prompt}\n${r.answer}`;
    const hidden = mask(text);
    if (hidden !== text) add(r, "private", [...hidden.matchAll(/\[[^\]]{3,16}\]/g)].map((m) => m[0]).filter((m) => !text.includes(m)).slice(0, 3).join(" "));
  }
  if (labels) {
    let cache = known.get(db);
    if (!cache) known.set(db, (cache = new Map()));
    const old = cache.get(id);
    const doubt = old?.at === d.updated_at ? old.doubt : await doubts(rows);
    cache.set(id, { at: d.updated_at, doubt });
    const sure = new Set((db.prepare("SELECT c.row_id id FROM lab_row_checks c JOIN lab_rows r ON r.id = c.row_id WHERE r.dataset_id = ?").all(id) as { id: number }[]).map((r) => r.id));
    flawed.push(...doubt.filter((x) => !sure.has(x.id)));
  }
  const counts = { twin: 0, clash: 0, leak: 0, long: 0, empty: 0, private: 0, doubt: 0 } as Record<LabFlaw, number>;
  for (const f of flawed) counts[f.flaw]++;
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.answer, (n.get(r.answer) ?? 0) + 1);
  const answers = labels ? [...n].map(([answer, c]) => ({ answer, n: c })).sort((a, b) => b.n - a.n) : null;
  const tooFew = answers?.filter((a) => a.n < 5).map((a) => a.answer) ?? [];
  const lengths = Array.from({ length: 9 }, () => 0);
  for (const r of rows) lengths[Math.min(8, Math.floor((d.system.length + r.prompt.length + r.answer.length) / 3.3 / 64))]!++;
  const share = (x: number) => (rows.length ? x / rows.length : 0);
  // What weighs the most is what teaches something false, then what is simply lost.
  const mark = !rows.length
    ? 0
    : 100 -
      Math.min(30, share(counts.clash) * 300) -
      Math.min(20, share(counts.doubt) * 150) -
      Math.min(15, share(counts.twin) * 60) -
      Math.min(15, share(counts.long + counts.empty) * 80) -
      Math.min(10, share(counts.leak) * 100) -
      Math.min(10, counts.private ? 4 + share(counts.private) * 60 : 0) -
      (rows.length < 40 ? 25 : rows.length < 100 ? 10 : 0) -
      (answers && share(answers[0]!.n) > 0.8 ? 10 : 0) -
      (answers ? Math.min(8, tooFew.length * 2) : 0);
  const order: LabFlaw[] = ["clash", "doubt", "private", "leak", "twin", "long", "empty"];
  return {
    mark: Math.max(0, Math.round(mark)),
    rows: rows.length,
    counts,
    flawed: order.flatMap((k) => flawed.filter((f) => f.flaw === k).slice(0, 30)),
    answers: answers?.slice(0, 40) ?? null,
    lengths,
    checked: (db.prepare("SELECT COUNT(*) n FROM lab_row_checks c JOIN lab_rows r ON r.id = c.row_id WHERE r.dataset_id = ?").get(id) as { n: number }).n,
    tooFew: tooFew.slice(0, 20),
  };
}

/** One button for a kind of flaw, when there is only one good way to repair it. */
export async function repair(db: Database.Database, id: string, flaw: LabFlaw): Promise<number> {
  const sets = new Sets(db);
  if (!sets.one(id)) throw new LabError("Introuvable.", 404);
  if (flaw === "clash" || flaw === "doubt") throw new LabError("Celles-là se règlent une par une.");
  const rows = sets.rows(id);
  let n = 0;
  if (flaw === "private") {
    const up = db.prepare("UPDATE lab_rows SET prompt = ?, answer = ? WHERE id = ?");
    db.transaction(() => {
      for (const r of rows) {
        const [p, a] = [mask(r.prompt), mask(r.answer)];
        if (p !== r.prompt || a !== r.answer) (up.run(p, a, r.id), n++);
      }
      sets.settle(id);
      sets.changed(id, n);
    })();
    return n;
  }
  const seen = new Map<string, string>();
  const del = db.prepare("DELETE FROM lab_rows WHERE id = ?");
  const bad = checkRows(rows, sets.one(id)!.system);
  const leaks = flaw === "leak" ? new Set((await quality(db, id)).flawed.filter((f) => f.flaw === "leak").map((f) => f.id)) : new Set<number>();
  db.transaction(() => {
    for (const r of rows) {
      const k = promptKey(r.prompt);
      const same = seen.get(k) === flat(r.answer);
      if (!seen.has(k)) seen.set(k, flat(r.answer));
      const issues = bad.get(r.id) ?? [];
      if ((flaw === "twin" && same) || (flaw === "long" && issues.includes("long")) || (flaw === "empty" && issues.includes("empty")) || leaks.has(r.id)) n += del.run(r.id).changes;
    }
    sets.settle(id);
  })();
  return n;
}

/* ── Reading over, one after the other ── */

export function toReview(db: Database.Database, id: string, n = 20): { id: number; prompt: string; answer: string }[] {
  // The most recent first: they were written while something else was being done.
  return db.prepare("SELECT r.id, r.prompt, r.answer FROM lab_rows r LEFT JOIN lab_row_checks c ON c.row_id = r.id WHERE r.dataset_id = ? AND c.row_id IS NULL ORDER BY r.id DESC LIMIT ?").all(id, n) as { id: number; prompt: string; answer: string }[];
}
export function review(db: Database.Database, id: string, row: number, o: { answer?: string; drop?: boolean }): boolean {
  const sets = new Sets(db);
  const r = db.prepare("SELECT answer FROM lab_rows WHERE id = ? AND dataset_id = ?").get(row, id) as { answer: string } | undefined;
  if (!r) return false;
  db.transaction(() => {
    if (o.drop) {
      db.prepare("DELETE FROM lab_rows WHERE id = ?").run(row);
      sets.settle(id);
      return;
    }
    const next = o.answer?.trim();
    if (next && next !== r.answer) {
      db.prepare("UPDATE lab_rows SET answer = ? WHERE id = ?").run(next, row);
      sets.settle(id);
      sets.changed(id, 1);
    }
    db.prepare("INSERT INTO lab_row_checks (row_id, at) VALUES (?, ?) ON CONFLICT(row_id) DO UPDATE SET at = excluded.at").run(row, new Date().toISOString());
  })();
  return true;
}

/* ── Written by a bigger model ── */

/** What is said to it: the instruction, a few examples with nothing personal, and what is wanted. */
export function askFor(db: Database.Database, id: string, n: number, wish: string): { role: "system" | "user"; content: string }[] {
  const sets = new Sets(db);
  const d = sets.one(id);
  if (!d) throw new LabError("Introuvable.", 404);
  const rows = sets.rows(id).filter((r) => r.prompt.length + r.answer.length < 900);
  const gap = Math.max(1, Math.floor(rows.length / 6));
  const some = rows.filter((_, i) => i % gap === 0).slice(0, 6);
  if (!some.length && !d.system.trim() && !wish.trim()) throw new LabError("Écris d'abord un ou deux exemples, ou dis ce que tu veux.");
  return [
    { role: "system", content: "Tu écris des exemples pour entraîner un petit modèle. Réponds uniquement par du JSON : {\"exemples\":[{\"question\":\"…\",\"reponse\":\"…\"}]}. Varie les sujets, les longueurs et les tournures. N'invente aucun nom de personne, aucune adresse, aucun secret." },
    {
      role: "user",
      content: [
        d.system.trim() && `Consigne donnée au petit modèle : ${mask(d.system.trim())}`,
        some.length && `Exemples déjà là :\n${some.map((r) => JSON.stringify({ question: mask(r.prompt), reponse: mask(r.answer) })).join("\n")}`,
        wish.trim() && `Ce qui manque : ${mask(wish.trim())}`,
        `Écris ${n} nouveaux exemples, différents de ceux-là, dans la même forme.`,
      ].filter(Boolean).join("\n\n"),
    },
  ];
}
function readPairs(text: string): LabPair[] {
  const from = text.search(/[[{]/);
  if (from < 0) return [];
  const body = text.slice(from, Math.max(text.lastIndexOf("}"), text.lastIndexOf("]")) + 1);
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    // Cut in the middle: each whole object is still good.
    data = [...body.matchAll(/\{[^{}]*\}/g)].flatMap((m) => {
      try {
        return [JSON.parse(m[0]) as unknown];
      } catch {
        return [];
      }
    });
  }
  const list = Array.isArray(data) ? data : Object.values(data as object).find(Array.isArray) ?? [];
  return (list as Record<string, unknown>[]).flatMap((o) => {
    const prompt = String(o?.question ?? o?.prompt ?? "").trim();
    const answer = String(o?.reponse ?? o?.["réponse"] ?? o?.answer ?? "").trim();
    return prompt && answer ? [{ prompt: prompt.slice(0, 4000), answer: answer.slice(0, 4000) }] : [];
  });
}
/** Proposals only: nothing joins the examples before being kept. */
export async function imagine(h: { db: Database.Database; chat: Chat | null; agent: Agent | null }, id: string, o: { n: number; wish: string; model?: string }): Promise<{ pairs: LabPair[]; model: string }> {
  const messages = askFor(h.db, id, o.n, o.wish);
  let text: string;
  let model: string;
  if (o.model) {
    if (!h.agent) throw new LabError("Aucun agent de serveur n'est configuré.", 503);
    const r = await h.agent.post<{ answer: string }>("/lab/chat", { model: o.model, system: messages[0]!.content, prompt: messages[1]!.content, maxTokens: 1000, temperature: 0.8, timeout: 180_000 });
    ((text = r.answer), (model = o.model));
  } else {
    if (!h.chat) throw new LabError("Aucun grand modèle n'est relié au hub.", 503);
    ({ text, model } = await h.chat(messages, { json: true, maxTokens: 4000 }));
  }
  const have = new Set(new Sets(h.db).rows(id).map((r) => promptKey(r.prompt)));
  const pairs = readPairs(text).filter((p) => {
    const k = promptKey(p.prompt);
    return !have.has(k) && !!have.add(k);
  });
  if (!pairs.length) throw new LabError("La réponse du modèle n'était pas utilisable : réessaie, ou change de modèle.", 502);
  return { pairs, model };
}

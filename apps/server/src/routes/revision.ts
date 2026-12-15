import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { AppConfig } from "../config.js";
import { aiClient, parseJson, type Chat } from "../services/ai.js";
import { examParts } from "../services/exam-parts.js";
import { extractPdf } from "../services/inbox.js";
import type { LibraryIndex } from "../services/library.js";
import { getRevision, reviseUnit } from "../services/revision.js";
import { awardXp } from "../services/rpg.service.js";
import { moodleState } from "../services/moodle.js";
import { listExams } from "./exams.js";
import { strikeBossSteps } from "./bosses.js";

const getState = <T>(db: Database.Database, key: string): T | null => {
  const v = moodleState.get(db, key);
  return v ? (JSON.parse(v) as T) : null;
};
const setState = (db: Database.Database, key: string, v: unknown) => moodleState.set(db, key, JSON.stringify(v));

/** A quiz at or above this share of right answers counts the unit as revised (its boss step falls). */
export const MASTERED = 0.8;
const QUIZ_XP = 20;
const CARD_XP = 2;

export interface Card {
  id: string;
  unitId: string;
  front: string;
  back: string;
  repetitions: number;
  intervalDays: number;
  ease: number;
  due: string;
}

/** SM-2: 0–5, under 3 starts the card over. */
export function sm2(c: { ease: number; intervalDays: number; repetitions: number }, grade: number, now = new Date()) {
  let { ease, intervalDays, repetitions } = c;
  if (grade < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    repetitions += 1;
    intervalDays = repetitions === 1 ? 1 : repetitions === 2 ? 6 : Math.round(intervalDays * ease);
  }
  ease = Math.max(1.3, ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
  const due = new Date(now.getTime() + (grade < 3 ? 10 * 60_000 : intervalDays * 86_400_000));
  return { ease, intervalDays, repetitions, due: due.toISOString() };
}

const cardOf = (r: {
  id: string;
  source_note: string;
  front: string;
  back: string;
  repetitions: number;
  interval_days: number;
  ease_factor: number;
  next_review_at: string;
}): Card => ({
  id: r.id,
  unitId: r.source_note,
  front: r.front,
  back: r.back,
  repetitions: r.repetitions,
  intervalDays: r.interval_days,
  ease: r.ease_factor,
  due: r.next_review_at.includes("T") ? r.next_review_at : `${r.next_review_at.replace(" ", "T")}Z`,
});

/** Per unit: material made, last and best quiz score, cards due and learnt. */
export function masteryByUnit(db: Database.Database) {
  const out = new Map<
    string,
    { hasRevision: boolean; lastScore: number | null; bestScore: number | null; cardsDue: number; cardsTotal: number; cardsLearnt: number }
  >();
  const get = (u: string) => {
    let m = out.get(u);
    if (!m) out.set(u, (m = { hasRevision: false, lastScore: null, bestScore: null, cardsDue: 0, cardsTotal: 0, cardsLearnt: 0 }));
    return m;
  };
  for (const r of db.prepare("SELECT unit_id FROM revision").all() as { unit_id: string }[]) get(r.unit_id).hasRevision = true;
  for (const r of db
    .prepare(
      `SELECT unit_id, MAX(CAST(score AS REAL) / total) best,
         (SELECT CAST(score AS REAL) / total FROM quiz_attempts q2 WHERE q2.unit_id = q.unit_id ORDER BY at DESC LIMIT 1) last
       FROM quiz_attempts q WHERE total > 0 GROUP BY unit_id`,
    )
    .all() as { unit_id: string; best: number; last: number }[]) {
    const m = get(r.unit_id);
    m.bestScore = r.best;
    m.lastScore = r.last;
  }
  const now = new Date().toISOString();
  for (const r of db
    .prepare(
      `SELECT source_note u, COUNT(*) n, SUM(CASE WHEN replace(next_review_at, ' ', 'T') <= ? THEN 1 ELSE 0 END) due, SUM(CASE WHEN repetitions >= 2 THEN 1 ELSE 0 END) learnt
       FROM flashcards WHERE source_note IS NOT NULL GROUP BY source_note`,
    )
    .all(now) as { u: string; n: number; due: number; learnt: number }[]) {
    const m = get(r.u);
    m.cardsTotal = r.n;
    m.cardsDue = r.due;
    m.cardsLearnt = r.learnt;
  }
  return out;
}

/* ── What each exam paper covers ─────────────────────────────────────────── */

export interface ScopeRow {
  partId: string;
  unitId: string;
  weight: number;
  why: string | null;
  byUser: boolean;
}
export const listScope = (db: Database.Database, examId: string): ScopeRow[] =>
  (
    db.prepare("SELECT part_id, unit_id, weight, why, by_user FROM exam_scope WHERE exam_id = ?").all(examId) as {
      part_id: string;
      unit_id: string;
      weight: number;
      why: string | null;
      by_user: number;
    }[]
  ).map((r) => ({ partId: r.part_id, unitId: r.unit_id, weight: r.weight, why: r.why, byUser: !!r.by_user }));

/**
 * Asks the model which prosits each paper covers, from the prosits' objectives and the past
 * papers' own questions. Weights 0 (not in it) to 3 (the core of it). Weights set by hand stay.
 */
export async function estimateScope(db: Database.Database, chat: Chat, index: LibraryIndex, coursesRoot: string, examId: string) {
  const exam = listExams(db).find((e) => e.id === examId);
  if (!exam || exam.group === null) return 0;
  const units = [...index.units.values()].filter((u) => u.group === exam.group && u.number !== null).sort((a, b) => a.number! - b.number!);
  if (!units.length) return 0;
  const { parts, otherPapers } = examParts(db, index, examId);
  // Unclaimed papers may belong to any part: each part sees them.
  const papers = parts.length ? parts.map((p) => ({ ...p, papers: [...p.papers, ...otherPapers] })) : [{ id: "", title: exam.title, papers: otherPapers }];
  const paperText = async (path: string) => {
    try {
      return (await extractPdf(new Uint8Array(readFileSync(resolve(coursesRoot, path))))).text.slice(0, 5000);
    } catch {
      return "";
    }
  };
  const unitDesc = async (u: (typeof units)[number]) => {
    const page = u.files.find((f) => /^Parcours - /.test(f.name));
    let obj = "";
    if (page)
      try {
        const html = readFileSync(resolve(coursesRoot, page.path), "utf8")
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ");
        const i = html.search(/objectifs?/i);
        obj = html.slice(Math.max(0, i), Math.max(0, i) + 1200);
      } catch {
        /* moved */
      }
    return `- id "${u.id}" : ${u.label}${u.title ? ` — ${u.title}` : ""}${obj ? `\n  ${obj}` : ""}`;
  };
  const prompt = `Prosits du bloc (avec un extrait de leurs objectifs) :
${(await Promise.all(units.map(unitDesc))).join("\n")}

Épreuves de l'examen et leurs annales :
${(
  await Promise.all(
    papers.map(async (p, i) => {
      // Every past paper with text (a scan gives none), each cut to share ~20k characters.
      const read = (await Promise.all(p.papers.map(async (f) => ({ name: f.name, text: await paperText(f.path) })))).filter((x) => x.text.length > 200);
      const each = Math.floor(20_000 / Math.max(1, read.length));
      const texts = read.map((x) => `--- ${x.name} ---\n${x.text.slice(0, each)}`).join("\n");
      return `=== ÉPREUVE ${i} : ${p.title} ===\n${texts || "(pas d'annale : déduis-le du titre de l'épreuve)"}`;
    }),
  )
).join("\n\n")}

Pour chaque épreuve, donne le poids de chaque prosit dans ce qui tombe : 0 = absent, 1 = un peu, 2 = une partie importante, 3 = le cœur de l'épreuve. Appuie-toi sur les questions des annales comparées aux objectifs des prosits.
Réponds en JSON : {"parts":[{"index":0,"units":[{"id":"…","weight":0,"why":"une phrase courte"}]}]}`;
  const r = await chat(
    [
      { role: "system", content: "Tu aides un étudiant ingénieur à cibler ses révisions. Réponds uniquement à partir des documents fournis, en français." },
      { role: "user", content: prompt },
    ],
    { json: true, maxTokens: 3000 },
  );
  const p = parseJson<{ parts?: { index: number; units?: { id: string; weight: number; why?: string }[] }[] }>(r.text);
  const known = new Set(units.map((u) => u.id));
  const manual = new Set(
    listScope(db, examId)
      .filter((s) => s.byUser)
      .map((s) => `${s.partId}|${s.unitId}`),
  );
  const put = db.prepare("INSERT OR REPLACE INTO exam_scope (exam_id, part_id, unit_id, weight, why, by_user) VALUES (?, ?, ?, ?, ?, 0)");
  let n = 0;
  db.transaction(() => {
    for (const part of p.parts ?? []) {
      const target = papers[part.index];
      if (!target) continue;
      for (const u of part.units ?? []) {
        if (!known.has(u.id) || manual.has(`${target.id}|${u.id}`)) continue;
        put.run(examId, target.id, u.id, Math.max(0, Math.min(3, Math.round(Number(u.weight) || 0))), (u.why ?? "").slice(0, 300) || null);
        n++;
      }
    }
  })();
  return n;
}

/* ── Routes ───────────────────────────────────────────────────────────────── */

export function registerRevisionRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database, index: (fresh?: boolean) => LibraryIndex) {
  const chat = aiClient({
    gatewayUrl: config.aiGatewayUrl,
    gatewayKey: config.aiGatewayKey,
    model: config.aiModel,
    ollamaUrl: config.ollamaUrl,
    ollamaModel: config.ollamaModel,
  });
  const roots = { courses: config.coursesPath ? resolve(config.coursesPath) : "", vault: config.vaultPath ? resolve(config.vaultPath) : "" };
  /** One generation at a time: the model is slow and the subscription has a rate. */
  const queue: string[] = [];
  const failed = new Map<string, string>();
  let busy: string | null = null;
  const pump = async () => {
    if (busy || !chat) return;
    const unitId = queue.shift();
    if (!unitId) return;
    busy = unitId;
    try {
      failed.delete(unitId);
      await reviseUnit(db, chat, index(), unitId, roots, { force: true });
    } catch (e) {
      failed.set(unitId, e instanceof Error ? e.message : String(e));
      app.log.warn({ err: e, unitId }, "revision failed");
    } finally {
      busy = null;
      void pump();
    }
  };
  const enqueue = (unitId: string) => {
    if (busy !== unitId && !queue.includes(unitId)) queue.push(unitId);
    void pump();
  };
  const stateOf = (unitId: string) => (busy === unitId ? "generating" : queue.includes(unitId) ? "queued" : failed.has(unitId) ? "failed" : "idle");

  app.get("/api/revision", async () => {
    const m = masteryByUnit(db);
    return { available: !!chat, units: Object.fromEntries([...m].map(([k, v]) => [k, { ...v, state: stateOf(k) }])), busy, queued: queue.length };
  });

  app.get<{ Params: { unitId: string } }>("/api/revision/:unitId", async (req) => {
    const id = req.params.unitId;
    return { available: !!chat, state: stateOf(id), error: failed.get(id) ?? null, revision: getRevision(db, id), mastery: masteryByUnit(db).get(id) ?? null };
  });

  app.post<{ Params: { unitId: string } }>("/api/revision/:unitId/generate", async (req, reply) => {
    if (!chat) return reply.code(503).send({ error: "No AI model is set up (AI_GATEWAY_URL or OLLAMA_URL)." });
    if (!index().units.has(req.params.unitId)) return reply.code(404).send({ error: "Unit not found." });
    enqueue(req.params.unitId);
    return { state: stateOf(req.params.unitId) };
  });

  /** A finished quiz: kept for the mastery, XP once a day per unit, the boss step at 80 %. */
  app.post<{ Params: { unitId: string }; Body: { score: number; total: number } }>(
    "/api/revision/:unitId/quiz",
    {
      schema: {
        body: {
          type: "object",
          required: ["score", "total"],
          properties: { score: { type: "integer", minimum: 0, maximum: 100 }, total: { type: "integer", minimum: 1, maximum: 100 } },
        },
      },
    },
    async (req, reply) => {
      const { score, total } = req.body;
      if (score > total) return reply.code(400).send({ error: "score > total" });
      const id = req.params.unitId;
      const u = index().units.get(id);
      db.prepare("INSERT INTO quiz_attempts (id, unit_id, at, score, total) VALUES (?, ?, ?, ?, ?)").run(
        randomUUID(),
        id,
        new Date().toISOString(),
        score,
        total,
      );
      const day = new Date().toISOString().slice(0, 10);
      const rpg = awardXp(db, {
        stat: "arcana",
        deltaXp: Math.round(QUIZ_XP * (0.5 + score / total / 2)),
        source: "quiz",
        label: `Quiz ${u?.label ?? ""}`.trim(),
        ref: `quiz:${id}:${day}`,
      });
      const struck = u && score / total >= MASTERED ? strikeBossSteps(db, `Réviser ${u.label}`) : 0;
      return { rpg, struck, mastery: masteryByUnit(db).get(id) ?? null };
    },
  );

  app.get<{ Querystring: { unit?: string; limit?: number } }>("/api/cards/due", async (req) => {
    const now = new Date().toISOString();
    const rows = db
      .prepare(
        `SELECT * FROM flashcards WHERE source_note IS NOT NULL AND replace(next_review_at, ' ', 'T') <= ? ${req.query.unit ? "AND source_note = ?" : ""}
         ORDER BY repetitions = 0, next_review_at LIMIT ?`,
      )
      .all(...[now, ...(req.query.unit ? [req.query.unit] : []), Math.min(Number(req.query.limit) || 30, 200)]) as Parameters<typeof cardOf>[0][];
    const total = (
      db.prepare("SELECT COUNT(*) n FROM flashcards WHERE source_note IS NOT NULL AND replace(next_review_at, ' ', 'T') <= ?").get(now) as { n: number }
    ).n;
    return { cards: rows.map(cardOf), totalDue: total };
  });

  app.post<{ Params: { id: string }; Body: { grade: number } }>(
    "/api/cards/:id/review",
    { schema: { body: { type: "object", required: ["grade"], properties: { grade: { type: "integer", minimum: 0, maximum: 5 } } } } },
    async (req, reply) => {
      const r = db.prepare("SELECT * FROM flashcards WHERE id = ?").get(req.params.id) as Parameters<typeof cardOf>[0] | undefined;
      if (!r) return reply.code(404).send({ error: "Card not found." });
      const c = cardOf(r);
      const next = sm2(c, req.body.grade);
      db.prepare("UPDATE flashcards SET ease_factor = ?, interval_days = ?, repetitions = ?, next_review_at = ? WHERE id = ?").run(
        next.ease,
        next.intervalDays,
        next.repetitions,
        next.due,
        c.id,
      );
      const day = new Date().toISOString().slice(0, 10);
      const rpg =
        req.body.grade >= 3 ? awardXp(db, { stat: "arcana", deltaXp: CARD_XP, source: "card", label: c.front.slice(0, 80), ref: `card:${c.id}:${day}` }) : null;
      return { card: { ...c, ...next }, rpg };
    },
  );

  app.get<{ Params: { id: string } }>("/api/exams/:id/scope", async (req) => ({
    available: !!chat,
    scope: listScope(db, req.params.id),
    estimatedAt: (getState<Record<string, string>>(db, "scope.at") ?? {})[req.params.id] ?? null,
  }));

  app.post<{ Params: { id: string } }>("/api/exams/:id/scope/estimate", async (req, reply) => {
    if (!chat) return reply.code(503).send({ error: "No AI model is set up (AI_GATEWAY_URL or OLLAMA_URL)." });
    try {
      const n = await estimateScope(db, chat, index(), roots.courses, req.params.id);
      setState(db, "scope.at", { ...(getState<Record<string, string>>(db, "scope.at") ?? {}), [req.params.id]: new Date().toISOString() });
      return { estimated: n, scope: listScope(db, req.params.id) };
    } catch (e) {
      return reply.code(502).send({ error: e instanceof Error ? e.message : String(e) });
    }
  });

  /** A weight set by hand: kept over later estimates. */
  app.put<{ Params: { id: string }; Body: { partId: string; unitId: string; weight: number } }>(
    "/api/exams/:id/scope",
    {
      schema: {
        body: {
          type: "object",
          required: ["partId", "unitId", "weight"],
          properties: {
            partId: { type: "string", maxLength: 64 },
            unitId: { type: "string", minLength: 1, maxLength: 64 },
            weight: { type: "integer", minimum: 0, maximum: 3 },
          },
        },
      },
    },
    async (req) => {
      const { partId, unitId, weight } = req.body;
      db.prepare(
        "INSERT INTO exam_scope (exam_id, part_id, unit_id, weight, why, by_user) VALUES (?, ?, ?, ?, NULL, 1) ON CONFLICT(exam_id, part_id, unit_id) DO UPDATE SET weight = excluded.weight, by_user = 1",
      ).run(req.params.id, partId, unitId, weight);
      return { scope: listScope(db, req.params.id) };
    },
  );

  /**
   * Ahead of each exam (within 60 days): the material of its block's prosits is made, then kept up
   * to date when their files change, a few at a time; each exam's scope is estimated once.
   */
  const prepare = async () => {
    if (!chat) return;
    const soon = listExams(db).filter(
      (e) => e.group !== null && new Date(e.startsAt).getTime() > Date.now() && new Date(e.startsAt).getTime() - Date.now() < 60 * 86_400_000,
    );
    const idx = index();
    let made = 0;
    for (const e of soon.sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
      for (const u of [...idx.units.values()].filter((x) => x.group === e.group && x.number !== null)) {
        if (made >= 3) break;
        if (busy === u.id || queue.includes(u.id)) continue;
        try {
          if ((await reviseUnit(db, chat, idx, u.id, roots)) === "made") made++;
        } catch (err) {
          failed.set(u.id, err instanceof Error ? err.message : String(err));
        }
      }
      const at = getState<Record<string, string>>(db, "scope.at") ?? {};
      if (!at[e.id])
        try {
          await estimateScope(db, chat, idx, roots.courses, e.id);
          setState(db, "scope.at", { ...at, [e.id]: new Date().toISOString() });
        } catch {
          /* next time */
        }
    }
  };
  return { prepare };
}

import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { AppConfig } from "../config.js";
import { AiRateLimited, aiClient, parseJson, type Chat } from "../services/ai.js";
import { examParts } from "../services/exam-parts.js";
import { annalesPicture, pickQuestions, readPaper, setAnswerOracle } from "../services/annales.js";
import { tmpdir } from "node:os";
import type { LibraryIndex } from "../services/library.js";
import { completeUnit, missingCompanions, presented, workshopOf } from "../services/companions.js";
import {
  fileText,
  getRevision,
  makeExamCards,
  makeExamFiche,
  makeQuiz,
  reviseUnit,
  unitSources,
  type Paper,
  type QuizOptions,
  type QuizQuestion,
  type Source,
} from "../services/revision.js";
import { awardXp } from "../services/rpg.service.js";
import { moodleState } from "../services/moodle.js";
import { listExams } from "./exams.js";
import { strikeBossSteps } from "./bosses.js";
import { checkGoal, logReview, setGoal, studyStats } from "../services/study.js";
import { registerCardRoutes, remember } from "./cards.js";
import { localDate } from "../lib/time.js";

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
      return (await fileText(resolve(coursesRoot, path))).slice(0, 5000);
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

/** The past papers that bear on a unit (its exam parts where it weighs), or on an exam part. */
export async function papersFor(
  db: Database.Database,
  index: LibraryIndex,
  coursesRoot: string,
  t: { unitId: string } | { examId: string; partId?: string },
  budget = 40_000,
): Promise<Paper[]> {
  const paths = paperPaths(db, index, t);
  const read = (
    await Promise.all(
      [...paths].map(async ([path, name]) => {
        try {
          return { name, text: (await fileText(resolve(coursesRoot, path))).replace(/\n{3,}/g, "\n\n").trim() };
        } catch {
          return { name, text: "" };
        }
      }),
    )
  ).filter((p) => p.text.length > 200);
  const each = Math.floor(budget / Math.max(1, read.length));
  return read.map((p) => ({ name: p.name, text: p.text.slice(0, each) }));
}

/** The past papers' own questions (as asked, with their answers), for a unit or an exam part. */
export async function paperQuestions(
  db: Database.Database,
  index: LibraryIndex,
  coursesRoot: string,
  t: { unitId: string } | { examId: string; partId?: string },
  only?: string[],
): Promise<QuizQuestion[]> {
  return (await paperList(db, index, coursesRoot, t)).filter((p) => !only?.length || only.includes(p.path)).flatMap((p) => p.quiz);
}

/** The past papers of a unit or an exam part, each with its questions that can be asked as they are. */
export async function paperList(db: Database.Database, index: LibraryIndex, coursesRoot: string, t: { unitId: string } | { examId: string; partId?: string }) {
  const out: { path: string; label: string; session: string | null; year: string | null; quiz: QuizQuestion[] }[] = [];
  for (const [path, name] of paperPaths(db, index, t)) {
    const { info, quiz } = await readPaper(resolve(coursesRoot, path), name);
    const tag = [info.label, info.session && (info.session === "initiale" ? "session initiale" : "rattrapage"), info.date?.slice(0, 4)]
      .filter(Boolean)
      .join(", ");
    out.push({ path, label: info.label, session: info.session, year: info.date?.slice(0, 4) ?? null, quiz: quiz.map((q) => ({ ...q, from: tag })) });
  }
  return out;
}

function paperPaths(db: Database.Database, index: LibraryIndex, t: { unitId: string } | { examId: string; partId?: string }) {
  const paths = new Map<string, string>();
  const take = (examId: string, partId?: string, unitId?: string) => {
    const { parts, otherPapers } = examParts(db, index, examId);
    const scope = listScope(db, examId);
    for (const p of parts) {
      if (partId !== undefined && p.id !== partId) continue;
      const w = unitId ? scope.find((s) => s.partId === p.id && s.unitId === unitId)?.weight : undefined;
      if (unitId && w === 0) continue;
      for (const f of p.papers) paths.set(f.path, f.name);
    }
    // Papers no part claims: for the whole exam or a unit, not for one chosen part.
    if (partId === undefined) for (const f of otherPapers) paths.set(f.path, f.name);
  };
  if ("examId" in t) take(t.examId, t.partId || undefined);
  else {
    const u = index.units.get(t.unitId);
    if (u?.group != null) for (const e of listExams(db).filter((x) => x.group === u.group)) take(e.id, undefined, t.unitId);
  }
  return paths;
}

const QUIZ_BODY = {
  type: "object",
  properties: {
    difficulty: { type: "integer", minimum: 1, maximum: 3, default: 2 },
    breadth: { type: "integer", minimum: 0, maximum: 2, default: 0 },
    // Up to 100: "all" the past papers' questions.
    count: { type: "integer", minimum: 5, maximum: 100, default: 12 },
    source: { type: "string", enum: ["prosit", "annales", "mix"], default: "prosit" },
    partId: { type: "string", maxLength: 64 },
    papers: { type: "array", maxItems: 40, items: { type: "string", maxLength: 500 } },
  },
} as const;

/** An exam's quiz is kept per part: "exam:<id>" or "exam:<id>:<part>". */
const quizKey = (examId: string, partId?: string) => `exam:${examId}${partId ? `:${partId}` : ""}`;

/** Cards an exam's deck should end up with. */
const CARDS_PER_EXAM = 25;

/* ── Routes ───────────────────────────────────────────────────────────────── */

export function registerRevisionRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database, index: (fresh?: boolean) => LibraryIndex) {
  const chat = aiClient({
    gatewayUrl: config.aiGatewayUrl,
    gatewayKey: config.aiGatewayKey,
    model: config.aiModel,
    ollamaUrl: config.ollamaUrl,
    ollamaModel: config.ollamaModel,
  });
  setAnswerOracle(chat, config.dataDir === ":memory:" ? tmpdir() : resolve(config.dataDir));
  const roots = { courses: config.coursesPath ? resolve(config.coursesPath) : "", vault: config.vaultPath ? resolve(config.vaultPath) : "" };
  const instructionsOf = (unitId: string) => (getState<Record<string, string>>(db, "revision.instructions") ?? {})[unitId] ?? "";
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
      await reviseUnit(db, chat, index(), unitId, roots, { force: true, instructions: instructionsOf(unitId) });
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
    const u = index().units.get(id);
    let companions: { presented: boolean; missing: string[] } | null = null;
    if (u) {
      const page = u.files.find((f) => /^Parcours - /.test(f.name) && f.root === "courses");
      let ws = false;
      try {
        ws = !!page && !!workshopOf(readFileSync(resolve(roots.courses, page.path), "utf8"));
      } catch {
        /* moved */
      }
      companions = page ? { presented: presented(db, id), missing: missingCompanions(u.files, ws) } : null;
    }
    return {
      available: !!chat,
      state: stateOf(id),
      error: failed.get(id) ?? null,
      revision: getRevision(db, id),
      mastery: masteryByUnit(db).get(id) ?? null,
      instructions: instructionsOf(id),
      customQuiz: getState(db, `quiz.custom:${id}`),
      companions,
      completing: completing.has(id),
    };
  });

  /** The missing aller, retour and workshop of a presented unit; its revision follows. */
  const completing = new Set<string>();
  app.post<{ Params: { unitId: string } }>("/api/revision/:unitId/complete", async (req, reply) => {
    const id = req.params.unitId;
    if (!chat) return reply.code(503).send({ error: "No AI model is set up (AI_GATEWAY_URL or OLLAMA_URL)." });
    if (!index().units.has(id)) return reply.code(404).send({ error: "Unit not found." });
    if (!presented(db, id)) return reply.code(409).send({ error: "Not presented yet." });
    if (completing.has(id)) return { started: false };
    completing.add(id);
    void completeUnit(db, chat, index(), id, roots)
      .then((w) => {
        if (w.length) {
          index(true);
          enqueue(id);
        }
      })
      .catch((e) => app.log.warn({ err: e, unitId: id }, "complete failed"))
      .finally(() => completing.delete(id));
    return { started: true };
  });

  const newQuiz = async (key: string, what: string, sources: Source[], papers: Paper[], o: QuizOptions) => {
    const prev = getState<{ quiz: { question: string }[] }>(db, `quiz.custom:${key}`);
    const quiz = await makeQuiz(chat!, what, sources, papers, o, prev?.quiz.map((q) => q.question) ?? []);
    const v = { options: o, quiz, at: new Date().toISOString() };
    setState(db, `quiz.custom:${key}`, v);
    return v;
  };

  /**
   * A quiz of the past papers' very questions (no AI to word them): all of an exam's, or those a
   * unit's subject is about (the model only says which ones).
   */
  /** Past-paper questions for a quiz, those not asked last time first. */
  const annalesFrom = (key: string, all: QuizQuestion[], n: number) =>
    pickQuestions(all, n, getState<{ quiz: { question: string }[] }>(db, `quiz.custom:${key}`)?.quiz.map((q) => q.question) ?? []);

  const annalesQuiz = async (key: string, all: QuizQuestion[], o: QuizOptions, unitWhat?: string) => {
    let pool = all;
    if (unitWhat && chat && all.length > o.count)
      try {
        const list = all.map((q, i) => `${i}. ${q.question.slice(0, 220)}`).join("\n");
        const res = await chat(
          [
            { role: "system", content: "Tu tries des questions d'examen. Réponds uniquement en JSON." },
            { role: "user", content: `Voici des questions d'annales :\n${list}\n\nLesquelles portent sur ${unitWhat} ? Réponds : {"ids":[numéros]}` },
          ],
          { maxTokens: 800 },
        );
        const ids = parseJson<{ ids?: number[] }>(res.text)?.ids ?? [];
        const chosen = ids.map((i) => all[i]).filter((q): q is QuizQuestion => !!q);
        if (chosen.length) pool = chosen;
      } catch {
        /* every question then */
      }
    const prev = getState<{ quiz: { question: string }[] }>(db, `quiz.custom:${key}`);
    const quiz = pickQuestions(pool, o.count, prev?.quiz.map((q) => q.question) ?? []);
    // The length asked can exceed what the chosen papers hold: the quiz says how many it really has.
    const v = { options: { ...o, count: quiz.length }, quiz, at: new Date().toISOString(), exact: true, pool: pool.length };
    setState(db, `quiz.custom:${key}`, v);
    return v;
  };

  /** A new quiz on a unit, at the level and breadth asked, or only from the past papers. */
  app.post<{ Params: { unitId: string }; Body: QuizOptions }>("/api/revision/:unitId/quiz/new", { schema: { body: QUIZ_BODY } }, async (req, reply) => {
    if (!chat) return reply.code(503).send({ error: "No AI model is set up (AI_GATEWAY_URL or OLLAMA_URL)." });
    const id = req.params.unitId;
    const idx = index();
    const u = idx.units.get(id);
    if (!u) return reply.code(404).send({ error: "Unit not found." });
    if (req.body.source === "annales") {
      const qs = await paperQuestions(db, idx, roots.courses, { unitId: id });
      if (qs.length) return annalesQuiz(id, qs, req.body, `le ${u.label}${u.title ? ` — ${u.title}` : ""}`);
    }
    const papers = req.body.source === "annales" ? await papersFor(db, idx, roots.courses, { unitId: id }) : [];
    if (req.body.source === "annales" && !papers.length) return reply.code(409).send({ error: "No past paper with text for this unit." });
    try {
      const sources = await unitSources(idx, id, roots);
      return await newQuiz(id, `le ${u.label}${u.title ? ` — ${u.title}` : ""}`, sources, papers, req.body);
    } catch (e) {
      return reply.code(502).send({ error: e instanceof Error ? e.message : String(e) });
    }
  });

  app.post<{ Params: { unitId: string }; Body: { instructions?: string } | undefined }>(
    "/api/revision/:unitId/generate",
    { schema: { body: { type: ["object", "null"], properties: { instructions: { type: "string", maxLength: 1500 } } } } },
    async (req, reply) => {
      if (!chat) return reply.code(503).send({ error: "No AI model is set up (AI_GATEWAY_URL or OLLAMA_URL)." });
      if (!index().units.has(req.params.unitId)) return reply.code(404).send({ error: "Unit not found." });
      if (typeof req.body?.instructions === "string") {
        const all = getState<Record<string, string>>(db, "revision.instructions") ?? {};
        if (req.body.instructions.trim()) all[req.params.unitId] = req.body.instructions.trim();
        else delete all[req.params.unitId];
        setState(db, "revision.instructions", all);
      }
      enqueue(req.params.unitId);
      return { state: stateOf(req.params.unitId) };
    },
  );

  /** A finished quiz: kept for the mastery, XP once a day per unit, the boss step at 80 %. */
  app.post<{ Params: { unitId: string }; Body: { score: number; total: number; papers?: boolean } }>(
    "/api/revision/:unitId/quiz",
    {
      schema: {
        body: {
          type: "object",
          required: ["score", "total"],
          properties: {
            score: { type: "integer", minimum: 0, maximum: 100 },
            total: { type: "integer", minimum: 1, maximum: 100 },
            papers: { type: "boolean" },
          },
        },
      },
    },
    async (req, reply) => {
      const { score, total } = req.body;
      if (score > total) return reply.code(400).send({ error: "score > total" });
      const id = req.params.unitId;
      const u = index().units.get(id);
      db.prepare("INSERT INTO quiz_attempts (id, unit_id, at, score, total, local_date) VALUES (?, ?, ?, ?, ?, ?)").run(
        randomUUID(),
        id,
        new Date().toISOString(),
        score,
        total,
        localDate(),
      );
      const goal = checkGoal(db);
      const day = new Date().toISOString().slice(0, 10);
      const rpg = awardXp(db, {
        stat: "arcana",
        deltaXp: Math.round(QUIZ_XP * (0.5 + score / total / 2)),
        source: "quiz",
        label: `Quiz ${u?.label ?? ""}`.trim(),
        ref: `quiz:${id}:${day}`,
      });
      // Only the bosses of this unit's exams (every exam has a "Réviser Prosit 5").
      const examId = id.startsWith("exam:") ? id.slice(5) : null;
      const exams = listExams(db).filter((e) => (examId ? e.id === examId : u && e.group === u.group));
      const titles = exams.map((e) => e.title);
      let struck = u && score / total >= MASTERED ? strikeBossSteps(db, `Réviser ${u.label}`, titles) : 0;
      if (examId && score / total >= 0.5 && req.body.papers) struck += strikeBossSteps(db, "Faire une annale", titles);
      return { rpg, struck, goal, mastery: masteryByUnit(db).get(id) ?? null };
    },
  );

  registerCardRoutes(app, db);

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
    // Under each answer, when the card would come back.
    const back = (c: Card) => [1, 3, 4, 5].map((g) => (g < 3 ? 0 : sm2(c, g).intervalDays));
    return { cards: rows.map(cardOf).map((c) => ({ ...c, returns: back(c) })), totalDue: total };
  });

  app.post<{ Params: { id: string }; Body: { grade: number } }>(
    "/api/cards/:id/review",
    { schema: { body: { type: "object", required: ["grade"], properties: { grade: { type: "integer", minimum: 0, maximum: 5 } } } } },
    async (req, reply) => {
      const r = db.prepare("SELECT * FROM flashcards WHERE id = ?").get(req.params.id) as Parameters<typeof cardOf>[0] | undefined;
      if (!r) return reply.code(404).send({ error: "Card not found." });
      const c = cardOf(r);
      const next = sm2(c, req.body.grade);
      remember(r);
      db.prepare("UPDATE flashcards SET ease_factor = ?, interval_days = ?, repetitions = ?, next_review_at = ? WHERE id = ?").run(
        next.ease,
        next.intervalDays,
        next.repetitions,
        next.due,
        c.id,
      );
      const goal = logReview(db, c.id, r.source_note ?? null, req.body.grade);
      const day = new Date().toISOString().slice(0, 10);
      const rpg =
        req.body.grade >= 3 ? awardXp(db, { stat: "arcana", deltaXp: CARD_XP, source: "card", label: c.front.slice(0, 80), ref: `card:${c.id}:${day}` }) : null;
      return { card: { ...c, ...next }, rpg, goal };
    },
  );

  /**
   * The study log: today against the goal, the streak, the last months day by day, and for each
   * coming exam what is left (cards to learn, weak prosits) spread over the days before it.
   */
  app.get("/api/study", async () => {
    const stats = studyStats(db);
    const m = masteryByUnit(db);
    const now = Date.now();
    const units = [...index().units.values()].filter((u) => u.number !== null && u.group !== null);
    const plans = listExams(db)
      .filter((e) => e.group !== null && Date.parse(e.startsAt) > now)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .slice(0, 4)
      .map((e) => {
        const own = units.filter((u) => u.group === e.group);
        const ms = [...own.map((u) => m.get(u.id)), m.get(`exam:${e.id}`)].filter((x): x is NonNullable<typeof x> => !!x);
        const cards = ms.reduce((n, x) => n + x.cardsTotal, 0);
        const learnt = ms.reduce((n, x) => n + x.cardsLearnt, 0);
        const weak = own
          .filter((u) => (m.get(u.id)?.bestScore ?? 0) < 0.8)
          .map((u) => ({ id: u.id, label: u.label, title: u.title, best: m.get(u.id)?.bestScore ?? null }));
        const days = Math.max(1, Math.ceil((Date.parse(e.startsAt) - now) / 86_400_000));
        return {
          examId: e.id,
          title: e.title,
          startsAt: e.startsAt,
          days,
          cards,
          learnt,
          cardsPerDay: Math.ceil((cards - learnt) / days),
          weak,
          quizzesPerDay: Math.ceil(weak.length / days),
        };
      });
    return { ...stats, plans };
  });

  app.put<{ Body: { cards: number; quizzes: number } }>(
    "/api/study/goal",
    {
      schema: {
        body: {
          type: "object",
          required: ["cards", "quizzes"],
          additionalProperties: false,
          properties: { cards: { type: "integer", minimum: 0, maximum: 500 }, quizzes: { type: "integer", minimum: 0, maximum: 20 } },
        },
      },
    },
    async (req) => {
      setGoal(db, req.body);
      return studyStats(db);
    },
  );

  /** The sheets of the prosits an exam (or one part) covers, heaviest first. */
  const examSheets = (examId: string, partId?: string): Source[] => {
    const w = new Map<string, number>();
    for (const s of listScope(db, examId)) if (partId === undefined || s.partId === partId) w.set(s.unitId, Math.max(w.get(s.unitId) ?? 0, s.weight));
    const exam = listExams(db).find((e) => e.id === examId);
    const units = [...index().units.values()].filter((u) => u.group === exam?.group && u.number !== null && (w.get(u.id) ?? 1) > 0);
    units.sort((a, b) => (w.get(b.id) ?? 1) - (w.get(a.id) ?? 1));
    const per = Math.floor(40_000 / Math.max(1, units.length));
    return units.flatMap((u) => {
      const r = getRevision(db, u.id);
      return r ? [{ label: `Fiche ${u.label}${u.title ? ` — ${u.title}` : ""}`, text: r.fiche.slice(0, per) }] : [];
    });
  };

  const makingFiche = new Set<string>();
  const ficheKey = (examId: string, partId?: string) => `exam.fiche:${examId}${partId ? `:${partId}` : ""}`;

  /** A cell cut out of a past paper (code, a command's output), shown in a matching question. */
  app.get<{ Params: { name: string } }>("/api/annales/picture/:name", async (req, reply) => {
    const file = annalesPicture(req.params.name);
    if (!file) return reply.code(404).send({ error: "Not found." });
    return reply.type("image/png").header("cache-control", "private, max-age=604800, immutable").send(createReadStream(file));
  });

  app.get<{ Params: { id: string }; Querystring: { part?: string } }>("/api/exams/:id/revision", async (req) => {
    const key = `exam:${req.params.id}`;
    const part = req.query.part || undefined;
    const papers = await paperList(db, index(), roots.courses, { examId: req.params.id, partId: part });
    return {
      available: !!chat,
      customQuiz: getState(db, `quiz.custom:${quizKey(req.params.id, part)}`),
      mastery: masteryByUnit(db).get(key) ?? null,
      makingCards: makingCards.has(req.params.id),
      fiche: getState(db, ficheKey(req.params.id, part)),
      makingFiche: makingFiche.has(ficheKey(req.params.id, part)),
      /** The past papers' questions that can be asked as they are, for this exam or part. */
      annales: papers.reduce((n, p) => n + p.quiz.length, 0),
      /** Each past paper, to pick the ones a quiz is made of. */
      papers: papers.filter((p) => p.quiz.length).map(({ quiz, ...p }) => ({ ...p, questions: quiz.length })),
    };
  });

  /**
   * The general sheet of an exam, or of one of its parts: a course on its notions, from the
   * prosits' sheets, then what the past papers ask. Written in the background: leaving is fine.
   */
  app.post<{ Params: { id: string }; Body: { partId?: string } | undefined }>(
    "/api/exams/:id/fiche",
    { schema: { body: { type: ["object", "null"], properties: { partId: { type: "string", maxLength: 64 } } } } },
    async (req, reply) => {
      if (!chat) return reply.code(503).send({ error: "No AI model is set up (AI_GATEWAY_URL or OLLAMA_URL)." });
      const exam = listExams(db).find((e) => e.id === req.params.id);
      if (!exam) return reply.code(404).send({ error: "Exam not found." });
      const partId = req.body?.partId || undefined;
      const k = ficheKey(exam.id, partId);
      if (makingFiche.has(k)) return { started: true };
      const sheets = examSheets(exam.id, partId);
      if (!sheets.length) return reply.code(409).send({ error: "No prosit sheet yet for this exam." });
      const part = partId ? examParts(db, index(), exam.id).parts.find((p) => p.id === partId)?.title : null;
      makingFiche.add(k);
      void (async () => {
        const papers = await papersFor(db, index(), roots.courses, { examId: exam.id, partId }, 25_000);
        const f = await makeExamFiche(chat, `l'examen « ${exam.title}${part ? ` — ${part}` : ""} »`, sheets, papers);
        setState(db, k, { text: f.text, model: f.model, at: new Date().toISOString(), part });
        strikeBossSteps(db, "Fiche de synthèse", [exam.title]);
      })()
        .catch((e) => app.log.warn({ err: e, examId: exam.id }, "exam fiche failed"))
        .finally(() => makingFiche.delete(k));
      return { started: true };
    },
  );

  app.post<{ Params: { id: string }; Body: QuizOptions & { partId?: string } }>(
    "/api/exams/:id/quiz/new",
    { schema: { body: QUIZ_BODY } },
    async (req, reply) => {
      if (!chat) return reply.code(503).send({ error: "No AI model is set up (AI_GATEWAY_URL or OLLAMA_URL)." });
      const exam = listExams(db).find((e) => e.id === req.params.id);
      if (!exam) return reply.code(404).send({ error: "Exam not found." });
      const partId = req.body.partId || undefined;
      const key = quizKey(exam.id, partId);
      if (req.body.source === "annales" || req.body.source === "mix") {
        const qs = await paperQuestions(db, index(), roots.courses, { examId: exam.id, partId }, req.body.papers);
        if (req.body.source === "annales" && qs.length) return annalesQuiz(key, qs, req.body);
        if (req.body.source === "mix" && qs.length) {
          const part = partId ? examParts(db, index(), exam.id).parts.find((p) => p.id === partId)?.title : null;
          const n = Math.min(30, req.body.count);
          const real = annalesFrom(key, qs, Math.ceil(n / 2));
          try {
            const course = await makeQuiz(
              chat,
              `l'examen « ${exam.title}${part ? ` — ${part}` : ""} »`,
              examSheets(exam.id, partId),
              [],
              { ...req.body, source: "prosit", count: Math.max(5, n - real.length) },
              real.map((q) => q.question),
            );
            const quiz = [...real, ...course]
              .map((q) => [Math.random(), q] as const)
              .sort((a, b) => a[0] - b[0])
              .map(([, q]) => q);
            const v = { options: req.body, quiz, at: new Date().toISOString() };
            setState(db, `quiz.custom:${key}`, v);
            return v;
          } catch (e) {
            return reply.code(502).send({ error: e instanceof Error ? e.message : String(e) });
          }
        }
      }
      const papers = req.body.source === "annales" ? await papersFor(db, index(), roots.courses, { examId: exam.id, partId }) : [];
      if (req.body.source === "annales" && !papers.length) return reply.code(409).send({ error: "No past paper with text for this exam." });
      const part = partId ? examParts(db, index(), exam.id).parts.find((p) => p.id === partId)?.title : null;
      try {
        return await newQuiz(key, `l'examen « ${exam.title}${part ? ` — ${part}` : ""} »`, examSheets(exam.id, partId), papers, req.body);
      } catch (e) {
        return reply.code(502).send({ error: e instanceof Error ? e.message : String(e) });
      }
    },
  );

  /** An exam's own deck: what its past papers ask most, answered from the prosits' sheets. */
  const makingCards = new Set<string>();
  const examCards = async (examId: string) => {
    const exam = listExams(db).find((e) => e.id === examId);
    if (!exam || !chat) return 0;
    const key = `exam:${examId}`;
    const have = (db.prepare("SELECT front FROM flashcards WHERE source_note = ?").all(key) as { front: string }[]).map((c) => c.front);
    const sheets = examSheets(examId);
    const papers = await papersFor(db, index(), roots.courses, { examId }, 30_000);
    if (!sheets.length && !papers.length) return 0;
    const cards = await makeExamCards(chat, `l'examen « ${exam.title} »`, sheets, papers, have, CARDS_PER_EXAM - have.length);
    const put = db.prepare("INSERT INTO flashcards (id, source_note, front, back) VALUES (?, ?, ?, ?)");
    const seen = new Set(have);
    let n = 0;
    for (const c of cards) if (!seen.has(c.front)) (put.run(randomUUID(), key, c.front, c.back), seen.add(c.front), n++);
    return n;
  };
  app.post<{ Params: { id: string } }>("/api/exams/:id/cards", async (req, reply) => {
    if (!chat) return reply.code(503).send({ error: "No AI model is set up (AI_GATEWAY_URL or OLLAMA_URL)." });
    if (makingCards.has(req.params.id)) return { started: false };
    makingCards.add(req.params.id);
    try {
      return { added: await examCards(req.params.id) };
    } catch (e) {
      return reply.code(502).send({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      makingCards.delete(req.params.id);
    }
  });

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
  /** The next run as soon as the model is back, not in 3 hours (the scheduler runs 3 h after "revision.lastrun"). */
  const resumeAfter = (ms: number) => moodleState.set(db, "revision.lastrun", new Date(Date.now() - 3 * 3_600_000 + ms + 60_000).toISOString());
  const prepare = async () => {
    if (!chat) return;
    const soon = listExams(db).filter(
      (e) => e.group !== null && new Date(e.startsAt).getTime() > Date.now() && new Date(e.startsAt).getTime() - Date.now() < 60 * 86_400_000,
    );
    let idx = index();
    // Presented prosits missing their aller, retour or workshop: a few each time.
    let completed = 0;
    for (const u of [...idx.units.values()].filter((x) => x.number !== null).sort((a, b) => (b.group ?? 0) - (a.group ?? 0))) {
      if (completed >= 3) break;
      if (completing.has(u.id) || !presented(db, u.id)) continue;
      completing.add(u.id);
      try {
        if ((await completeUnit(db, chat, idx, u.id, roots)).length) completed++;
      } catch (err) {
        app.log.warn({ err, unitId: u.id }, "complete failed");
        if (err instanceof AiRateLimited) return void resumeAfter(err.retryAfterMs);
      } finally {
        completing.delete(u.id);
      }
    }
    if (completed) idx = index(true);
    let made = 0;
    for (const e of soon.sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
      for (const u of [...idx.units.values()].filter((x) => x.group === e.group && x.number !== null)) {
        // A week before the exam, everything at once (the calls are paced anyway).
        if (made >= (new Date(e.startsAt).getTime() - Date.now() < 7 * 86_400_000 ? 12 : 3)) break;
        if (busy === u.id || queue.includes(u.id)) continue;
        try {
          if ((await reviseUnit(db, chat, idx, u.id, roots)) === "made") made++;
        } catch (err) {
          failed.set(u.id, err instanceof Error ? err.message : String(err));
          // The model is resting: the next run goes on.
          if (err instanceof AiRateLimited) return void resumeAfter(err.retryAfterMs);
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
      const deck = (db.prepare("SELECT COUNT(*) n FROM flashcards WHERE source_note = ?").get(`exam:${e.id}`) as { n: number }).n;
      if (
        deck < CARDS_PER_EXAM &&
        !makingCards.has(e.id) &&
        e.group !== null &&
        [...idx.units.values()].some((u) => u.group === e.group && getRevision(db, u.id))
      )
        try {
          makingCards.add(e.id);
          await examCards(e.id);
        } catch {
          /* next time */
        } finally {
          makingCards.delete(e.id);
        }
    }
  };
  return { prepare };
}

import type { FastifyReply } from "fastify";
import type { ImportPreview, LearnExercise, LearnGrade, LearnLevel, LearnSummary, NewWord, TalkMessage, TypingRunInput, WordSource } from "@nocturne/shared";
import { Waiting } from "../services/lang-wait.js";
import { extractWords, talk } from "../services/learn-ai.js";
import { parseList } from "../services/learn-import.js";
import { Languages, LearnError, LEVELS, typingPhrases } from "../services/learn-languages.js";
import { badRun, saveRun, setFingers, setTypingGoals, TYPING_MODES, typingOverview, typingProgress, typingSummary } from "../services/learn-typing.js";
import type { Hub } from "./module.js";
import { idParams } from "./schemas.js";

const NO_CHAT = "Aucun modèle de langage n'est configuré : cette fonction attend qu'il y en ait un. Le reste marche sans.";
const CHAT_FAILED = "Le modèle de langage n'a pas répondu correctement. Réessaie dans un moment.";

const text = (max: number, min = 0) => ({ type: "string", minLength: min, maxLength: max, ...(min ? { pattern: "\\S" } : {}) }) as const;
const int = (minimum: number, maximum: number) => ({ type: "integer", minimum, maximum }) as const;
const num = (minimum: number, maximum: number) => ({ type: "number", minimum, maximum }) as const;
const level = { type: "string", enum: LEVELS } as const;
const object = <P extends object>(properties: P, required: (keyof P & string)[] = []) => ({ type: "object", additionalProperties: false, required, properties }) as const;
const stats = (max: number, keyMax: number) => ({
  type: "array",
  maxItems: max,
  items: object({ key: { type: "string", minLength: 1, maxLength: keyMax }, hits: int(0, 5000), misses: int(0, 5000), ms: num(0, 20_000_000), timed: int(0, 5000) }, ["key", "hits", "misses", "ms", "timed"]),
});
const wordFields = { term: text(120, 1), translation: text(200, 1), example: text(500), exampleTranslation: text(500) };

export function registerLearnRoutes(hub: Hub) {
  const { app, db, bus } = hub;
  const langs = new Languages(db);
  const waiting = new Waiting();

  /** Known errors become their status and sentence. */
  const guard = async <T>(reply: FastifyReply, run: () => T | Promise<T>) => {
    try {
      return await run();
    } catch (e) {
      if (e instanceof LearnError) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  };

  app.get("/api/learn/summary", async (): Promise<LearnSummary> => ({
    languages: langs.list().map((l) => ({ id: l.id, name: l.name, due: l.due + l.fresh, doneToday: l.doneToday })),
    typing: typingSummary(db),
  }));

  /* ── Typing ── */

  app.get("/api/learn/typing", async () => typingOverview(db));
  app.get("/api/learn/typing/progress", async () => typingProgress(db));
  app.put<{ Body: { minutes?: number; wpm?: number } }>("/api/learn/typing/goals", { schema: { body: object({ minutes: int(0, 120), wpm: int(0, 200) }) } }, async (req) => setTypingGoals(db, req.body));
  app.get("/api/learn/typing/phrases", async () => typingPhrases(db));

  app.post<{ Body: TypingRunInput }>(
    "/api/learn/typing/runs",
    {
      schema: {
        body: object(
          {
            mode: { type: "string", enum: [...TYPING_MODES] },
            lesson: { type: "string", pattern: "^[a-z0-9-]{1,40}$" },
            lang: { type: "string", pattern: "^[a-z]{2,10}$" },
            goal: { type: "string", pattern: "^[a-z0-9-]{1,40}$" },
            typed: int(10, 20_000),
            correct: int(0, 20_000),
            chars: int(0, 20_000),
            durationMs: int(1000, 3_600_000),
            curve: { type: "array", maxItems: 3600, items: num(0, 1000) },
            keys: stats(200, 2),
            pairs: stats(1500, 4),
          },
          ["mode", "goal", "typed", "correct", "chars", "durationMs", "curve", "keys", "pairs"],
        ),
      },
    },
    async (req, reply) => {
      const bad = badRun(req.body);
      if (bad) return reply.code(400).send({ error: bad });
      const r = saveRun(db, req.body);
      if (r.record && r.run.mode !== "course")
        bus.publish({
          type: "learn.typing_record",
          title: ["perfect", "survival", "climb"].includes(r.run.mode)
            ? `Record de frappe : ${req.body.chars} caractères ${r.run.mode === "perfect" ? "sans une faute" : r.run.mode === "climb" ? "en montée" : "en survie"}.`
            : `Record de frappe : ${Math.round(r.run.wpm)} mots par minute, ${Math.round(r.run.accuracy)} % de précision.`,
          level: "success",
          data: { wpm: r.run.wpm, previous: r.previousBest, mode: r.run.mode, goal: r.run.goal },
        });
      return reply.code(201).send(r);
    },
  );

  app.patch<{ Params: { id: string }; Body: { fingers: 0 | 1 | 2 } }>(
    "/api/learn/typing/runs/:id",
    { schema: { params: idParams, body: object({ fingers: int(0, 2) }, ["fingers"]) } },
    async (req, reply) => setFingers(db, req.params.id, req.body.fingers) ?? reply.code(404).send({ error: "Essai introuvable." }),
  );

  /* ── Languages ── */

  app.get("/api/learn/languages", async () => ({ languages: langs.list(), chat: !!hub.chat }));

  app.post<{ Body: { code: string; name: string; level: LearnLevel; why?: string; minutes: number; newPerDay: number; starter?: boolean } }>(
    "/api/learn/languages",
    {
      schema: {
        body: object(
          { code: { type: "string", pattern: "^[a-z]{2,3}$" }, name: text(40, 1), level, why: text(300), minutes: int(5, 30), newPerDay: int(0, 40), starter: { type: "boolean" } },
          ["code", "name", "level", "minutes", "newPerDay"],
        ),
      },
    },
    (req, reply) => guard(reply, () => (reply.code(201), langs.create({ ...req.body, name: req.body.name.trim() }))),
  );

  app.patch<{ Params: { id: string }; Body: Partial<{ level: LearnLevel; why: string; minutes: number; newPerDay: number }> }>(
    "/api/learn/languages/:id",
    { schema: { params: idParams, body: { ...object({ level, why: text(300), minutes: int(5, 30), newPerDay: int(0, 40) }), minProperties: 1 } } },
    (req, reply) => guard(reply, () => langs.update(req.params.id, req.body)),
  );

  app.delete<{ Params: { id: string } }>("/api/learn/languages/:id", { schema: { params: idParams } }, (req, reply) =>
    guard(reply, () => (langs.remove(req.params.id), { ok: true })),
  );

  app.get<{ Params: { id: string } }>("/api/learn/languages/:id/progress", { schema: { params: idParams } }, (req, reply) => guard(reply, () => langs.progress(req.params.id)));

  app.get<{ Params: { id: string }; Querystring: { q?: string; filter?: "all" | "fresh" | "learning" | "leech"; offset?: number } }>(
    "/api/learn/languages/:id/words",
    { schema: { params: idParams, querystring: object({ q: text(100), filter: { type: "string", enum: ["all", "fresh", "learning", "leech"] }, offset: int(0, 100_000) }) } },
    (req, reply) => guard(reply, () => langs.words(req.params.id, req.query)),
  );

  app.post<{ Params: { id: string }; Body: { words: NewWord[]; source?: WordSource } }>(
    "/api/learn/languages/:id/words",
    {
      bodyLimit: 4 * 1024 * 1024,
      schema: {
        params: idParams,
        body: object(
          {
            words: { type: "array", minItems: 1, maxItems: 2000, items: object(wordFields, ["term", "translation"]) },
            source: { type: "string", enum: ["manual", "import", "text", "mistake"] },
          },
          ["words"],
        ),
      },
    },
    (req, reply) => guard(reply, () => (reply.code(201), langs.add(req.params.id, req.body.words, req.body.source ?? "manual"))),
  );

  app.patch<{ Params: { id: string }; Body: Partial<NewWord> & { resume?: boolean } }>(
    "/api/learn/words/:id",
    { schema: { params: idParams, body: { ...object({ ...wordFields, resume: { type: "boolean" } }), minProperties: 1 } } },
    (req, reply) => guard(reply, () => langs.updateWord(req.params.id, req.body)),
  );
  app.delete<{ Params: { id: string } }>("/api/learn/words/:id", { schema: { params: idParams } }, (req, reply) =>
    guard(reply, () => (langs.removeWord(req.params.id), { ok: true })),
  );

  app.post<{ Params: { id: string }; Body: { text: string } }>(
    "/api/learn/languages/:id/import",
    { bodyLimit: 4 * 1024 * 1024, schema: { params: idParams, body: object({ text: text(2_000_000, 1) }, ["text"]) } },
    (req, reply) =>
      guard(reply, (): ImportPreview => {
        langs.get(req.params.id);
        const { words, skipped } = parseList(req.body.text);
        const valid = words.filter((w) => w.term.length <= 120 && w.translation.length <= 200);
        return { words: valid, skipped: skipped + words.length - valid.length, duplicates: langs.duplicates(req.params.id, valid) };
      }),
  );

  /* ── Session ── */

  app.post<{ Params: { id: string }; Body: { listening?: boolean; extra?: number } }>(
    "/api/learn/languages/:id/session",
    { schema: { params: idParams, body: object({ listening: { type: "boolean" }, extra: int(0, 20) }) } },
    (req, reply) => guard(reply, () => langs.start(req.params.id, req.body)),
  );
  app.get<{ Params: { id: string } }>("/api/learn/sessions/:id", { schema: { params: idParams } }, (req, reply) => guard(reply, () => langs.getSession(req.params.id)));
  app.post<{ Params: { id: string }; Body: { position: number; answer: string } }>(
    "/api/learn/sessions/:id/check",
    { schema: { params: idParams, body: object({ position: int(0, 10_000), answer: text(600) }, ["position", "answer"]) } },
    (req, reply) => guard(reply, () => langs.check(req.params.id, req.body.position, req.body.answer)),
  );
  app.post<{ Params: { id: string }; Body: { position: number; grade: LearnGrade; as?: LearnExercise } }>(
    "/api/learn/sessions/:id/answer",
    { schema: { params: idParams, body: object({ position: int(0, 10_000), grade: int(1, 4), as: { type: "string", enum: ["flashcard"] } }, ["position", "grade"]) } },
    (req, reply) =>
      guard(reply, () => {
        const { language, ...r } = langs.answer(req.params.id, req.body);
        if (r.session.finished)
          bus.publish({
            type: "learn.session_done",
            title: `Séance de langue terminée : ${language}, ${r.session.right} bonnes réponses sur ${r.session.answered}.`,
            level: "success",
            data: { languageId: r.session.languageId, answered: r.session.answered, right: r.session.right },
          });
        return r;
      }),
  );

  /* ── With the chat model ── */

  const withChat = async <T>(reply: FastifyReply, run: (chat: NonNullable<Hub["chat"]>) => Promise<T>) => {
    if (!hub.chat) return reply.code(503).send({ error: NO_CHAT });
    try {
      return await run(hub.chat);
    } catch (e) {
      if (e instanceof LearnError) return reply.code(e.status).send({ error: e.message });
      app.log.warn({ err: e }, "learn: chat failed");
      return reply.code(502).send({ error: CHAT_FAILED });
    }
  };

  app.post<{ Params: { id: string }; Body: { text: string } }>(
    "/api/learn/languages/:id/extract",
    { schema: { params: idParams, body: object({ text: text(8000, 20) }, ["text"]) } },
    (req, reply) =>
      withChat(reply, async (chat) => {
        const l = langs.get(req.params.id);
        const have = langs.words(l.id, { filter: "learning", limit: 150 }).words.map((w) => w.term);
        return { words: await extractWords(chat, l.name, l.level, req.body.text, have) };
      }),
  );

  app.post<{ Params: { id: string }; Body: { situation: string; messages: TalkMessage[] } }>(
    "/api/learn/languages/:id/talk",
    {
      schema: {
        params: idParams,
        body: object(
          {
            situation: text(300, 1),
            messages: { type: "array", maxItems: 40, items: object({ role: { type: "string", enum: ["user", "assistant"] }, content: text(1500, 1) }, ["role", "content"]) },
          },
          ["situation", "messages"],
        ),
      },
    },
    (req, reply) =>
      withChat(reply, (chat) => {
        const l = langs.get(req.params.id);
        const { situation, messages } = req.body;
        return waiting.ask(JSON.stringify([l.id, l.level, situation, messages]), () => talk(chat, l.name, l.level, situation, messages));
      }),
  );
}

import type { FastifyReply } from "fastify";
import type { LangRunKind } from "@nocturne/shared";
import { DAY_LENGTHS } from "../services/lang-plan.js";
import { Practice, type RunOptions } from "../services/lang-practice.js";
import { translate, Waiting } from "../services/lang-wait.js";
import { Languages, LearnError } from "../services/learn-languages.js";
import type { Hub } from "./module.js";
import { idParams } from "./schemas.js";

const KINDS: RunOptions["kind"][] = ["placement", "grammar", "reading", "verbs", "dictation", "dialogue", "mistakes"];
const DONE: Record<LangRunKind, string> = {
  placement: "Test de niveau terminé",
  grammar: "Exercices de grammaire terminés",
  reading: "Texte lu et compris",
  verbs: "Conjugaison travaillée",
  dictation: "Dictée terminée",
  dialogue: "Dialogue joué",
  mistakes: "Erreurs reprises",
  talk: "Conversation terminée",
};
const ref = { type: "string", pattern: "^[A-Za-z0-9-]{1,60}$" } as const;
const int = (minimum: number, maximum: number) => ({ type: "integer", minimum, maximum }) as const;
const text = (max: number, min = 0) => ({ type: "string", minLength: min, maxLength: max, ...(min ? { pattern: "\\S" } : {}) }) as const;
const object = <P extends object>(properties: P, required: (keyof P & string)[] = []) => ({ type: "object", additionalProperties: false, required, properties }) as const;
const withItem = object({ id: idParams.properties.id, item: ref }, ["id", "item"]);
type One = { Params: { id: string } };
type Two = { Params: { id: string; item: string } };

/** Languages beyond the cards: exercises, guided session, texts, lessons, mistakes, goals. */
export function registerLangRoutes(hub: Hub) {
  const { app, db, bus } = hub;
  const langs = new Languages(db);
  const lang = new Practice(db, langs);
  const waiting = new Waiting();
  const params = { schema: { params: idParams } };

  const guard = async <T>(reply: FastifyReply, run: () => T | Promise<T>) => {
    try {
      return await run();
    } catch (e) {
      if (e instanceof LearnError) return reply.code(e.status).send({ error: e.message });
      throw e;
    }
  };
  const tell = (kind: LangRunKind, language: string, languageId: string, right: number, total: number) =>
    bus.publish({
      type: "learn.practice_done",
      title: `${DONE[kind]} : ${language}${kind === "placement" || kind === "talk" ? "" : `, ${right} sur ${total}`}.`,
      level: "success",
      data: { languageId, kind, right, total },
    });

  app.get<One>("/api/lang/:id/overview", params, (req, reply) => guard(reply, () => lang.overview(req.params.id)));
  app.get<One>("/api/lang/:id/progress", params, (req, reply) => guard(reply, () => lang.progress(req.params.id)));
  app.put<One & { Body: { days: number; minutes: number } }>("/api/lang/:id/goal", { schema: { params: idParams, body: object({ days: int(1, 7), minutes: int(5, 1200) }, ["days", "minutes"]) } }, (req, reply) =>
    guard(reply, () => lang.setGoal(req.params.id, req.body)),
  );

  /* ── Reading ── */

  app.get<One>("/api/lang/:id/texts", params, (req, reply) => guard(reply, () => lang.texts(req.params.id)));
  app.get<Two>("/api/lang/:id/texts/:item", { schema: { params: withItem } }, (req, reply) => guard(reply, () => lang.text(req.params.id, req.params.item)));
  app.post<One & { Body: { title?: string; text: string } }>("/api/lang/:id/texts", { schema: { params: idParams, body: object({ title: text(80), text: text(12_000, 20) }, ["text"]) } }, (req, reply) =>
    guard(reply, () => (reply.code(201), lang.addText(req.params.id, req.body.title ?? "", req.body.text))),
  );
  app.delete<Two>("/api/lang/:id/texts/:item", { schema: { params: withItem } }, (req, reply) => guard(reply, () => (lang.removeText(req.params.id, req.params.item), { ok: true })));

  /* ── Lessons, verbs, packs, role plays ── */

  app.get<One>("/api/lang/:id/lessons", params, (req, reply) => guard(reply, () => lang.lessons(req.params.id)));
  app.get<Two>("/api/lang/:id/lessons/:item", { schema: { params: withItem } }, (req, reply) => guard(reply, () => lang.lesson(req.params.id, req.params.item)));
  app.get<One>("/api/lang/:id/verbs", params, (req, reply) => guard(reply, () => lang.verbs(req.params.id)));
  app.get<One>("/api/lang/:id/dialogues", params, (req, reply) => guard(reply, () => lang.dialogues(req.params.id)));
  app.get<One>("/api/lang/:id/packs", params, (req, reply) => guard(reply, () => lang.packs(req.params.id)));
  app.post<Two>("/api/lang/:id/packs/:item", { schema: { params: withItem } }, (req, reply) => guard(reply, () => (reply.code(201), lang.addPack(req.params.id, req.params.item))));

  /* ── Exercises ── */

  app.post<One & { Body: RunOptions }>(
    "/api/lang/:id/runs",
    {
      schema: {
        params: idParams,
        body: object({ kind: { type: "string", enum: KINDS }, ref, count: int(1, 30), tenses: { type: "array", maxItems: 10, items: ref }, spent: int(0, 1800) }, ["kind"]),
      },
    },
    (req, reply) => guard(reply, () => (reply.code(201), lang.start(req.params.id, req.body))),
  );
  app.get<One>("/api/lang/runs/:id", params, (req, reply) => guard(reply, () => lang.run(req.params.id)));
  app.post<One & { Body: { position: number; answer: string; self?: boolean } }>(
    "/api/lang/runs/:id/answer",
    { schema: { params: idParams, body: object({ position: int(0, 200), answer: text(600), self: { type: "boolean" } }, ["position", "answer"]) } },
    (req, reply) =>
      guard(reply, () => {
        const { language, ...r } = lang.answer(req.params.id, req.body);
        if (r.run.finished) tell(r.run.kind, language, r.run.languageId, r.run.right, r.run.scored);
        return r;
      }),
  );
  app.post<One>("/api/lang/runs/:id/right", params, (req, reply) => guard(reply, () => lang.override(req.params.id)));
  app.post<One & { Body: { title: string; turns: number; clean: number; seconds: number } }>(
    "/api/lang/:id/talk-done",
    { schema: { params: idParams, body: object({ title: text(120), turns: int(0, 100), clean: int(0, 100), seconds: int(0, 7200) }, ["title", "turns", "clean", "seconds"]) } },
    (req, reply) =>
      guard(reply, () => {
        const { language, rpg } = lang.talkDone(req.params.id, req.body);
        tell("talk", language, req.params.id, req.body.clean, req.body.turns);
        return { rpg };
      }),
  );

  /* ── Mistakes ── */

  app.get<One>("/api/lang/:id/mistakes", params, (req, reply) => guard(reply, () => lang.mistakes(req.params.id)));
  app.delete<One>("/api/lang/mistakes/:id", params, (req, reply) => guard(reply, () => (lang.removeMistake(req.params.id), { ok: true })));

  /* ── The guided session ── */

  app.post<One & { Body: { minutes: number } }>("/api/lang/:id/day", { schema: { params: idParams, body: object({ minutes: { type: "integer", enum: DAY_LENGTHS } }, ["minutes"]) } }, (req, reply) =>
    guard(reply, () => (reply.code(201), lang.startDay(req.params.id, req.body.minutes))),
  );
  app.get<One>("/api/lang/days/:id", params, (req, reply) => guard(reply, () => lang.day(req.params.id)));
  app.get<One>("/api/lang/days/:id/summary", params, (req, reply) => guard(reply, () => lang.summary(req.params.id)));
  app.post<{ Params: { id: string; at: number }; Body: { skip?: boolean; listening?: boolean; spent?: number } }>(
    "/api/lang/days/:id/blocks/:at",
    {
      schema: {
        params: object({ id: idParams.properties.id, at: int(0, 20) }, ["id", "at"]),
        body: object({ skip: { type: "boolean" }, listening: { type: "boolean" }, spent: int(0, 1800) }),
      },
    },
    (req, reply) => guard(reply, () => lang.block(req.params.id, req.params.at, req.body)),
  );

  /* ── With the chat model ── */

  app.post<One & { Body: { term?: string; sentence: string } }>(
    "/api/lang/:id/translate",
    { schema: { params: idParams, body: object({ term: text(120), sentence: text(600, 1) }, ["sentence"]) } },
    (req, reply) =>
      guard(reply, async () => {
        const l = langs.get(req.params.id);
        const { chat } = hub;
        if (!chat) return reply.code(503).send({ error: "Aucun modèle de langage n'est configuré pour traduire." });
        const { term = "", sentence } = req.body;
        try {
          return await waiting.ask(JSON.stringify([l.code, term, sentence]), () => translate(chat, l.name, term, sentence));
        } catch (e) {
          if (e instanceof LearnError) throw e;
          app.log.warn({ err: e }, "lang: translation failed");
          return reply.code(502).send({ error: "La traduction n'a pas pu être faite. Réessaie dans un moment." });
        }
      }),
  );
}

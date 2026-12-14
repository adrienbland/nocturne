import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import { createMailWatcher, discordNotify, listMailItems } from "../services/mail.js";
import type { LibraryIndex } from "../services/library.js";
import { idParams } from "./schemas.js";

export function registerMailRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database, index: () => LibraryIndex) {
  const notify = config.discordWebhookUrl ? (text: string) => discordNotify(config.discordWebhookUrl, text) : undefined;
  const watcher = createMailWatcher(db, config.mail, { index, notify });
  if (config.nodeEnv !== "test") watcher.start();
  app.addHook("onClose", async () => watcher.stop());

  app.get("/api/mail/status", async () => watcher.status(Boolean(notify)));
  app.get("/api/mail/items", async () => listMailItems(db, "status IN ('pending', 'created', 'duplicate')"));
  app.post("/api/mail/sync", async () => watcher.sync());

  /** The exam was created by hand from this mail (or the mail is linked to an existing one). */
  app.post<{ Params: { id: string }; Body: { examId: string } }>(
    "/api/mail/items/:id/link",
    { schema: { params: idParams, body: { type: "object", required: ["examId"], additionalProperties: false, properties: { examId: { type: "string", maxLength: 64 } } } } },
    async (req, reply) => {
      if (!db.prepare("SELECT 1 FROM exams WHERE id = ?").get(req.body.examId)) return reply.code(400).send({ error: "Exam not found." });
      const r = db.prepare("UPDATE mail_items SET status = 'created', reason = NULL, exam_id = ? WHERE id = ?").run(req.body.examId, req.params.id);
      return r.changes ? listMailItems(db, "id = ?", [req.params.id])[0] : reply.code(404).send({ error: "Mail not found." });
    }
  );

  app.post<{ Params: { id: string } }>("/api/mail/items/:id/dismiss", { schema: { params: idParams } }, async (req, reply) => {
    const r = db.prepare("UPDATE mail_items SET status = 'dismissed' WHERE id = ?").run(req.params.id);
    return r.changes ? { ok: true } : reply.code(404).send({ error: "Mail not found." });
  });
}

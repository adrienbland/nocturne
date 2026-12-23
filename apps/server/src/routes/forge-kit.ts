import type { FastifyReply } from "fastify";
import { AgentError } from "../services/agent.js";
import type { Forge } from "../services/forge.js";
import { BadNote, EditedNote, ForeignNote } from "../services/forge-journal.js";
import type { ForgeStore } from "../services/forge-store.js";
import type { Hub } from "./module.js";

/** What the Forge's route files share: schemas, and the answers that are the same everywhere. */

export const nameParams = {
  type: "object",
  required: ["name"],
  additionalProperties: false,
  properties: { name: { type: "string", pattern: "^[\\w.-]{1,100}$" } },
} as const;
export const body = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", additionalProperties: false, required, properties, minProperties: 1 });
export const query = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", additionalProperties: false, required, properties });
/** A folder or a file inside a repository: no leading slash or dash, no "..". */
export const repoPath = { type: "string", maxLength: 200, pattern: "^(?!-)(?!.*(^|/)\\.\\.(/|$))[\\w.-]+(/[\\w.-]+)*$" } as const;
/** Any name Git knows; the agent decides. */
export const filePath = { type: "string", minLength: 1, maxLength: 499, pattern: "^(?!/)[^\\u0000\\r\\n\\\\]*$" } as const;

export type Name = { Params: { name: string } };
export type Id = { Params: { id: string } };

export interface ForgeKit {
  hub: Hub;
  store: ForgeStore;
  forge: Forge;
  fail(reply: FastifyReply, e: unknown): FastifyReply;
  /** Sends the 503 and returns true when there is no agent. */
  needAgent(reply: FastifyReply): boolean;
  /** Sends the 404 and returns true when Nocturne does not know this project. */
  unknown(reply: FastifyReply, name: string): boolean;
  /** A slow model must not hold the page: after a while the answer is "still working". */
  patient<T>(work: Promise<T>): Promise<T | "pending">;
}

const PATIENCE_MS = 40_000;

export function forgeKit(hub: Hub, store: ForgeStore, forge: Forge): ForgeKit {
  return {
    hub,
    store,
    forge,
    fail(reply, e) {
      if (e instanceof BadNote) return reply.code(400).send({ error: e.message });
      if (e instanceof ForeignNote) return reply.code(409).send({ error: e.message, edited: e instanceof EditedNote });
      if (e instanceof AgentError) return reply.code(e.status >= 500 || e.status === 401 ? 502 : e.status).send({ error: e.message });
      const own = (e as { status?: number }).status;
      if (own) return reply.code(own).send({ error: (e as Error).message });
      return reply.code(502).send({ error: "L'agent du serveur ne répond pas." });
    },
    needAgent: (reply) => (hub.agent ? false : (reply.code(503).send({ error: "Aucun agent du serveur n'est configuré.", noAgent: true }), true)),
    unknown: (reply, name) => (store.project(name) ? false : (reply.code(404).send({ error: "Projet inconnu." }), true)),
    async patient(work) {
      let timer: NodeJS.Timeout | undefined;
      work.catch((e) => hub.app.log.warn({ err: String(e) }, "forge"));
      try {
        return await Promise.race([work, new Promise<"pending">((r) => (timer = setTimeout(() => r("pending"), PATIENCE_MS)))]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

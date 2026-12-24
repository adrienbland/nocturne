import type { LogoAsk, LogoKind } from "@nocturne/shared";
import type { FastifyReply } from "fastify";
import { AgentError } from "../services/agent.js";
import { Logos } from "../services/logos.js";
import type { Hub } from "./module.js";

/** The logos of projects, applications and shops (services/logos.ts). A picture is no secret: the session is enough. */

const kind = { type: "string", enum: ["app", "project", "brand"] } as const;
const name = { type: "string", minLength: 1, maxLength: 200 } as const;
const hint = { type: "string", maxLength: 600 } as const;
const hash = { type: "string", pattern: "^[0-9a-f]{40,64}$" } as const;
const slug = { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,80}$" } as const;
const lib = { type: "string", enum: ["di", "si"] } as const;
const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", additionalProperties: false, required, properties });

export function registerLogoRoutes(hub: Hub, logos = new Logos(hub.db, hub.dataDir, hub.agent, process.env.NODE_ENV === "test" || process.env.LOGOS_DOWNLOAD === "false" ? null : fetch)) {
  const { app } = hub;
  const fail = (reply: FastifyReply, e: unknown) => {
    const status = e instanceof AgentError ? (e.status >= 500 || e.status === 401 ? 502 : e.status) : (e as { status?: number }).status;
    return reply.code(status ?? 502).send({ error: status ? (e as Error).message : "Cette image n'a pas pu être lue." });
  };
  /** Only ever drawn: even opened by itself, the file can run nothing and fetch nothing. */
  const send = (reply: FastifyReply, id: string, maxAge: string) => {
    const f = logos.file(id);
    if (!f) return reply.code(404).send({ error: "Not found." });
    return reply
      .header("content-type", f.type)
      .header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox")
      .header("cross-origin-resource-policy", "same-origin")
      .header("cache-control", `private, ${maxAge}`)
      .send(f.data);
  };

  app.post<{ Body: { asks: LogoAsk[] } }>("/api/logos/resolve", { schema: { body: obj({ asks: { type: "array", maxItems: 300, items: obj({ kind, name, hint }, ["kind", "name"]) } }, ["asks"]) } }, async (req) => logos.answer(req.body.asks));
  app.get<{ Params: { id: string } }>("/api/logos/file/:id", async (req, reply) => send(reply, req.params.id, "max-age=31536000, immutable"));

  /* ── What else could be chosen, shown before it is ── */

  app.get<{ Querystring: LogoAsk & { q?: string } }>("/api/logos/options", { schema: { querystring: obj({ kind, name, hint, q: { type: "string", maxLength: 80 } }, ["kind", "name"]) } }, async (req) => logos.options(req.query, req.query.q ?? ""));
  app.get<{ Querystring: { name: string; hash: string } }>("/api/logos/repo", { schema: { querystring: obj({ name, hash }, ["name", "hash"]) } }, async (req, reply) => {
    try {
      return send(reply, await logos.repoChoice(req.query.name, req.query.hash), "max-age=86400");
    } catch (e) {
      return fail(reply, e);
    }
  });
  app.get<{ Querystring: { lib: string; slug: string } }>("/api/logos/library", { schema: { querystring: obj({ lib, slug }, ["lib", "slug"]) } }, async (req, reply) => {
    try {
      return send(reply, (await logos.libraryChoice(req.query.lib, req.query.slug)).id, "max-age=86400");
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.put<{ Body: { kind: LogoKind; name: string; hash?: string; lib?: string; slug?: string; data?: string } }>(
    "/api/logos",
    { bodyLimit: 2_200_000, schema: { body: obj({ kind, name, hash, lib, slug, data: { type: "string", maxLength: 2_100_000, pattern: "^[A-Za-z0-9+/=]+$" } }, ["kind", "name"]) } },
    async (req, reply) => {
      const { kind, name, hash, lib, slug, data } = req.body;
      const by = data ? { data } : hash ? { hash } : lib && slug ? { lib, slug } : null;
      if (!by) return reply.code(400).send({ error: "Choisis une image." });
      try {
        return await logos.choose({ kind, name }, by);
      } catch (e) {
        return fail(reply, e);
      }
    },
  );
  app.delete<{ Querystring: { kind: LogoKind; name: string } }>("/api/logos", { schema: { querystring: obj({ kind, name }, ["kind", "name"]) } }, async (req) => {
    logos.forget(req.query);
    return { saved: true };
  });
}

import type { GitDayCommit, GitTreeAnswer, GitTreeCommitDetail, GitTreeKind } from "@nocturne/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import { Forgejo } from "../services/forge-forgejo.js";
import { filePath, query, type ForgeKit } from "./forge-kit.js";

/**
 * The commit tree of a repository: of the dev folder, of GitHub, or of the Forgejo, whose token the
 * server adds. Commits are open to the session; what is inside the files needs the admin mode.
 */
interface Asked {
  kind: GitTreeKind;
  name: string;
}
const which = { kind: { type: "string", enum: ["local", "github", "forgejo"] }, name: { type: "string", maxLength: 201, pattern: "^[\\w.-]+(/[\\w.-]+)?$" } } as const;
const hash = { type: "string", pattern: "^[0-9a-f]{4,40}$" } as const;

export function registerForgeTreeRoutes({ hub, fail, needAgent }: ForgeKit) {
  const { app, agent, db, dataDir } = hub;
  const forgejo = new Forgejo(db, dataDir, agent);
  const ask = async <T>(reply: FastifyReply, what: "" | "-commit" | "-diff", q: Asked & Record<string, string>) => {
    if (needAgent(reply)) return;
    try {
      return await (q.kind === "forgejo" ? forgejo.ask<T>(`tree${what}`, q) : agent!.get<T>(`/forge/history${what}`, q));
    } catch (e) {
      return fail(reply, e);
    }
  };
  type Req = FastifyRequest<{ Querystring: Asked & Record<string, string> }>;

  app.get(
    "/api/forge/tree",
    { schema: { querystring: query({ ...which, order: { type: "string", enum: ["date", "topo"] }, path: filePath, key: { type: "string", pattern: "^[0-9a-f]{1,16}$" }, skip: { type: "string", pattern: "^\\d{1,7}$" } }, ["kind", "name"]) } },
    async (req: Req, reply) => ask<GitTreeAnswer>(reply, "", req.query),
  );
  app.get("/api/forge/tree/commit", { schema: { querystring: query({ ...which, hash }, ["kind", "name", "hash"]) } }, async (req: Req, reply) => ask<GitTreeCommitDetail>(reply, "-commit", req.query));
  app.get("/api/forge/tree/diff", { schema: { querystring: query({ ...which, hash, path: filePath }, ["kind", "name", "hash"]) } }, async (req: Req, reply) =>
    hub.needAdmin(req, reply) ? undefined : ask<{ text: string; cut: boolean }>(reply, "-diff", req.query),
  );

  // What was committed on one day of the calendar, in every repository.
  app.get<{ Querystring: { date: string } }>("/api/forge/day", { schema: { querystring: query({ date: { type: "string", pattern: "^\\d{4}-\\d\\d-\\d\\d$" } }, ["date"]) } }, async (req, reply) => {
    if (needAgent(reply)) return;
    try {
      return await agent!.get<GitDayCommit[]>("/forge/day", { date: req.query.date });
    } catch (e) {
      return fail(reply, e);
    }
  });
}

import type { FastifyReply, FastifyRequest } from "fastify";
import { body, filePath, nameParams, query, type ForgeKit, type Name } from "./forge-kit.js";

/**
 * Git and GitHub in full: branches, stashes, conflicts, workflows, pull requests, releases. What
 * exists is open to the session; contents of files, and every action, need the admin mode.
 */

const str = (maxLength: number) => ({ type: "string", maxLength }) as const;
const hash = { type: "string", pattern: "^[0-9a-f]{4,40}$" } as const;
const slugParams = {
  type: "object",
  required: ["owner", "repo"],
  properties: { owner: { type: "string", pattern: "^[\\w.-]{1,100}$" }, repo: { type: "string", pattern: "^[\\w.-]{1,100}$" }, what: str(20), id: { type: "string", pattern: "^\\d{1,20}$" } },
} as const;

const GIT_ACTIONS = [
  "hunk", "remove", "amend", "undo", "revert", "cherry-pick", "abort", "continue", "resolve", "branch", "branch-rename", "branch-delete", "remote-delete", "track", "detach", "merge", "rebase",
  "pull", "push", "tag", "tag-delete", "tag-push", "stash", "stash-apply", "stash-pop", "stash-drop", "remote-add", "remote-remove",
] as const;
const HUB_ACTIONS = [
  "dispatch", "workflow-enable", "workflow-disable", "rerun", "rerun-failed", "rerun-job", "cancel", "run-delete", "pr-create", "pr-merge", "pr-ready", "pr-review", "pr-close", "pr-reopen",
  "pr-comment", "issue-create", "issue-close", "issue-reopen", "issue-comment", "release-create", "release-publish", "release-delete",
] as const;

type Slug = { Params: { owner: string; repo: string } };
type Json = Record<string, unknown>;

export function registerForgeGithubRoutes({ hub, forge, fail, needAgent }: ForgeKit) {
  const { app, agent } = hub;
  const ask = async (req: FastifyRequest, reply: FastifyReply, admin: boolean, run: () => Promise<unknown>) => {
    if (needAgent(reply) || (admin && hub.needAdmin(req, reply))) return;
    try {
      return await run();
    } catch (e) {
      return fail(reply, e);
    }
  };

  /* ── Git ── */

  app.get<Name>("/api/forge/git/:name/state", { schema: { params: nameParams } }, async (req, reply) => ask(req, reply, false, () => agent!.get("/forge/git-state", { repo: req.params.name })));
  app.get<Name & { Querystring: { hash: string } }>("/api/forge/git/:name/commit", { schema: { params: nameParams, querystring: query({ hash }, ["hash"]) } }, async (req, reply) =>
    ask(req, reply, false, () => agent!.get("/forge/git-commit", { repo: req.params.name, hash: req.query.hash })),
  );
  app.get<Name & { Querystring: { path: string; staged?: string } }>(
    "/api/forge/git/:name/hunks",
    { schema: { params: nameParams, querystring: query({ path: filePath, staged: { type: "string", enum: ["1"] } }, ["path"]) } },
    async (req, reply) => ask(req, reply, true, () => agent!.get("/forge/git-hunks", { repo: req.params.name, ...req.query })),
  );
  app.get<Name & { Querystring: { ref: string } }>(
    "/api/forge/git/:name/stash",
    { schema: { params: nameParams, querystring: query({ ref: { type: "string", pattern: "^stash@\\{\\d{1,3}\\}$" } }, ["ref"]) } },
    async (req, reply) => ask(req, reply, true, () => agent!.get("/forge/git-stash", { repo: req.params.name, ref: req.query.ref })),
  );
  app.post<Name & { Body: Json & { action: (typeof GIT_ACTIONS)[number] } }>(
    "/api/forge/git/:name",
    {
      schema: {
        params: nameParams,
        body: body(
          {
            action: { type: "string", enum: GIT_ACTIONS },
            name: str(200),
            to: str(200),
            from: str(200),
            remote: str(60),
            url: str(500),
            path: filePath,
            hunk: str(20),
            how: { type: "string", enum: ["stage", "unstage", "discard", "ff", "rebase", "merge"] },
            side: { type: "string", enum: ["ours", "theirs"] },
            hash,
            stash: str(20),
            message: str(5000),
            stay: { type: "boolean" },
            force: { type: "boolean" },
            noFf: { type: "boolean" },
          },
          ["action"],
        ),
      },
    },
    async (req, reply) =>
      ask(req, reply, true, async () => {
        const { name } = req.params;
        const b = req.body;
        // The address of a remote is left out: someone may have pasted a password in it.
        hub.audit(req.ip, `git.${b.action}`, [name, b.name, b.path, b.stash, b.remote, b.hash, b.force && "force"].filter(Boolean).join(" "));
        const r = await agent!.post("/forge/git", { ...b, repo: name });
        if (b.action === "push") void forge.watchPushes().catch(() => undefined);
        return r;
      }),
  );

  /* ── GitHub ── */

  const LISTS = ["workflows", "runs", "refs", "releases"];
  app.get<Slug & { Params: { what: string }; Querystring: Record<string, string> }>(
    "/api/forge/github/:owner/:repo/:what",
    { schema: { params: slugParams, querystring: query({ branch: str(200), workflow: { type: "string", pattern: "^\\d{1,20}$" }, page: { type: "string", pattern: "^\\d{1,2}$" }, n: { type: "string", pattern: "^\\d{1,2}$" } }) } },
    async (req, reply) => {
      const { owner, repo, what } = req.params;
      if (!LISTS.includes(what)) return reply.code(404).send({ error: "Not found." });
      return ask(req, reply, false, () => agent!.get(`/forge/gh-${what}`, { ...req.query, slug: `${owner}/${repo}` }));
    },
  );
  const ONE: Record<string, string> = { workflows: "gh-workflow", runs: "gh-run", jobs: "gh-log", pulls: "gh-pull", issues: "gh-issue", diffs: "gh-pull-diff" };
  app.get<Slug & { Params: { what: string; id: string }; Querystring: { ref?: string } }>(
    "/api/forge/github/:owner/:repo/:what/:id",
    { schema: { params: slugParams, querystring: query({ ref: str(200) }) } },
    async (req, reply) => {
      const { owner, repo, what, id } = req.params;
      if (!Object.hasOwn(ONE, what)) return reply.code(404).send({ error: "Not found." });
      // A diff shows file contents, like the one of the Git page; a log shows whatever a job printed.
      return ask(req, reply, what === "diffs" || what === "jobs", () => agent!.get(`/forge/${ONE[what]}`, { slug: `${owner}/${repo}`, id, ref: req.query.ref }));
    },
  );
  app.post<Slug & { Body: Json & { action: (typeof HUB_ACTIONS)[number] } }>(
    "/api/forge/github/:owner/:repo",
    {
      schema: {
        params: slugParams,
        body: body(
          {
            action: { type: "string", enum: HUB_ACTIONS },
            id: { type: "integer", minimum: 1 },
            ref: str(200),
            head: str(200),
            base: str(200),
            tag: str(200),
            title: str(250),
            body: str(50_000),
            how: { type: "string", enum: ["merge", "squash", "rebase", "approve", "request-changes", "comment"] },
            inputs: { type: "object", maxProperties: 25, propertyNames: { pattern: "^[\\w-]{1,100}$" }, additionalProperties: str(5000) },
            draft: { type: "boolean" },
            prerelease: { type: "boolean" },
            generate: { type: "boolean" },
            deleteBranch: { type: "boolean" },
            auto: { type: "boolean" },
            debug: { type: "boolean" },
          },
          ["action"],
        ),
      },
    },
    async (req, reply) =>
      ask(req, reply, true, async () => {
        const slug = `${req.params.owner}/${req.params.repo}`;
        const b = req.body;
        // The values given to a workflow stay out of the log: only GitHub knows if one is a secret.
        hub.audit(req.ip, `github.${b.action}`, [slug, b.id, b.tag, b.ref, b.head, b.how].filter(Boolean).join(" "));
        const r = await agent!.post("/forge/gh", { ...b, slug });
        forge.hot(slug);
        return r;
      }),
  );
}

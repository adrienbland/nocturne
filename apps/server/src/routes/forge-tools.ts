import type { FastifyReply, FastifyRequest } from "fastify";
import type { ForgeCodeRun, ForgeCommand, ForgeFile, ForgejoRepo, ForgeNote, ForgeOutdated } from "@nocturne/shared";
import QRCode from "qrcode";
import { getState } from "../lib/state.js";
import { CAPTURE_DEFAULT, capture } from "../services/capture.js";
import { CODE_LIMITS, CodeStore } from "../services/code.js";
import { Forgejo } from "../services/forge-forgejo.js";
import { body, filePath, nameParams, query, repoPath, type ForgeKit, type Id, type Name } from "./forge-kit.js";
import { idParams } from "./schemas.js";

/** Files of a repository, commands with their log, Forgejo, notes of the vault, runs of the playground. */

const slug = { type: "string", maxLength: 200, pattern: "^[\\w.-]+/[\\w.-]+$" } as const;
const argv = { type: "array", minItems: 1, maxItems: 30, items: { type: "string", maxLength: 300, pattern: "^[^\\r\\n\\u0000]*$" } } as const;
const folder = { anyOf: [repoPath, { const: "." }] } as const;

export function registerForgeToolRoutes({ hub, store, forge, fail, needAgent, unknown }: ForgeKit) {
  const { app, db, agent, dataDir } = hub;
  const code = new CodeStore(dataDir);
  const forgejo = new Forgejo(db, dataDir, agent);

  /** Asks the agent, once everything that must be true is. `action`: what the audit log keeps. */
  const ask = async <T>(req: FastifyRequest, reply: FastifyReply, o: { name?: string; admin?: boolean; action?: [string, string?] }, run: () => Promise<T>) => {
    if (needAgent(reply) || (o.name && unknown(reply, o.name)) || (o.admin && hub.needAdmin(req, reply))) return;
    if (o.action) hub.audit(req.ip, ...o.action);
    try {
      return await run();
    } catch (e) {
      return fail(reply, e);
    }
  };

  /* ── New projects ── */

  app.get("/api/forge/folders", async (req, reply) => ask(req, reply, {}, () => agent!.get("/forge/folders")));
  app.post<{ Body: { name: string; title?: string; goal?: string; kind?: string; follow?: boolean } }>(
    "/api/forge/projects",
    {
      schema: {
        body: body(
          { name: nameParams.properties.name, title: { type: "string", maxLength: 80 }, goal: { type: "string", maxLength: 300 }, kind: { type: "string", enum: ["node", "python", "none"] }, follow: { type: "boolean" } },
          ["name"],
        ),
      },
    },
    async (req, reply) =>
      ask(req, reply, { admin: true, action: [req.body.follow ? "project.follow" : "project.create", req.body.name] }, async () => {
        const { name, title, goal } = req.body;
        await agent!.post("/forge/create", { name, kind: req.body.kind ?? "none", goal, follow: Boolean(req.body.follow) });
        store.ensure([name]);
        if (title || goal) store.update(name, { title, goal });
        await forge.overview(0);
        return reply.code(201).send({ name });
      }),
  );

  /* ── Files ── */

  app.get<Name>("/api/forge/projects/:name/readme", { schema: { params: nameParams } }, async (req, reply) =>
    ask(req, reply, { name: req.params.name }, () => agent!.get("/forge/readme", { repo: req.params.name })),
  );
  /** The pictures of the README. */
  app.get<Name & { Querystring: { path: string } }>(
    "/api/forge/projects/:name/image",
    { schema: { params: nameParams, querystring: query({ path: filePath }, ["path"]) } },
    async (req, reply) =>
      ask(req, reply, { name: req.params.name }, async () => {
        const { type, data } = await agent!.get<{ type: string; data: string }>("/forge/image", { repo: req.params.name, path: req.query.path });
        return reply
          .header("content-type", type)
          .header("cache-control", "private, max-age=300")
          .header("x-content-type-options", "nosniff")
          // An SVG opened by itself stays a picture.
          .header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
          .send(Buffer.from(data, "base64"));
      }),
  );
  app.get<Name>("/api/forge/projects/:name/tree", { schema: { params: nameParams } }, async (req, reply) =>
    ask(req, reply, { name: req.params.name, admin: true }, () => agent!.get("/forge/tree", { repo: req.params.name })),
  );
  app.get<Name & { Querystring: { path: string } }>(
    "/api/forge/projects/:name/file",
    { schema: { params: nameParams, querystring: query({ path: filePath }, ["path"]) } },
    async (req, reply) => ask(req, reply, { name: req.params.name, admin: true }, () => agent!.get("/forge/file", { repo: req.params.name, path: req.query.path })),
  );
  app.put<Name & { Body: { path: string; text: string; sha: string | null } }>(
    "/api/forge/projects/:name/file",
    { bodyLimit: 3_000_000, schema: { params: nameParams, body: body({ path: filePath, text: { type: "string", maxLength: 1_000_000 }, sha: { type: ["string", "null"], maxLength: 100 } }, ["path", "text", "sha"]) } },
    async (req, reply) =>
      ask(req, reply, { name: req.params.name, admin: true, action: ["project.file", `${req.params.name}/${req.body.path}`] }, () => agent!.post("/forge/file", { ...req.body, repo: req.params.name })),
  );
  /** A copy in the playground: running it there never touches the repository. */
  app.post<Name & { Body: { paths: string[] } }>(
    "/api/forge/projects/:name/playground",
    { schema: { params: nameParams, body: body({ paths: { type: "array", minItems: 1, maxItems: 60, items: filePath } }, ["paths"]) } },
    async (req, reply) =>
      ask(req, reply, { name: req.params.name, admin: true }, async () => {
        const { name } = req.params;
        const files: Record<string, string> = {};
        let total = 0;
        let skipped = 0;
        for (const path of new Set(req.body.paths)) {
          const f = await agent!.get<ForgeFile>("/forge/file", { repo: name, path });
          const size = Buffer.byteLength(f.text ?? "");
          if (f.text === null || size > CODE_LIMITS.fileBytes || total + size > CODE_LIMITS.totalBytes) {
            skipped++;
            continue;
          }
          files[path] = f.text;
          total += size;
        }
        const got = Object.keys(files);
        if (!got.length) return reply.code(400).send({ error: "Aucun fichier texte à copier." });
        const title = store.project(name)!.title;
        const project = code.create(got.length === 1 ? `${title} : ${got[0]!.split("/").pop()}` : title, files, { source: `${name}:${got[0]}` });
        return { project, skipped };
      }),
  );

  /* ── Commands ── */

  app.put<Name & { Body: { commands: ForgeCommand[] } }>(
    "/api/forge/projects/:name/commands",
    {
      schema: {
        params: nameParams,
        body: body(
          {
            commands: {
              type: "array",
              maxItems: 20,
              items: { type: "object", additionalProperties: false, required: ["label", "dir", "argv"], properties: { label: { type: "string", minLength: 1, maxLength: 60 }, dir: folder, argv } },
            },
          },
          ["commands"],
        ),
      },
    },
    async (req, reply) => {
      const { name } = req.params;
      if (unknown(reply, name) || hub.needAdmin(req, reply)) return;
      hub.audit(req.ip, "project.commands", `${name} ${req.body.commands.map((c) => c.argv.join(" ")).join(" ; ")}`.slice(0, 400));
      store.setCommands(name, req.body.commands);
      return { saved: true };
    },
  );
  app.get<Name>("/api/forge/projects/:name/runs", { schema: { params: nameParams } }, async (req, reply) => ask(req, reply, { name: req.params.name }, () => forge.commandRuns(req.params.name)));
  /** A script of package.json, its installation, or one of the commands kept for the project. */
  app.post<Name & { Body: { dir?: string; script?: string; install?: boolean; command?: string } }>(
    "/api/forge/projects/:name/runs",
    { schema: { params: nameParams, body: body({ dir: folder, script: { type: "string", minLength: 1, maxLength: 80 }, install: { type: "boolean" }, command: { type: "string", maxLength: 60 } }) } },
    async (req, reply) => {
      const { name } = req.params;
      const { dir = ".", script, install, command } = req.body;
      const kept = command === undefined ? undefined : store.project(name)?.commands.find((c) => c.label === command);
      const what = script ? { dir, script, label: script } : install ? { dir, install: true, label: "install" } : kept;
      if (needAgent(reply) || unknown(reply, name) || hub.needAdmin(req, reply)) return;
      if (!what) return reply.code(400).send({ error: "Cette commande n'existe pas dans le projet." });
      return ask(req, reply, { action: ["project.run", `${name} ${script ?? (install ? "install" : kept!.argv.join(" "))} (${what.dir})`] }, () => agent!.post("/forge/run", { ...what, repo: name }));
    },
  );
  app.get<Id>("/api/forge/runs/:id/log", { schema: { params: idParams } }, async (req, reply) => ask(req, reply, { admin: true }, () => agent!.get("/forge/run-log", { id: req.params.id })));
  app.post<Id>("/api/forge/runs/:id/stop", { schema: { params: idParams } }, async (req, reply) =>
    ask(req, reply, { admin: true, action: ["project.run.stop", req.params.id] }, () => agent!.post("/forge/run-stop", { id: req.params.id })),
  );
  app.post<Name>("/api/forge/projects/:name/outdated", { schema: { params: nameParams } }, async (req, reply) =>
    ask(req, reply, { name: req.params.name, admin: true, action: ["project.outdated", req.params.name] }, async () => {
      const r = await agent!.post<ForgeOutdated>("/forge/outdated", { repo: req.params.name });
      store.setOutdated(req.params.name, r);
      return r;
    }),
  );

  /* ── Notes of the vault ── */

  /** Those chosen by hand, then those that talk about the project. */
  app.get<Name & { Querystring: { q?: string } }>(
    "/api/forge/projects/:name/notes",
    { schema: { params: nameParams, querystring: query({ q: { type: "string", maxLength: 100 } }) } },
    async (req, reply) => {
      const { name } = req.params;
      if (unknown(reply, name)) return;
      const pinned = store.notes(name);
      const title = store.project(name)!.title;
      const search = (q: string) => (q.trim().length > 1 && agent ? agent.get<{ path: string; title: string; excerpt: string }[]>("/search", { q }).catch(() => []) : Promise.resolve([]));
      const lists = await Promise.all((req.query.q ? [req.query.q] : [...new Set([title, name])]).map(search));
      const out: ForgeNote[] = req.query.q ? [] : pinned.map((n) => ({ ...n, excerpt: "", pinned: true }));
      const seen = new Set(out.map((n) => n.path));
      // The journal has its own place.
      const journal = /_Journal\.md$/;
      for (const n of lists.flat()) if (!seen.has(n.path) && !journal.test(n.path) && seen.add(n.path)) out.push({ path: n.path, title: n.title, excerpt: n.excerpt, pinned: pinned.some((p) => p.path === n.path) });
      return out.slice(0, pinned.length + 12);
    },
  );
  const note = body({ path: { type: "string", minLength: 1, maxLength: 500, pattern: "\\.md$" }, title: { type: "string", minLength: 1, maxLength: 200 } }, ["path", "title"]);
  app.post<Name & { Body: { path: string; title: string } }>("/api/forge/projects/:name/notes", { schema: { params: nameParams, body: note } }, async (req, reply) => {
    if (unknown(reply, req.params.name)) return;
    store.addNote(req.params.name, req.body.path, req.body.title);
    return { saved: true };
  });
  app.delete<Name & { Querystring: { path: string } }>(
    "/api/forge/projects/:name/notes",
    { schema: { params: nameParams, querystring: query({ path: { type: "string", maxLength: 500 } }, ["path"]) } },
    async (req, reply) => (store.removeNote(req.params.name, req.query.path) ? { deleted: true } : reply.code(404).send({ error: "Note introuvable." })),
  );
  /** Written where the captures go, and kept with the project. */
  app.post<Name & { Body: { title: string; text: string } }>(
    "/api/forge/projects/:name/notes/new",
    { schema: { params: nameParams, body: body({ title: { type: "string", minLength: 1, maxLength: 100 }, text: { type: "string", minLength: 1, maxLength: 20_000 } }, ["title", "text"]) } },
    async (req, reply) =>
      ask(req, reply, { name: req.params.name, action: ["project.note", `${req.params.name} ${req.body.title}`] }, async () => {
        const project = store.project(req.params.name)!;
        const to = { ...CAPTURE_DEFAULT, ...getState<Partial<typeof CAPTURE_DEFAULT>>(db, "capture.to", {}) };
        const r = await capture(agent!, { text: `${req.body.text}\n\nProjet : ${project.title}`, title: req.body.title, source: "Projets", ...to });
        store.addNote(req.params.name, r.path, r.title);
        return r;
      }),
  );

  /* ── Forgejo ── */

  app.get("/api/forge/forgejo", async () => forgejo.status());
  app.put<{ Body: { url: string; token?: string } }>(
    "/api/forge/forgejo",
    { schema: { body: body({ url: { type: "string", maxLength: 300, pattern: "^https?://[\\w.-]+(:\\d{1,5})?(/[\\w.-]+)*/?$" }, token: { type: "string", maxLength: 200, pattern: "^\\s*[\\w-]*\\s*$" } }, ["url"]) } },
    async (req, reply) => ask(req, reply, { admin: true, action: ["forgejo.connect", req.body.url] }, () => forgejo.connect(req.body.url, req.body.token)),
  );
  app.delete("/api/forge/forgejo", async (req, reply) => {
    if (hub.needAdmin(req, reply)) return;
    hub.audit(req.ip, "forgejo.forget");
    forgejo.forget();
    return forgejo.status();
  });
  app.get("/api/forge/forgejo/repos", async (req, reply) => ask(req, reply, {}, () => forgejo.ask<ForgejoRepo[]>("repos")));
  app.post<{ Body: { project: string; name: string; description?: string; private?: boolean } }>(
    "/api/forge/forgejo/publish",
    { schema: { body: body({ project: nameParams.properties.name, name: nameParams.properties.name, description: { type: "string", maxLength: 300 }, private: { type: "boolean" } }, ["project", "name"]) } },
    async (req, reply) => {
      const { project, ...rest } = req.body;
      return ask(req, reply, { name: project, admin: true, action: ["forgejo.publish", `${project} as ${rest.name}`] }, () => forgejo.ask("publish", { ...rest, repo: project, private: rest.private ?? true }));
    },
  );
  app.post<{ Body: { project: string; slug: string } }>(
    "/api/forge/forgejo/push",
    { schema: { body: body({ project: nameParams.properties.name, slug }, ["project", "slug"]) } },
    async (req, reply) =>
      ask(req, reply, { name: req.body.project, admin: true, action: ["forgejo.push", `${req.body.project} to ${req.body.slug}`] }, () => forgejo.ask("push", { repo: req.body.project, slug: req.body.slug })),
  );
  app.post<{ Body: { github: string; private?: boolean } }>(
    "/api/forge/forgejo/mirror",
    { schema: { body: body({ github: slug, private: { type: "boolean" } }, ["github"]) } },
    async (req, reply) => ask(req, reply, { admin: true, action: ["forgejo.mirror", req.body.github] }, () => forgejo.ask("mirror", { github: req.body.github, private: req.body.private ?? true })),
  );
  app.post<{ Body: { slug: string } }>("/api/forge/forgejo/sync", { schema: { body: body({ slug }, ["slug"]) } }, async (req, reply) =>
    ask(req, reply, { admin: true, action: ["forgejo.sync", req.body.slug] }, () => forgejo.ask("sync", { slug: req.body.slug })),
  );

  /** An address of a preview or a workspace, for the phone's camera. */
  app.get<{ Querystring: { url: string } }>("/api/forge/qr", { schema: { querystring: query({ url: { type: "string", maxLength: 300, pattern: "^https?://\\S+$" } }, ["url"]) } }, async (req, reply) =>
    reply.header("content-type", "image/svg+xml").header("cache-control", "private, max-age=300").send(await QRCode.toString(req.query.url, { type: "svg", margin: 1 })),
  );

  /* ── Runs of the playground ── */

  const needCode = (reply: FastifyReply, id: string) => (code.meta(id) ? false : (reply.code(404).send({ error: "Projet introuvable." }), true));
  app.get<Id>("/api/forge/code/:id/runs", { schema: { params: idParams } }, async (req, reply) => (needCode(reply, req.params.id) ? undefined : store.codeRuns(req.params.id)));
  app.post<Id & { Body: Omit<ForgeCodeRun, "id" | "at"> }>(
    "/api/forge/code/:id/runs",
    {
      bodyLimit: 1_000_000,
      schema: {
        params: idParams,
        body: body(
          {
            lang: { type: "string", maxLength: 20 },
            entry: { type: "string", maxLength: 240 },
            stdin: { type: "string", maxLength: 100_000 },
            exitCode: { type: ["integer", "null"] },
            ms: { type: "integer", minimum: 0 },
            output: { type: "string", maxLength: 200_000 },
          },
          ["lang", "entry", "stdin", "exitCode", "ms", "output"],
        ),
      },
    },
    async (req, reply) => {
      const { id } = req.params;
      if (needCode(reply, id)) return;
      return { id: store.addCodeRun(id, { ...req.body, files: code.files(id) ?? {} }) };
    },
  );
  app.delete<Id>("/api/forge/code/:id/runs", { schema: { params: idParams } }, async (req) => {
    store.clearCodeRuns(req.params.id);
    return { deleted: true };
  });
  /** The files as they were at that run, to read or to put back. */
  app.get<Id>("/api/forge/code-runs/:id", { schema: { params: idParams } }, async (req, reply) => store.codeRunFiles(req.params.id) ?? reply.code(404).send({ error: "Exécution introuvable." }));
}

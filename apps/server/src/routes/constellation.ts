import type { ConstellationLayers, Container, LayerItem, StarDetail } from "@nocturne/shared";
import { Constellation, detail, naming, withLinked } from "../services/constellation.js";
import type { LibraryIndex } from "../services/library.js";
import { listBosses } from "./bosses.js";
import { queryDeadlines } from "./deadlines.js";
import type { Hub } from "./module.js";

/** The vault as a sky. Reading only; behind the login like the rest. */
export function registerConstellationRoutes(hub: Hub, library: () => LibraryIndex) {
  const { app, config, db, agent } = hub;
  const vault = new Constellation(config.vaultPath, config.vaultName);

  app.get("/api/constellation", async (req, reply) => {
    const graph = await vault.graph();
    // Unchanged since the browser's copy: nothing is sent again.
    const tag = `"${graph.version}"`;
    reply.header("ETag", tag).header("Cache-Control", "private, no-cache");
    if (req.headers["if-none-match"] === tag) return reply.code(304).send();
    return graph;
  });

  app.get<{ Querystring: { path: string; depth: number } }>(
    "/api/constellation/note",
    {
      schema: {
        querystring: {
          type: "object",
          required: ["path"],
          properties: { path: { type: "string", minLength: 1, maxLength: 1000 }, depth: { type: "integer", minimum: 1, maximum: 3, default: 1 } },
        },
      },
    },
    async (req, reply) => {
      const sky = await vault.now();
      const found = sky && detail(sky, req.query.path, req.query.depth);
      if (!found) return reply.code(404).send({ error: "Note not found." });
      let unit: StarDetail["unit"] = null;
      for (const u of library().units.values())
        if (u.number !== null && u.notes.some((n) => n.path === found.path)) unit = { id: u.id, label: u.label, title: u.title };
      return { ...found, unit } satisfies StarDetail;
    },
  );

  /** What lives beside the notes, tied to those that name it. */
  app.get("/api/constellation/layers", async (): Promise<ConstellationLayers> => {
    const sky = await vault.now();
    if (!sky) return { items: [], noAgent: !agent };
    const items: LayerItem[] = [];
    const repos = db.prepare("SELECT name, title, goal, status FROM forge_projects WHERE hidden = 0 ORDER BY name LIMIT 100").all() as { name: string; title: string; goal: string; status: string }[];
    for (const r of repos) {
      const notes = [...new Set([...naming(sky.notes, r.title), ...naming(sky.notes, r.name)])].slice(0, 8);
      items.push({ kind: "repo", id: r.name, name: r.title || r.name, detail: r.goal, state: r.status === "active" ? "good" : r.status === "done" ? "done" : "off", link: `/projects/${encodeURIComponent(r.name)}`, notes });
    }
    for (const b of listBosses(db).slice(0, 40))
      items.push({
        kind: "boss",
        id: b.id,
        name: b.title,
        detail: "",
        state: b.defeated ? "done" : b.enraged ? "warn" : "good",
        hp: b.maxHp ? b.currentHp / b.maxHp : 0,
        at: b.dueAt,
        link: "/bosses",
        notes: naming(sky.notes, b.title),
      });
    for (const d of queryDeadlines(db, "completed = 0", [], 40))
      items.push(
        withLinked(
          sky,
          { kind: "deadline", id: d.id, name: d.title, detail: "", state: d.urgency === "overdue" || d.urgency === "critical" ? "warn" : "good", at: d.dueAt, link: "/deadlines", notes: naming(sky.notes, d.title) },
          d.linkedNote,
        ),
      );
    const containers = agent ? await agent.get<Container[]>("/docker/containers").catch(() => null) : null;
    for (const c of containers ?? [])
      items.push({
        kind: "service",
        id: c.name,
        name: c.name,
        detail: c.image,
        state: c.state !== "running" ? "off" : c.health === "unhealthy" ? "warn" : "good",
        link: `/server/containers?c=${encodeURIComponent(c.name)}`,
        notes: naming(sky.notes, c.service && c.service !== c.name && c.name.includes(c.service) ? c.service : c.name),
      });
    return { items, noAgent: !containers };
  });
}

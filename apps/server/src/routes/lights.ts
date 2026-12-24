import type { FastifyReply, FastifyRequest } from "fastify";
import type { KeyboardLights, LightMoment, LightPicture, LightScene, LightSettings } from "@nocturne/shared";
import { LightHub, SCENES, cleanMessage } from "../services/lights.js";
import { DEMO, DEMO_MS, LightScenes, sceneDemo } from "../services/light-scenes.js";
import { AgentError } from "../services/agent.js";
import type { Hub } from "./module.js";

/** The keyboard lights: the choices, the line the pages speak on, the one the PC relays listen to. */

const PING_MS = 15_000;

export function registerLightRoutes(hub: Hub) {
  const { app, db, agent, bus } = hub;
  const lights = new LightHub(db, agent, (e) => app.log.debug({ err: String(e) }, "keyboard lights"));
  const scenes = new LightScenes(db, lights, bus, agent);
  hub.every(1, "lights", async () => {
    scenes.tick();
    await scenes.look();
  });
  // Lines that stay open would keep the server from stopping.
  app.addHook("preClose", async () => lights.closeAll());

  app.get("/api/lights", () => lights.state());

  const FLAGS = (keys: readonly string[]) => ({ type: "object", additionalProperties: false, properties: Object.fromEntries(keys.map((k) => [k, { type: "boolean" }])) });
  const TIME = { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" } as const;
  app.put<{ Body: Partial<LightSettings> }>(
    "/api/lights",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          properties: {
            outputs: { type: "object", maxProperties: 20, propertyNames: { pattern: "^(laptop|pc:[0-9a-f-]{36})$" }, additionalProperties: { type: "boolean" } },
            scenes: FLAGS(SCENES),
            brightness: { type: "number", minimum: 0.1, maximum: 1 },
            quiet: { type: "object", required: ["on", "from", "to"], additionalProperties: false, properties: { on: { type: "boolean" }, from: TIME, to: TIME } },
          },
        },
      },
    },
    async (req) => {
      lights.save(req.body);
      return lights.state();
    },
  );

  /** One keyboard, or what a scene looks like everywhere. */
  app.post<{ Body: { output?: string; scene?: LightScene } }>(
    "/api/lights/test",
    {
      schema: {
        body: { type: "object", minProperties: 1, maxProperties: 1, additionalProperties: false, properties: { output: { type: "string", maxLength: 60 }, scene: { type: "string", enum: [...SCENES] } } },
      },
    },
    async (req, reply) => {
      const { output, scene } = req.body;
      if (output === "laptop") await lights.laptopStatus();
      const show = scene ? sceneDemo(scene) : { steps: DEMO, ms: DEMO_MS };
      return lights.test(output ?? "*", show.steps, show.ms) ? { ms: show.ms } : reply.code(409).send({ error: "Ce clavier n'est pas connecté." });
    },
  );

  app.post<{ Body: LightMoment }>(
    "/api/lights/moment",
    {
      schema: {
        body: {
          type: "object",
          required: ["kind"],
          additionalProperties: false,
          properties: { kind: { type: "string", enum: ["stamp", "level", "blow", "slain", "relic", "secret", "focus", "page", "gone"] }, stat: { type: "string", maxLength: 20 } },
        },
      },
    },
    async (req, reply) => {
      scenes.moment(req.body);
      return reply.code(204).send();
    },
  );

  /** The typing page speaks here, one line for all its keys; the preview listens ("?watch=1"). */
  let pages = 0;
  app.get<{ Querystring: { watch?: string } }>("/api/lights/live", { websocket: true }, (socket, req) => {
    const id = `page${++pages}`;
    const away = req.query.watch ? lights.view((m) => socket.send(JSON.stringify(m))) : null;
    void lights.laptopStatus();
    socket.on("message", (raw: Buffer) => {
      let m: ReturnType<typeof cleanMessage> = null;
      try {
        m = cleanMessage(JSON.parse(raw.toString()));
      } catch {
        /* not JSON: nothing */
      }
      if (!m) return;
      if ("off" in m) lights.show("typing", id, null);
      else if ("flash" in m || "wave" in m) lights.play("typing", m);
      else lights.show("typing", id, m);
    });
    socket.on("close", () => {
      away?.();
      lights.show("typing", id, null);
    });
  });

  /** The line of a PC relay: server-sent events, a comment every 15 seconds to know it is alive. */
  const listen = (req: FastifyRequest, reply: FastifyReply, key: string, still: () => boolean) => {
    const res = reply.raw;
    reply.hijack();
    res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", connection: "keep-alive", "x-accel-buffering": "no", "x-content-type-options": "nosniff" });
    res.write(": ping\n\n");
    req.raw.socket.setNoDelay(true);
    const close = () => {
      clearInterval(beat);
      away();
      res.end();
    };
    const beat = setInterval(() => (still() ? res.write(": ping\n\n") : close()), PING_MS);
    // A PC that stopped reading: nothing piles up here for it.
    const away = lights.connect(key, (m) => (res.writableLength > 64_000 ? res.destroy() : void res.write(`data: ${JSON.stringify(m)}\n\n`)), close);
    res.on("close", () => (clearInterval(beat), away()));
  };

  /* ── The laptop's own keyboard: how it is lit ── */

  const via = async (reply: FastifyReply, path: string, body: unknown) => {
    if (!agent) return reply.code(503).send({ error: "No server agent configured.", noAgent: true });
    try {
      const r = await agent.post(path, body);
      return r;
    } catch (e) {
      const status = e instanceof AgentError && e.status < 500 ? e.status : 502;
      return reply.code(status).send({ error: status < 500 ? (e as Error).message : "The server agent is not answering." });
    }
  };
  const HEX = { type: "string", pattern: "^#[0-9a-fA-F]{6}$" } as const;
  app.get("/api/keyboard", async (): Promise<KeyboardLights> => lights.laptopStatus());
  // For a page loaded before the live line existed.
  app.put<{ Body: LightPicture }>(
    "/api/keyboard/lights",
    {
      schema: {
        body: { type: "object", required: ["keys", "base"], additionalProperties: false, properties: { base: HEX, keys: { type: "object", maxProperties: 120, additionalProperties: HEX } } },
      },
    },
    async (req) => {
      lights.show("typing", "http", req.body);
      return { ok: true };
    },
  );
  app.delete("/api/keyboard/lights", async (_req, reply) => {
    lights.show("typing", "http", null);
    const r = await via(reply, "/keyboard/restore", {});
    if (!reply.sent) await lights.laptopChanged();
    return r;
  });
  const KIND = {
    schema: { body: { type: "object", required: ["kind"], additionalProperties: false, properties: { kind: { type: "string", enum: ["keys", "zones", "zones-basic"] } } } },
  } as const;
  app.post<{ Body: { kind: string } }>("/api/keyboard/test", KIND, (req, reply) => via(reply, "/keyboard/test", req.body));
  app.post<{ Body: { kind: string } }>("/api/keyboard/kind", KIND, async (req, reply) => {
    const r = await via(reply, "/keyboard/kind", req.body);
    if (!reply.sent) await lights.laptopChanged();
    return r;
  });

  return { lights, scenes, listen };
}
export type LightLine = ReturnType<typeof registerLightRoutes>;

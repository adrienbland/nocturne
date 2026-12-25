import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import websocket from "@fastify/websocket";
import type Database from "better-sqlite3";
import Fastify from "fastify";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { AppConfig } from "./config.js";
import { squeezeAnswers } from "./lib/squeeze.js";
import { registerAuth } from "./routes/auth.js";
import { registerRoutes } from "./routes/index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Builds the Fastify app (no listen) so tests can use `app.inject`. */
export async function buildApp(config: AppConfig, db: Database.Database, opts: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ?? true, trustProxy: config.trustProxy as boolean /* or a hop count */, bodyLimit: 1_048_576, routerOptions: { maxParamLength: 500 } /* a bank names an account in 133 characters, the default stops at 100 */ });

  app.addHook("onSend", async (_req, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "no-referrer");
    if (!reply.hasHeader("X-Frame-Options")) reply.header("X-Frame-Options", "DENY");
  });

  squeezeAnswers(app);

  const origins = [config.appOrigin, "http://localhost:4201"].filter(Boolean);
  await app.register(cors, { origin: origins, credentials: true });

  await app.register(websocket, { options: { maxPayload: 1_000_000 } });
  registerAuth(app, config, db);
  await registerRoutes(app, config, db);

  // Serve the built web app (SPA) from the same origin when present.
  const webDist = config.webDist || resolve(__dirname, "../../web/dist");
  if (existsSync(webDist)) {
    await app.register(fastifyStatic, {
      root: webDist,
      wildcard: false,
      preCompressed: true,
      cacheControl: false,
      // The names of the built files change with what they hold; the others are asked again each time.
      setHeaders: (res, path) => void res.setHeader("cache-control", /[\\/]assets[\\/]/.test(path) ? "public, max-age=31536000, immutable" : "no-cache"),
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === "GET" && !req.url.startsWith("/api/")) return reply.sendFile("index.html");
      return reply.code(404).send({ error: "Not found." });
    });
  }

  return app;
}

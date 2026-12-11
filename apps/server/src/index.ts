import cors from "@fastify/cors";
import "dotenv/config";
import Fastify from "fastify";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db/database.js";
import { registerRoutes } from "./routes/index.js";

async function start() {
  const config = loadConfig();
  const db = openDatabase(config.dataDir);
  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: process.env.APP_ORIGIN ? [process.env.APP_ORIGIN, "http://localhost:4201"] : true,
  });

  await registerRoutes(app, config, db);

  const shutdown = async () => {
    await app.close();
    db.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  try {
    await app.listen({ port: config.port, host: config.host });
  } catch (err) {
    app.log.error(err);
    db.close();
    process.exit(1);
  }
}

start();

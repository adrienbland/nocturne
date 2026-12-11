import Fastify from "fastify";
import { loadConfig } from "./config.js";
import { registerRoutes } from "./routes/index.js";

async function start() {
  const config = loadConfig();
  const app = Fastify({ logger: true });

  await registerRoutes(app, config);

  try {
    await app.listen({ port: config.port, host: config.host });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();

import { loadConfig } from "./config.js";
import { openDatabase } from "./db/database.js";
import { buildApp } from "./app.js";
import { PASSWORD_HASH_RE } from "./lib/password.js";

async function start() {
  const config = loadConfig();
  if (!config.passwordHash && !config.authDisabled) {
    console.error(
      "[nocturne] AUTH_PASSWORD_HASH is not set. Run `pnpm --filter @nocturne/server hash-password` and put the result in .env " +
        "(or AUTH_DISABLED=true for local development only)."
    );
    process.exit(1);
  }

  if (config.passwordHash && !PASSWORD_HASH_RE.test(config.passwordHash.trim())) {
    console.error(
      "[nocturne] AUTH_PASSWORD_HASH is malformed (expected scrypt:<salt>:<hash>). If it contained a dollar sign, Docker Compose " +
        "truncated it: regenerate it with `pnpm --filter @nocturne/server hash-password`."
    );
    process.exit(1);
  }

  const db = openDatabase(config.dataDir);
  const app = await buildApp(config, db);
  if (config.authDisabled) app.log.warn("AUTH_DISABLED=true: the API is open. Development only.");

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

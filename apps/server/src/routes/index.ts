import { registerRevisionRoutes } from "./revision.js";
import { registerCodeRoutes } from "./code.js";
import { registerHostRoutes } from "./host.js";
import { registerOpsRoutes } from "./ops.js";
import { registerDesktopRoutes } from "./desktop.js";
import { ConnectionStore } from "../services/connections.js";
import { Discord } from "../services/discord.js";
import { startNotifier } from "../services/notifier.js";
import { backup } from "../services/backup.js";
import type Database from "better-sqlite3";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import { registerBossRoutes } from "./bosses.js";
import { registerContractRoutes } from "./contracts.js";
import { registerDayRoutes } from "./day.js";
import { registerDeadlineRoutes } from "./deadlines.js";
import { registerFocusRoutes } from "./focus.js";
import { registerHabitRoutes } from "./habits.js";
import { registerExamRoutes } from "./exams.js";
import { registerLibraryRoutes } from "./library.js";
import { registerMailRoutes } from "./mail.js";
import { registerMoodleRoutes } from "./moodle.js";
import { registerRpgRoutes } from "./rpg.js";
import { registerScratchpadRoutes } from "./scratchpad.js";
import { registerTodayRoutes } from "./today.js";

/**
 * Route Registry
 * - Phase 1 (active): /api/health, /api/auth, /api/rpg, /api/contracts, /api/deadlines, /api/bosses, /api/habits,
 *   /api/focus, /api/day, /api/scratchpad, /api/today, /api/library, /api/exams, /api/timeline, /api/mail
 * - Phase 2 (planned): /api/vault, /api/ai, /api/discord
 * - Phase 3 (planned): /api/git, /api/terminal, /api/files, /api/pterodactyl, /api/telemetry, /api/portals
 */
export async function registerRoutes(app: FastifyInstance, config: AppConfig, db: Database.Database) {
  app.get("/api/health", async () => ({
    status: "ok",
    service: "nocturne-server",
    version: "0.1.0",
    integrations: {
      vaultConfigured: Boolean(config.vaultPath),
      libraryConfigured: Boolean(config.coursesPath),
      previewConfigured: Boolean(config.gotenbergUrl),
      devProjectsConfigured: Boolean(config.devProjectsPath),
      aiGatewayConfigured: Boolean(config.aiGatewayUrl),
      ollamaConfigured: Boolean(config.ollamaUrl),
      pterodactylConfigured: Boolean(config.pterodactylUrl),
      remoteDesktopConfigured: Boolean(config.remoteDesktopUrl),
      mailConfigured: Boolean(config.mail.user && config.mail.password),
      discordConfigured: Boolean(config.discordWebhookUrl),
    },
    desktopDownloadUrl: config.desktopDownloadUrl || null,
  }));

  registerRpgRoutes(app, db);
  registerContractRoutes(app, db);
  registerDeadlineRoutes(app, db);
  registerBossRoutes(app, db);
  registerHabitRoutes(app, db);
  registerFocusRoutes(app, db);
  registerDayRoutes(app, db);
  registerScratchpadRoutes(app, db);
  registerTodayRoutes(app, db);
  registerExamRoutes(app, db);
  const library = registerLibraryRoutes(app, config, db);
  registerMailRoutes(app, config, db, library.index);
  const revision = registerRevisionRoutes(app, config, db, library.index);
  registerMoodleRoutes(app, config, db, library.index, revision.prepare);
  registerCodeRoutes(app, config, db, library.dataDir);
  const connections = new ConnectionStore(db, library.dataDir, process.env);
  const discord = new Discord(connections);
  const host = registerHostRoutes(app, config, db, discord);
  if (process.env.NODE_ENV !== "test") {
    const nightly = config.backupPath
      ? async () => {
          const b = await backup(db, library.dataDir, config.backupPath);
          return `${(b.size / 1e6).toFixed(1)} Mo, ${b.removed} ancienne(s) supprimée(s).`;
        }
      : undefined;
    const n = startNotifier(db, discord, host.agent, (msg, err) => app.log.warn({ err: String(err) }, msg), nightly);
    app.addHook("onClose", async () => n.stop());
  }
  registerOpsRoutes(app, config, db, connections, discord);
  registerDesktopRoutes(app, config, db);
}

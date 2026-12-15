import { registerRevisionRoutes } from "./revision.js";
import { registerCodeRoutes } from "./code.js";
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
}

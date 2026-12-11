import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";

/**
 * Route Registry (Skeleton)
 * Each domain module will be mounted here as phases are implemented:
 * - Phase 1: /api/rpg, /api/contracts, /api/deadlines, /api/bosses, /api/habits
 * - Phase 2: /api/vault (notes, auto-wikilinks, /graph), /api/ai, /api/discord
 * - Phase 3: /api/git (commits, forks, diffs, graph), /api/terminal (ws),
 *            /api/files, /api/pterodactyl, /api/telemetry, /api/portals
 */
export async function registerRoutes(app: FastifyInstance, config: AppConfig) {
  app.get("/api/health", async () => ({
    status: "ok",
    service: "nocturne-server",
    version: "0.1.0",
    integrations: {
      vaultConfigured: Boolean(config.vaultPath),
      devProjectsConfigured: Boolean(config.devProjectsPath),
      aiGatewayConfigured: Boolean(config.aiGatewayUrl),
      ollamaConfigured: Boolean(config.ollamaUrl),
      pterodactylConfigured: Boolean(config.pterodactylUrl),
      remoteDesktopConfigured: Boolean(config.remoteDesktopUrl),
    },
  }));
}

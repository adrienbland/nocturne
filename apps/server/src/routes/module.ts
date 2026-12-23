import type Database from "better-sqlite3";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AppConfig } from "../config.js";
import type { Agent } from "../services/agent.js";
import type { Chat } from "../services/ai.js";
import type { ConnectionStore } from "../services/connections.js";
import type { Discord } from "../services/discord.js";
import type { EventBus } from "../services/events.js";

/** What every area of the hub receives. */
export interface Hub {
  app: FastifyInstance;
  config: AppConfig;
  db: Database.Database;
  bus: EventBus;
  /** The host agent (Git, Docker, files); null when it is not configured. */
  agent: Agent | null;
  /** The chat model (gateway, then local); null when there is none. */
  chat: Chat | null;
  discord: Discord;
  connections: ConnectionStore;
  dataDir: string;
  /** Sends the 403 and returns true when the admin mode is closed. */
  needAdmin(req: FastifyRequest, reply: FastifyReply): boolean;
  /** For an answer that only leaves something out. */
  isAdmin(req: FastifyRequest): boolean;
  /** Writes to the audit log. */
  audit(ip: string | undefined, action: string, detail?: string): void;
  /** Runs every `minutes` while the server is up (never in tests); failures are logged. */
  every(minutes: number, name: string, run: () => Promise<void> | void): void;
}

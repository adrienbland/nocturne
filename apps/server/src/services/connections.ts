import type Database from "better-sqlite3";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { secretKey } from "./sso.js";

/**
 * Keys pasted in Settings (Discord webhooks, Pterodactyl), kept encrypted in the database.
 * What .env sets is the fallback; the app never sends a key back, only whether it is set.
 */

export const DISCORD_CHANNELS = ["default", "deadlines", "git", "homelab", "rpg"] as const;
export type DiscordChannel = (typeof DISCORD_CHANNELS)[number];
export interface Connections {
  discord: Partial<Record<DiscordChannel, string>>;
  pterodactyl: { url?: string; key?: string };
  /** The bot of the user's own Discord server. */
  bot?: string;
}

const KEY = "connections";

export class ConnectionStore {
  constructor(
    private db: Database.Database,
    private dataDir: string,
    private env: Record<string, string | undefined> = {},
  ) {}

  private read(): Connections {
    const row = this.db.prepare("SELECT value FROM app_state WHERE key = ?").get(KEY) as { value: string } | undefined;
    if (!row) return { discord: {}, pterodactyl: {} };
    try {
      const [iv, tag, enc] = row.value.split(".").map((x) => Buffer.from(x, "base64"));
      const d = createDecipheriv("aes-256-gcm", secretKey(this.dataDir), iv!);
      d.setAuthTag(tag!);
      return JSON.parse(Buffer.concat([d.update(enc!), d.final()]).toString("utf8")) as Connections;
    } catch {
      return { discord: {}, pterodactyl: {} };
    }
  }
  private write(c: Connections) {
    const iv = randomBytes(12);
    const ci = createCipheriv("aes-256-gcm", secretKey(this.dataDir), iv);
    const enc = Buffer.concat([ci.update(JSON.stringify(c), "utf8"), ci.final()]);
    this.db
      .prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)")
      .run(KEY, [iv, ci.getAuthTag(), enc].map((b) => b.toString("base64")).join("."));
  }

  /** The effective values: what was pasted, else .env. */
  get(): Connections {
    const c = this.read();
    const e = this.env;
    const discord: Connections["discord"] = {};
    for (const ch of DISCORD_CHANNELS) {
      const v = c.discord[ch] ?? e[`DISCORD_WEBHOOK_${ch.toUpperCase()}`] ?? (ch === "default" ? e.DISCORD_WEBHOOK_URL : undefined);
      if (v) discord[ch] = v;
    }
    return {
      bot: c.bot ?? e.DISCORD_BOT_TOKEN ?? undefined,
      discord,
      pterodactyl: { url: c.pterodactyl.url ?? e.PTERODACTYL_URL ?? undefined, key: c.pterodactyl.key ?? e.PTERODACTYL_API_KEY ?? undefined },
    };
  }

  /** What Settings shows: set or not, never the values (a URL's host only). */
  status() {
    const c = this.get();
    return {
      discord: Object.fromEntries(DISCORD_CHANNELS.map((ch) => [ch, !!c.discord[ch]])) as Record<DiscordChannel, boolean>,
      pterodactyl: { url: c.pterodactyl.url || null, key: !!c.pterodactyl.key },
    };
  }

  /** null clears a value; undefined leaves it. */
  set(patch: { discord?: Partial<Record<DiscordChannel, string | null>>; pterodactyl?: { url?: string | null; key?: string | null }; bot?: string | null }) {
    const c = this.read();
    if (patch.bot === null) delete c.bot;
    else if (patch.bot !== undefined) c.bot = patch.bot;
    for (const [ch, v] of Object.entries(patch.discord ?? {})) {
      if (v === null) delete c.discord[ch as DiscordChannel];
      else if (v !== undefined) c.discord[ch as DiscordChannel] = v;
    }
    for (const k of ["url", "key"] as const) {
      const v = patch.pterodactyl?.[k];
      if (v === null) delete c.pterodactyl[k];
      else if (v !== undefined) c.pterodactyl[k] = v;
    }
    this.write(c);
  }
}

export const isDiscordWebhook = (u: string) => /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(u);

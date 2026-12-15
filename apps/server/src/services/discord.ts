import type { ConnectionStore, DiscordChannel } from "./connections.js";

/**
 * Nocturne's Discord hub: embeds by channel (deadlines, git, homelab, rpg), each falling back to
 * the default webhook. Failures are logged by the caller, never thrown at the user.
 */

export const COLORS = { crimson: 0xd7263d, sage: 0x4fa884, ember: 0xee8a3a, ivory: 0xefe9dc } as const;

export interface Embed {
  title: string;
  description?: string;
  color?: number;
  url?: string;
  fields?: { name: string; value: string; inline?: boolean }[];
}

export class Discord {
  constructor(private store: ConnectionStore) {}

  configured(ch: DiscordChannel) {
    const d = this.store.get().discord;
    return !!(d[ch] ?? d.default);
  }

  async send(ch: DiscordChannel, embed: Embed) {
    const d = this.store.get().discord;
    const url = d[ch] ?? d.default;
    if (!url) return false;
    const res = await fetch(`${url}?wait=false`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: "Nocturne",
        allowed_mentions: { parse: [] },
        embeds: [{ ...embed, color: embed.color ?? COLORS.crimson, timestamp: new Date().toISOString() }],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`discord ${res.status}`);
    return true;
  }
}

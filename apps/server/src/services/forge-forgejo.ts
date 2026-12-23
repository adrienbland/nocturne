import type Database from "better-sqlite3";
import type { ForgejoStatus } from "@nocturne/shared";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getState } from "../lib/state.js";
import type { Agent } from "./agent.js";
import { secretKey } from "./sso.js";

/**
 * The self-hosted Forgejo. Its token is kept like the other connections (services/connections.ts):
 * encrypted in the database, never sent back. The agent, on the machine itself, makes the calls and
 * the pushes: it receives the token with each request and keeps nothing.
 */

const KEY = "forge.forgejo";
interface Account {
  url: string;
  token: string;
  login: string;
}

export class Forgejo {
  constructor(
    private db: Database.Database,
    private dataDir: string,
    private agent: Agent | null,
  ) {}

  private read(): Account | null {
    const v = getState<string | null>(this.db, KEY, null);
    if (!v) return null;
    try {
      const [iv, tag, enc] = v.split(".").map((x) => Buffer.from(x, "base64"));
      const d = createDecipheriv("aes-256-gcm", secretKey(this.dataDir), iv!);
      d.setAuthTag(tag!);
      return JSON.parse(Buffer.concat([d.update(enc!), d.final()]).toString("utf8")) as Account;
    } catch {
      return null;
    }
  }
  status(): ForgejoStatus {
    const a = this.read();
    return { url: a?.url ?? null, token: Boolean(a), login: a?.login ?? null };
  }
  /** Tried first: a wrong address or token is never kept. Without a new token, the one in place is used. */
  async connect(url: string, token?: string): Promise<ForgejoStatus> {
    const clean = url.trim().replace(/\/+$/, "");
    const had = this.read();
    // The token in place only goes where it already went.
    const use = token?.trim() || (had?.url === clean ? had.token : "");
    if (!use) throw Object.assign(new Error("Il faut aussi un jeton."), { status: 400 });
    const { login } = await this.agent!.post<{ login: string }>("/forge/forgejo", { op: "test", url: clean, token: use });
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", secretKey(this.dataDir), iv);
    const enc = Buffer.concat([c.update(JSON.stringify({ url: clean, token: use, login } satisfies Account), "utf8"), c.final()]);
    this.db
      .prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)")
      .run(KEY, JSON.stringify([iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".")));
    return this.status();
  }
  forget() {
    this.db.prepare("DELETE FROM app_state WHERE key = ?").run(KEY);
  }
  ask<T>(op: string, o: object = {}): Promise<T> {
    const a = this.read();
    if (!a) throw Object.assign(new Error("Forgejo n'est pas encore connecté."), { status: 409 });
    return this.agent!.post<T>("/forge/forgejo", { ...o, op, url: a.url, token: a.token });
  }
}

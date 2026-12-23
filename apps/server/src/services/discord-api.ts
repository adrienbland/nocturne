import WebSocket from "ws";

/** Discord as a bot: the few REST calls Nocturne needs, one after the other, and the gateway that brings the commands in. */

export class DiscordError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
  ) {
    super(message);
  }
}
export interface Interaction {
  id: string;
  token: string;
  /** 2 a command, 3 a button, 4 a word being typed. */
  type: number;
  guild_id?: string;
  member?: { user: { id: string } };
  user?: { id: string };
  data?: { name?: string; custom_id?: string; options?: { name: string; value?: string | number; focused?: boolean }[] };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class DiscordApi {
  private chain: Promise<unknown> = Promise.resolve();
  constructor(
    private token: string,
    private base = "https://discord.com/api/v10",
    private f: typeof fetch = fetch,
  ) {}

  /** In turn, so the limits are met once and waited for once. */
  call<T>(method: string, path: string, body?: unknown, file?: { name: string; data: Buffer }): Promise<T> {
    const mine = this.chain.then(() => this.send<T>(method, path, body, file));
    this.chain = mine.catch(() => undefined);
    return mine;
  }
  /** Answers to a command must leave within three seconds: they do not queue. */
  now = <T>(method: string, path: string, body?: unknown, file?: { name: string; data: Buffer }) => this.send<T>(method, path, body, file);

  private async send<T>(method: string, path: string, body?: unknown, file?: { name: string; data: Buffer }): Promise<T> {
    for (let i = 0; ; i++) {
      let payload: BodyInit | undefined;
      const headers: Record<string, string> = { authorization: `Bot ${this.token}`, "user-agent": "DiscordBot (https://github.com, 1)" };
      if (file) {
        const form = new FormData();
        form.set("payload_json", JSON.stringify(body ?? {}));
        form.set("files[0]", new Blob([new Uint8Array(file.data)]), file.name);
        payload = form;
      } else if (body !== undefined) {
        payload = JSON.stringify(body);
        headers["content-type"] = "application/json";
      }
      const r = await this.f(this.base + path, { method, headers, body: payload, signal: AbortSignal.timeout(30_000) });
      if (r.status === 429 && i < 3) {
        const j = (await r.json().catch(() => ({}))) as { retry_after?: number };
        await wait(Math.min(60, j.retry_after ?? 2) * 1000 + 100);
        continue;
      }
      if (r.status >= 500 && i < 2) {
        await r.body?.cancel();
        await wait(1500 * (i + 1));
        continue;
      }
      const j = r.status === 204 ? null : ((await r.json().catch(() => null)) as (T & { message?: string; code?: number }) | null);
      if (!r.ok) throw new DiscordError(j?.message ?? `discord ${r.status}`, r.status, j?.code);
      return j as T;
    }
  }
}

/** Codes after which trying again changes nothing: bad token, refused intents. */
const FATAL = new Set([4004, 4010, 4011, 4012, 4013, 4014]);

/** The open line to Discord. No message is read: only what is asked of the bot arrives (intent GUILDS). */
export class Gateway {
  private ws: WebSocket | null = null;
  private beat: NodeJS.Timeout | null = null;
  private again: NodeJS.Timeout | null = null;
  private seq: number | null = null;
  private heard = true;
  private tries = 0;
  private closed = false;
  state: "off" | "connecting" | "on" | "refused" = "off";

  constructor(
    private token: string,
    private url: string,
    private on: (i: Interaction) => void,
    private log: (msg: string) => void,
  ) {}

  open() {
    if (this.closed) return;
    this.state = "connecting";
    this.seq = null;
    this.heard = true;
    const ws = (this.ws = new WebSocket(`${this.url}/?v=10&encoding=json`));
    const send = (op: number, d: unknown) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ op, d }));
    ws.on("message", (raw) => {
      const m = JSON.parse(String(raw)) as { op: number; s: number | null; t: string | null; d: unknown };
      if (m.s !== null) this.seq = m.s;
      if (m.op === 10) {
        const every = (m.d as { heartbeat_interval: number }).heartbeat_interval;
        this.stopBeat();
        this.beat = setInterval(() => {
          // No answer to the last one: the line is dead even if it looks open.
          if (!this.heard) return ws.terminate();
          this.heard = false;
          send(1, this.seq);
        }, every);
        this.beat.unref();
        send(2, { token: this.token, intents: 1, properties: { os: "linux", browser: "nocturne", device: "nocturne" }, presence: { status: "online", since: null, afk: false, activities: [{ name: "le serveur", type: 3 }] } });
      } else if (m.op === 11) this.heard = true;
      else if (m.op === 1) send(1, this.seq);
      else if (m.op === 7 || m.op === 9) ws.close(4000);
      else if (m.op === 0 && m.t === "READY") (this.state = "on"), (this.tries = 0);
      else if (m.op === 0 && m.t === "INTERACTION_CREATE") this.on(m.d as Interaction);
    });
    ws.on("error", (e) => this.log(`discord gateway: ${e.message}`));
    ws.on("close", (code) => {
      this.stopBeat();
      if (this.closed || this.ws !== ws) return;
      if (FATAL.has(code)) {
        this.state = "refused";
        return this.log(`discord gateway closed for good (${code})`);
      }
      this.state = "connecting";
      this.again = setTimeout(() => this.open(), Math.min(300_000, 2000 * 2 ** this.tries++));
      this.again.unref();
    });
  }
  private stopBeat() {
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
  }
  close() {
    this.closed = true;
    this.state = "off";
    this.stopBeat();
    if (this.again) clearTimeout(this.again);
    this.ws?.close(1000);
  }
}

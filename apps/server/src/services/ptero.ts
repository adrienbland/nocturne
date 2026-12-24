import type { GameBackup, GameKind, GameSchedule, GameTask } from "@nocturne/shared";
import type { ConnectionStore } from "./connections.js";

/** The Pterodactyl panel's client API, with the key of the panel account. */
export class PteroError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export type Signal = "start" | "stop" | "restart" | "kill";
export interface PteroServer {
  id: string;
  name: string;
  description: string;
  limits: { memory: number; disk: number; cpu: number };
  address: { ip: string; port: number } | null;
  /** Every port given to it: the one that answers questions is often not the first. */
  ports: number[];
  kind: GameKind;
}
export interface PteroState {
  state: string;
  uptime: number;
  cpu: number;
  memory: number;
  disk: number;
}

const KINDS: [GameKind, RegExp][] = [
  ["palworld", /palserver|palworld|2394010/i],
  ["ark", /shootergameserver|arkascended|376030|2430930/i],
  ["valheim", /valheim|896660/i],
  ["terraria", /terraria|tshock/i],
  ["rust", /rustdedicated|258550/i],
  ["satisfactory", /factoryserver|1690800/i],
  ["minecraft", /\bjava\b|\.jar|yolks:java|minecraft|bedrock_server/i],
];
/** The game, from how the panel starts it. */
export const kindOf = (...clues: (string | undefined)[]): GameKind => KINDS.find(([, re]) => re.test(clues.join(" ")))?.[0] ?? "other";

const FIVE = ["minute", "hour", "day_of_month", "month", "day_of_week"] as const;
type Cron = Record<(typeof FIVE)[number], string>;
/** The panel counts from Sunday, 0; the page from Monday, 1. */
export const cronDays = (dow: string) => (dow === "*" ? "1234567" : /^[0-7](,[0-7])*$/.test(dow) ? [...new Set(dow.split(",").map((d) => (Number(d) % 7 === 0 ? 7 : Number(d) % 7)))].sort().join("") : "");
export function readCron(c: Cron): Pick<GameSchedule, "at" | "days" | "cron"> {
  const days = c.day_of_month === "*" && c.month === "*" ? cronDays(c.day_of_week) : "";
  const daily = days && /^\d{1,2}$/.test(c.minute) && /^\d{1,2}$/.test(c.hour);
  return { at: daily ? `${c.hour.padStart(2, "0")}:${c.minute.padStart(2, "0")}` : null, days: days || "", cron: FIVE.map((k) => c[k]).join(" ") };
}
const q = encodeURIComponent;

export class Ptero {
  constructor(
    private store: ConnectionStore,
    private f: typeof fetch = fetch,
  ) {}

  configured() {
    const p = this.store.get().pterodactyl;
    return !!(p.url && p.key);
  }
  /** The panel's own address: its websocket only answers pages that come from it. */
  origin = () => this.store.get().pterodactyl.url!;

  private async send(path: string, init: RequestInit = {}): Promise<Response> {
    const p = this.store.get().pterodactyl;
    if (!p.url || !p.key) throw new PteroError("Pterodactyl is not connected.", 503);
    const r = await this.f(`${p.url}/api/client${path}`, {
      ...init,
      headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${p.key}`, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(15_000),
    });
    if (r.ok) return r;
    const data = (await r.json().catch(() => ({}))) as { errors?: { detail?: string }[] };
    throw new PteroError(data.errors?.[0]?.detail ?? `Pterodactyl ${r.status}`, r.status === 401 || r.status === 403 ? 400 : r.status === 404 || r.status === 409 || r.status === 429 ? r.status : 502);
  }
  async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const r = await this.send(path, init);
    return (r.status === 204 ? {} : await r.json().catch(() => ({}))) as T;
  }
  private post = <T>(path: string, body: unknown = {}) => this.call<T>(path, { method: "POST", body: JSON.stringify(body) });

  async servers(): Promise<PteroServer[]> {
    const list = await this.call<{
      data: {
        attributes: {
          identifier: string;
          name: string;
          description: string;
          limits: PteroServer["limits"];
          invocation?: string;
          docker_image?: string;
          relationships?: {
            allocations?: { data: { attributes: { ip: string; ip_alias?: string | null; port: number; is_default: boolean } }[] };
            variables?: { data: { attributes: { env_variable: string; server_value: string | null } }[] };
          };
        };
      }[];
    }>("?per_page=50");
    return list.data.map(({ attributes: a }) => {
      const al = a.relationships?.allocations?.data.map((x) => x.attributes) ?? [];
      const d = al.find((x) => x.is_default) ?? al[0];
      const vars = a.relationships?.variables?.data.map((v) => v.attributes) ?? [];
      const app = vars.find((v) => v.env_variable === "SRCDS_APPID")?.server_value ?? "";
      return {
        id: a.identifier,
        name: a.name,
        description: a.description,
        limits: a.limits,
        address: d ? { ip: d.ip_alias || d.ip, port: d.port } : null,
        ports: [...new Set([...(d ? [d.port] : []), ...al.map((x) => x.port)])],
        kind: kindOf(a.invocation, a.docker_image, app),
      };
    });
  }

  async state(id: string): Promise<PteroState> {
    const { attributes: a } = await this.call<{ attributes: { current_state: string; resources: { uptime: number; cpu_absolute: number; memory_bytes: number; disk_bytes: number } } }>(`/servers/${id}/resources`);
    return { state: a.current_state, uptime: a.resources.uptime, cpu: a.resources.cpu_absolute, memory: a.resources.memory_bytes, disk: a.resources.disk_bytes };
  }
  power = (id: string, signal: Signal) => this.post(`/servers/${id}/power`, { signal });
  command = (id: string, command: string) => this.post(`/servers/${id}/command`, { command });
  socket = async (id: string) => (await this.call<{ data: { token: string; socket: string } }>(`/servers/${id}/websocket`)).data;

  /* ── Copies of the world ── */

  /** The world and its settings, kept by the panel; the oldest goes when the server is full of them. */
  async backup(id: string, name?: string) {
    const list = await this.backups(id);
    if (list.limit === 0) throw new PteroError("Le panneau n'autorise aucune sauvegarde pour ce serveur : change « Backup Limit » dans Pterodactyl.", 409);
    if (list.items.length >= list.limit) {
      // A copy that failed goes before any good one.
      const old = list.items.filter((b) => !b.locked && b.ok !== null).sort((a, b) => Number(a.ok) - Number(b.ok) || a.at.localeCompare(b.at))[0];
      if (!old) throw new PteroError("Pas de place : les sauvegardes de ce serveur sont verrouillées ou encore en cours.", 409);
      await this.removeBackup(id, old.id);
    }
    await this.post(`/servers/${id}/backups`, name ? { name } : {});
  }
  async backups(id: string): Promise<{ limit: number; items: GameBackup[] }> {
    const [s, b] = await Promise.all([
      this.call<{ attributes: { feature_limits: { backups: number } } }>(`/servers/${id}`),
      this.call<{ data: { attributes: { uuid: string; name: string; bytes: number; is_locked: boolean; is_successful: boolean; created_at: string; completed_at: string | null } }[] }>(`/servers/${id}/backups`),
    ]);
    return {
      limit: s.attributes.feature_limits.backups,
      items: b.data.map(({ attributes: a }) => ({ id: a.uuid, name: a.name, bytes: a.bytes, locked: a.is_locked, ok: a.completed_at === null ? null : a.is_successful, at: a.created_at })),
    };
  }
  removeBackup = (id: string, b: string) => this.call(`/servers/${id}/backups/${b}`, { method: "DELETE" });
  lockBackup = (id: string, b: string) => this.post(`/servers/${id}/backups/${b}/lock`);
  /** Everything the server has is replaced by the copy. */
  restoreBackup = (id: string, b: string) => this.post(`/servers/${id}/backups/${b}/restore`, { truncate: true });
  backupUrl = async (id: string, b: string) => (await this.call<{ attributes: { url: string } }>(`/servers/${id}/backups/${b}/download`)).attributes.url;

  /* ── Files ── */

  read = async (id: string, path: string) => (await this.send(`/servers/${id}/files/contents?file=${q(path)}`)).text();
  write = (id: string, path: string, text: string) => this.call(`/servers/${id}/files/write?file=${q(path)}`, { method: "POST", body: text, headers: { "content-type": "text/plain" } });

  /* ── Hours ── */

  async schedules(id: string): Promise<GameSchedule[]> {
    const r = await this.call<{
      data: { attributes: { id: number; name: string; cron: Cron; is_active: boolean; next_run_at: string | null; relationships?: { tasks?: { data: { attributes: { action: string; payload: string; sequence_id: number } }[] } } } }[];
    }>(`/servers/${id}/schedules`);
    return r.data.map(({ attributes: a }) => ({
      id: a.id,
      name: a.name,
      active: a.is_active,
      ...readCron(a.cron),
      tasks: (a.relationships?.tasks?.data ?? []).map((t) => t.attributes).sort((x, y) => x.sequence_id - y.sequence_id).map((t) => ({ action: t.action, payload: t.payload })),
      next: a.next_run_at,
    }));
  }
  async addSchedule(id: string, o: { name: string; at: string; days: string; task: GameTask; command?: string; copy?: boolean }) {
    const [hour, minute] = o.at.split(":").map(Number);
    const made = await this.post<{ attributes: { id: number } }>(`/servers/${id}/schedules`, {
      name: o.name,
      minute: String(minute),
      hour: String(hour),
      day_of_month: "*",
      month: "*",
      day_of_week: o.days === "1234567" ? "*" : [...o.days].map((d) => Number(d) % 7).join(","),
      is_active: true,
      // Nothing to stop, to warn or to restart when it is off.
      only_when_online: o.task !== "start" && o.task !== "backup",
    });
    const s = made.attributes.id;
    const steps: { action: string; payload: string; time_offset: number }[] = [];
    if (o.copy && (o.task === "restart" || o.task === "stop")) steps.push({ action: "backup", payload: "", time_offset: 0 });
    if (o.task === "backup") steps.push({ action: "backup", payload: "", time_offset: 0 });
    else if (o.task === "command") steps.push({ action: "command", payload: o.command ?? "", time_offset: 0 });
    // The copy is given a quarter of an hour, the longest the panel allows.
    else steps.push({ action: "power", payload: o.task, time_offset: steps.length ? 900 : 0 });
    try {
      for (const t of steps) await this.post(`/servers/${id}/schedules/${s}/tasks`, { ...t, continue_on_failure: false });
    } catch (e) {
      // An hour without anything to do would only be noise in the panel.
      await this.removeSchedule(id, s).catch(() => undefined);
      throw e;
    }
  }
  async toggleSchedule(id: string, s: number, active: boolean) {
    const { attributes: a } = await this.call<{ attributes: { name: string; cron: Cron; only_when_online: boolean } }>(`/servers/${id}/schedules/${s}`);
    await this.post(`/servers/${id}/schedules/${s}`, { name: a.name, ...a.cron, is_active: active, only_when_online: a.only_when_online });
  }
  removeSchedule = (id: string, s: number) => this.call(`/servers/${id}/schedules/${s}`, { method: "DELETE" });
}

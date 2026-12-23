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
}

export class Ptero {
  constructor(
    private store: ConnectionStore,
    private f: typeof fetch = fetch,
  ) {}

  configured() {
    const p = this.store.get().pterodactyl;
    return !!(p.url && p.key);
  }

  async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const p = this.store.get().pterodactyl;
    if (!p.url || !p.key) throw new PteroError("Pterodactyl is not connected.", 503);
    const r = await this.f(`${p.url}/api/client${path}`, {
      ...init,
      headers: { accept: "application/json", "content-type": "application/json", authorization: `Bearer ${p.key}`, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(15_000),
    });
    if (r.status === 204) return {} as T;
    const data = (await r.json().catch(() => ({}))) as T & { errors?: { detail?: string }[] };
    if (!r.ok) throw new PteroError(data.errors?.[0]?.detail ?? `Pterodactyl ${r.status}`, r.status === 401 || r.status === 403 ? 400 : 502);
    return data;
  }

  async servers(): Promise<PteroServer[]> {
    const list = await this.call<{
      data: {
        attributes: {
          identifier: string;
          name: string;
          description: string;
          limits: PteroServer["limits"];
          relationships?: { allocations?: { data: { attributes: { ip: string; port: number; is_default: boolean } }[] } };
        };
      }[];
    }>("?per_page=50");
    return list.data.map(({ attributes: a }) => {
      const al = a.relationships?.allocations?.data.map((x) => x.attributes) ?? [];
      const d = al.find((x) => x.is_default) ?? al[0];
      return { id: a.identifier, name: a.name, description: a.description, limits: a.limits, address: d ? { ip: d.ip, port: d.port } : null };
    });
  }

  async state(id: string) {
    const r = await this.call<{ attributes: { current_state: string; resources: { uptime: number } } }>(`/servers/${id}/resources`);
    return { state: r.attributes.current_state, uptime: r.attributes.resources.uptime };
  }
  power = (id: string, signal: Signal) => this.call(`/servers/${id}/power`, { method: "POST", body: JSON.stringify({ signal }) });
  /** The world and its settings, kept by the panel; the oldest goes when the server is full of them. */
  async backup(id: string) {
    const list = await this.backups(id);
    if (list.limit === 0) throw new PteroError("Le panneau n'autorise aucune sauvegarde pour ce serveur : change « Backup Limit » dans Pterodactyl.", 409);
    if (list.items.length >= list.limit) {
      // A copy that failed goes before any good one.
      const old = list.items.filter((b) => !b.locked && b.ok !== null).sort((a, b) => Number(a.ok) - Number(b.ok) || a.at.localeCompare(b.at))[0];
      if (!old) throw new PteroError("Pas de place : les sauvegardes de ce serveur sont verrouillées ou encore en cours.", 409);
      await this.call(`/servers/${id}/backups/${old.id}`, { method: "DELETE" });
    }
    await this.call(`/servers/${id}/backups`, { method: "POST", body: "{}" });
  }
  async backups(id: string) {
    const [s, b] = await Promise.all([
      this.call<{ attributes: { feature_limits: { backups: number } } }>(`/servers/${id}`),
      this.call<{ data: { attributes: { uuid: string; name: string; bytes: number; is_locked: boolean; is_successful: boolean; created_at: string; completed_at: string | null } }[] }>(`/servers/${id}/backups`),
    ]);
    return {
      limit: s.attributes.feature_limits.backups,
      items: b.data.map(({ attributes: a }) => ({ id: a.uuid, name: a.name, bytes: a.bytes, locked: a.is_locked, ok: a.completed_at === null ? null : a.is_successful, at: a.created_at })),
    };
  }
  command = (id: string, command: string) => this.call(`/servers/${id}/command`, { method: "POST", body: JSON.stringify({ command }) });
}

import type { AppConfig } from "../config.js";

/** Talks to the host agent (Git, GitHub, files, terminal, pulse) with the shared token. */

export class AgentError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export interface Agent {
  get<T>(path: string, q?: Record<string, string | undefined>): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  raw(path: string, q: Record<string, string | undefined>, init?: RequestInit & { duplex?: "half" }): Promise<Response>;
  wsUrl(path: string, q: Record<string, string | number>): string;
  token: string;
}

export function agentClient(config: AppConfig, f: typeof fetch = fetch): Agent | null {
  if (!config.agentUrl || !config.agentToken) return null;
  const base = config.agentUrl.replace(/\/$/, "");
  const auth = { authorization: `Bearer ${config.agentToken}` };
  const url = (path: string, q: Record<string, string | number | undefined> = {}) => {
    const u = new URL(base + path);
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") u.searchParams.set(k, String(v));
    return u.toString();
  };
  const json = async <T>(r: Response): Promise<T> => {
    const data = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) throw new AgentError(data.error ?? `agent ${r.status}`, r.status);
    return data as T;
  };
  return {
    token: config.agentToken,
    get: async (path, q) => json(await f(url(path, q), { headers: auth, signal: AbortSignal.timeout(120_000) })),
    post: async (path, body) =>
      json(
        await f(url(path), {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(660_000),
        }),
      ),
    raw: (path, q, init = {}) => f(url(path, q), { ...init, headers: { ...auth, ...(init.headers ?? {}) } }),
    wsUrl: (path, q) => url(path, q).replace(/^http/, "ws"),
  };
}

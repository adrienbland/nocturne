import { forget, take } from "./ahead";

/** Thin fetch wrapper: JSON in/out, cookie session, typed errors. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
  }
}

export const UNAUTHORIZED_EVENT = "nocturne:unauthorized";

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? (init.body === undefined ? "GET" : "POST");
  const ask = () => fetch(path, {
    method,
    credentials: "same-origin",
    headers: init.body === undefined ? undefined : { "content-type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (method !== "GET") forget();
  const res = await (method === "GET" ? take(path, ask) : ask());
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) {
    if (res.status === 401 && path !== "/api/auth/login") window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    const msg = (data as { error?: string; message?: string } | null)?.error ?? (data as { message?: string } | null)?.message ?? res.statusText;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

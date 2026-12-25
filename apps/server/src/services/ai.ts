/**
 * A chat model behind an OpenAI-compatible gateway (the user's own subscription), with a local
 * Ollama model as a fallback when the gateway does not answer.
 */

export interface AiConfig {
  gatewayUrl: string;
  gatewayKey: string;
  model: string;
  ollamaUrl: string;
  ollamaModel: string;
}
export interface AiMessage {
  role: "system" | "user" | "assistant";
  content: string;
}
/** `think: false`: a small question. A local model that reasons first would spend the whole answer on it. */
export interface AskOptions {
  json?: boolean;
  maxTokens?: number;
  think?: boolean;
}
export type Chat = (messages: AiMessage[], o?: AskOptions) => Promise<{ text: string; model: string }>;

export class AiError extends Error {}
/** The gateway's rate limit: the model comes back after `retryAfterMs`. */
export class AiRateLimited extends AiError {
  constructor(
    message: string,
    readonly retryAfterMs: number,
  ) {
    super(message);
  }
}

async function call(url: string, key: string, model: string, messages: AiMessage[], o: AskOptions, f: typeof fetch) {
  const r = await f(`${url.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      max_tokens: o.maxTokens ?? 4000,
      ...(o.json ? { response_format: { type: "json_object" } } : {}),
      ...(o.think === false ? { reasoning_effort: "none" } : {}),
    }),
    signal: AbortSignal.timeout((o.maxTokens ?? 0) > 6000 ? 360_000 : 180_000),
  });
  const body = (await r.json().catch(() => null)) as {
    choices?: { message?: { content?: string } }[];
    error?: { message?: string; reset_seconds?: number };
  } | null;
  if (r.status === 429) {
    const after = Number(body?.error?.reset_seconds) || Number(r.headers.get("retry-after")) || 60;
    throw new AiRateLimited(`AI: 429 ${body?.error?.message ?? "rate limited"}`.slice(0, 200), after * 1000);
  }
  const text = body?.choices?.[0]?.message?.content;
  if (!r.ok || !text) throw new AiError(`AI: ${r.status} ${body?.error?.message ?? "no answer"}`.slice(0, 200));
  return text;
}

/** Past this many characters, a small local model only times out: the gateway or nothing. */
export const LOCAL_MAX_CHARS = 16_000;

export function aiClient(c: AiConfig, f: typeof fetch = fetch, o0: { wait?: (ms: number) => Promise<void> } = {}): Chat | null {
  if (!c.gatewayUrl && !c.ollamaUrl) return null;
  const wait = o0.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  // One call at a time, and a pause after each long one: the subscription counts tokens per
  // minute and locks the model for a while when it is exceeded.
  let chain: Promise<unknown> = Promise.resolve();
  let nextAt = 0;
  const paced = <T>(size: number, run: () => Promise<T>): Promise<T> => {
    const p = chain.then(async () => {
      const ahead = nextAt - Date.now();
      if (ahead > 0) await wait(ahead);
      try {
        return await run();
      } finally {
        nextAt = Date.now() + Math.min(60_000, Math.round(size / 1000) * 1000);
      }
    });
    chain = p.catch(() => undefined);
    return p;
  };
  return (messages, o = {}) =>
    paced(
      messages.reduce((n, m) => n + m.content.length, 0),
      () => ask(messages, o),
    );
  async function ask(messages: AiMessage[], o: AskOptions) {
    let first: unknown = null;
    if (c.gatewayUrl)
      // A short rate limit is waited out, once, for the time the gateway gives: asking again
      // sooner only makes it longer.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          return { text: await call(c.gatewayUrl, c.gatewayKey, c.model, messages, { ...o, think: undefined }, f), model: c.model };
        } catch (e) {
          first = e;
          if (!(e instanceof AiRateLimited) || attempt > 0 || e.retryAfterMs > 3 * 60_000) break;
          await wait(e.retryAfterMs + 5_000);
        }
      }
    const size = messages.reduce((n, m) => n + m.content.length, 0);
    if (c.ollamaUrl && (!c.gatewayUrl || size <= LOCAL_MAX_CHARS))
      return { text: await call(`${c.ollamaUrl.replace(/\/$/, "")}/v1`, "", c.ollamaModel, messages, o, f), model: c.ollamaModel };
    throw first instanceof Error ? first : new AiError("AI: no model answered");
  }
}

/** A JSON answer, code fences or a sentence around it tolerated. */
export function parseJson<T>(text: string): T {
  const t = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    return JSON.parse(t) as T;
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1)) as T;
    throw new AiError("AI: the answer is not JSON");
  }
}

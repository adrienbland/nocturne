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
export type Chat = (messages: AiMessage[], o?: { json?: boolean; maxTokens?: number }) => Promise<{ text: string; model: string }>;

export class AiError extends Error {}

async function call(url: string, key: string, model: string, messages: AiMessage[], o: { json?: boolean; maxTokens?: number }, f: typeof fetch) {
  const r = await f(`${url.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.3,
      max_tokens: o.maxTokens ?? 4000,
      ...(o.json ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const body = (await r.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
  const text = body?.choices?.[0]?.message?.content;
  if (!r.ok || !text) throw new AiError(`AI: ${r.status} ${body?.error?.message ?? "no answer"}`.slice(0, 200));
  return text;
}

export function aiClient(c: AiConfig, f: typeof fetch = fetch): Chat | null {
  if (!c.gatewayUrl && !c.ollamaUrl) return null;
  return async (messages, o = {}) => {
    let first: unknown = null;
    if (c.gatewayUrl)
      try {
        return { text: await call(c.gatewayUrl, c.gatewayKey, c.model, messages, o, f), model: c.model };
      } catch (e) {
        first = e;
      }
    if (c.ollamaUrl) return { text: await call(`${c.ollamaUrl.replace(/\/$/, "")}/v1`, "", c.ollamaModel, messages, o, f), model: c.ollamaModel };
    throw first instanceof Error ? first : new AiError("AI: no model answered");
  };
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

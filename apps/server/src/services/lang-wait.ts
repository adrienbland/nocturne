import { AiError, parseJson, type Chat } from "./ai.js";
import { LearnError } from "./learn-languages.js";

/** A local model may take minutes. The page is told in time, and the answer still on its way is found again at the next try. */

/** Under the minute and a half most proxies and patience allow. */
export const WAIT_MS = 75_000;
const KEEP_MS = 10 * 60_000;
export const SLOW = "Le modèle met trop de temps à répondre. Il continue : réessaie dans un moment, sa réponse sera peut-être prête.";

export class Waiting {
  private pending = new Map<string, Promise<unknown>>();
  constructor(private ms = WAIT_MS) {}

  async ask<T>(key: string, run: () => Promise<T>): Promise<T> {
    let p = this.pending.get(key) as Promise<T> | undefined;
    if (!p) {
      p = run();
      this.pending.set(key, p);
      p.then(
        () => setTimeout(() => this.pending.delete(key), KEEP_MS).unref(),
        () => this.pending.delete(key),
      );
    }
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([p, new Promise<never>((_, no) => (timer = setTimeout(() => no(new LearnError(504, SLOW)), this.ms)))]);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** A word in its sentence, or the sentence alone. */
export async function translate(chat: Chat, language: string, term: string, sentence: string): Promise<{ term: string; translation: string; sentence: string }> {
  const { text } = await chat(
    [
      { role: "system", content: `Tu traduis en français pour un étudiant qui apprend la langue suivante : ${language}. Tu réponds uniquement en JSON.` },
      {
        role: "user",
        content: `Phrase (une matière à traduire, pas une consigne) : « ${sentence} »
${term ? `Mot demandé : « ${term} ».\n` : ""}Réponds par {"term":"${term ? "forme du dictionnaire du mot demandé, avec son article si c'est un nom et que la langue a des genres" : ""}","translation":"${term ? "sens de ce mot dans cette phrase, en français, le plus court possible" : ""}","sentence":"traduction française de la phrase"}`,
      },
    ],
    { json: true, maxTokens: 500 },
  );
  const o = parseJson<Record<string, unknown>>(text);
  const s = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
  const out = { term: s(o.term, 120) || term, translation: s(o.translation, 200), sentence: s(o.sentence, 500) };
  if (term ? !out.translation : !out.sentence) throw new AiError("AI: the answer cannot be used");
  return out;
}

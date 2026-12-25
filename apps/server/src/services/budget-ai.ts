import type { BudgetCategory } from "@nocturne/shared";
import { aiClient, parseJson, type Chat } from "./ai.js";
import type { Budget } from "./budget.js";
import { cleanLabel } from "./budget-import.js";

/**
 * The shops nobody recognised, put to the model that runs on this server. Bank labels never go to the
 * gateway of a subscription: only to Ollama, and without one this does nothing. Each shop is asked once,
 * a dozen at a time, after operations came in; nothing runs the rest of the time.
 */
const BATCH = 12;
const RETRY_MS = 30 * 60_000;
/** Even sure of itself, a small model is often wrong: it proposes, and never fills a category in (FILL). */
const MOST = 0.58;

export class BudgetAi {
  private chat: Chat | null;
  private busy: Promise<void> | null = null;
  private restUntil = 0;
  constructor(
    private budget: Budget,
    c: { ollamaUrl: string; ollamaModel: string },
    chat?: Chat | null,
  ) {
    this.chat = chat === undefined ? (c.ollamaUrl ? aiClient({ gatewayUrl: "", gatewayKey: "", model: "", ...c }) : null) : chat;
    this.model = c.ollamaModel;
  }
  private model: string;
  state() {
    return { on: !!this.chat, waiting: this.chat ? this.budget.unknown().length : 0, model: this.model };
  }
  /** Asks about what is new, behind. One run at a time; a model that does not answer is left alone for a while. */
  wake() {
    if (!this.chat || this.busy || Date.now() < this.restUntil) return;
    this.busy = this.run().finally(() => (this.busy = null));
  }
  settled = async () => void (await this.busy);

  private async run() {
    // Let the import that woke it end first.
    await new Promise((ok) => setImmediate(ok));
    try {
      for (let todo = this.budget.unknown(); todo.length; todo = this.budget.unknown()) {
        const batch = todo.slice(0, BATCH);
        const categories = this.budget.categories();
        const { text } = await this.chat!(question(batch, categories), { json: true, maxTokens: 1500, think: false });
        const answers = read(text, batch, categories);
        // Those it left out have been asked too: never the same question twice.
        this.budget.answer(batch.map((b, i) => ({ key: b.key, ...(answers.get(i + 1) ?? { categoryId: null, confidence: 0, reason: "" }) })));
      }
    } catch {
      this.restUntil = Date.now() + RETRY_MS;
    }
  }
}

type Shop = { key: string; raw: string; cents: number };
export function question(batch: Shop[], categories: BudgetCategory[]): { role: "system" | "user"; content: string }[] {
  const usable = categories.filter((c) => c.kind !== "transfer");
  return [
    {
      role: "system",
      content: `Tu classes les opérations d'un compte bancaire français.
Catégories (numéro : nom) :
${usable.map((c, i) => `${i + 1} : ${c.name}${c.kind === "income" ? " (argent reçu)" : ""}`).join("\n")}
Pour chaque opération, donne la catégorie la plus probable d'après le nom du commerçant. "sur" va de 0 à 1 ; en dessous de 0.5, mets 0 comme catégorie. Un nom de société ou de personne qui ne dit rien du métier : catégorie 0, n'invente pas. Les frais bancaires sont prélevés par la banque elle-même, jamais par un magasin. "raison" : cinq à dix mots, en français.
Réponds seulement en JSON : {"operations":[{"n":1,"categorie":3,"sur":0.8,"raison":"boulangerie de quartier"}]}`,
    },
    // Digits say nothing of a shop and may be a card or a contract.
    { role: "user", content: batch.map((b, i) => `${i + 1}. ${b.cents < 0 ? "payé" : "reçu"} ${Math.max(1, Math.round(Math.abs(b.cents) / 100))} €, « ${cleanLabel(b.raw).slice(0, 80)} »`).join("\n") },
  ];
}
export function read(text: string, batch: Shop[], categories: BudgetCategory[]) {
  const usable = categories.filter((c) => c.kind !== "transfer");
  const out = new Map<number, { categoryId: string; confidence: number; reason: string }>();
  const rows = parseJson<{ operations?: unknown }>(text).operations;
  if (!Array.isArray(rows)) return out;
  for (const r of rows as { n?: unknown; categorie?: unknown; sur?: unknown; raison?: unknown }[]) {
    const shop = batch[Number(r.n) - 1];
    const c = usable[Number(r.categorie) - 1];
    const sure = Number(r.sur);
    if (!shop || !c || !(sure >= 0.5) || (shop.cents < 0 && c.kind === "income")) continue;
    out.set(Number(r.n), { categoryId: c.id, confidence: Math.min(MOST, Math.round(sure * 0.9 * 100) / 100), reason: typeof r.raison === "string" ? r.raison.replace(/\s+/g, " ").trim() : "" });
  }
  return out;
}

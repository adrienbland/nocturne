import type Database from "better-sqlite3";
import type { Agent } from "./agent.js";
import { labelKey } from "./budget-import.js";
import type { Guess } from "./budget-learn.js";
import { judge, plugged, suggest } from "./lab-jobs.js";
import { categoryId, categoryNames } from "./lab-sources.js";

/**
 * What the trained model of the lab thinks of a shop the budget knows nothing about. It answers in
 * a second or more, so nobody waits for it: the shop is put in a queue, and the proposal is there
 * at the next reading. One question per shop. What the person then chooses is told to the lab.
 */
export class BudgetIdeas {
  private known = new Map<string, { id: string; categoryId: string } | { again: number }>();
  private queue: { key: string; raw: string; cents: number }[] = [];
  private busy: Promise<void> | null = null;
  constructor(
    private hub: { db: Database.Database; agent: Agent | null },
    /** Called when a new proposal is there. */
    private ready: () => void,
  ) {}

  private key = (raw: string, cents: number) => `${cents < 0 ? "-" : "+"}${labelKey(raw)}`;

  of(raw: string, cents: number): Guess | null {
    const key = this.key(raw, cents);
    const k = this.known.get(key);
    if (k && "id" in k) return { categoryId: k.categoryId, confidence: 0.5 };
    if ((k && k.again > Date.now()) || this.queue.length >= 40 || this.queue.some((q) => q.key === key) || !plugged(this.hub.db, "category")) return null;
    this.queue.push({ key, raw, cents });
    this.busy ??= this.work().finally(() => (this.busy = null));
    return null;
  }

  private async work() {
    let found = false;
    for (let q = this.queue[0]; q; q = this.queue[0]) {
      const s = await suggest(this.hub, "category", { label: q.raw, cents: q.cents });
      const id = s && categoryId(this.hub.db, s.text);
      // Money going out is never income, whatever the model says.
      const income = id && q.cents < 0 && this.hub.db.prepare("SELECT 1 FROM budget_categories WHERE id = ? AND kind = 'income'").get(id);
      this.known.set(q.key, s && id && !income ? { id: s.id, categoryId: id } : { again: Date.now() + 3_600_000 });
      found ||= !!id && !income;
      this.queue.shift();
    }
    if (found) this.ready();
  }
  /** For the tests: everything asked so far has its answer. */
  settled = async () => void (await this.busy);

  /** The person sorted an operation: the lab learns whether the model was right. */
  chosen(raw: string, cents: number, category: string) {
    const key = this.key(raw, cents);
    const k = this.known.get(key);
    if (!k || !("id" in k)) return;
    this.known.delete(key); // from now on the budget has learned the shop itself
    judge(this.hub.db, k.id, "kept", categoryNames(this.hub.db).get(category));
  }
}

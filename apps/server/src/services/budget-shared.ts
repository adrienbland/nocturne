import type { BudgetOperation, BudgetShared, BudgetSharing } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { Budget, BudgetError } from "./budget.js";
import { equalParts, sharedBalances } from "./budget-insights.js";

/**
 * Money between friends. Each entry says who paid and for whom; a loan or a repayment is the same thing
 * with one name on each side. What an operation paid for others is taken out of the spending: only my part
 * stays in its category, the rest goes to "Avances entre amis", which counts neither as spending nor income.
 */

export const ADVANCES = "advances";
export interface NewShared {
  kind: BudgetShared["kind"];
  date: string;
  label: string;
  total: number;
  payer: string;
  /** Given amounts, or the names to share equally between ("me" included when I take part). */
  parts?: { person: string; cents: number }[];
  between?: string[];
  dueDate?: string | null;
  operationId?: string | null;
}

export class SharedBook {
  constructor(
    private db: Database.Database,
    private budget: Budget,
  ) {}

  state(): BudgetSharing {
    const owed = sharedBalances(this.db);
    const count = new Map((this.db.prepare("SELECT who, COUNT(DISTINCT id) AS n FROM (SELECT payer AS who, id FROM budget_shared UNION SELECT person, shared_id FROM budget_shared_parts) GROUP BY who").all() as { who: string; n: number }[]).map((r) => [r.who, r.n]));
    const people = (this.db.prepare("SELECT id, name, archived FROM budget_people ORDER BY name COLLATE NOCASE").all() as { id: string; name: string; archived: number }[]).map((p) => ({ id: p.id, name: p.name, archived: !!p.archived, balance: owed.get(p.id) ?? 0, entries: count.get(p.id) ?? 0 }));
    return {
      people,
      entries: this.entries(),
      owedToMe: people.reduce((n, p) => n + Math.max(0, p.balance), 0),
      owedByMe: people.reduce((n, p) => n + Math.max(0, -p.balance), 0),
    };
  }
  private entries(id?: string): BudgetShared[] {
    const parts = new Map<string, BudgetShared["parts"]>();
    for (const p of this.db.prepare(`SELECT shared_id, person, cents FROM budget_shared_parts ${id ? "WHERE shared_id = ?" : ""} ORDER BY person != 'me', rowid`).all(...(id ? [id] : [])) as { shared_id: string; person: string; cents: number }[])
      parts.set(p.shared_id, [...(parts.get(p.shared_id) ?? []), { person: p.person, cents: p.cents }]);
    return (
      this.db.prepare(`SELECT * FROM budget_shared ${id ? "WHERE id = ?" : ""} ORDER BY date DESC, rowid DESC LIMIT 500`).all(...(id ? [id] : [])) as { id: string; kind: BudgetShared["kind"]; date: string; label: string; total_cents: number; payer: string; due_date: string | null; op_id: string | null }[]
    ).map((s) => ({ id: s.id, kind: s.kind, date: s.date, label: s.label, total: s.total_cents, payer: s.payer, parts: parts.get(s.id) ?? [], dueDate: s.due_date, operationId: s.op_id }));
  }

  addPerson(name: string) {
    const clean = name.trim();
    const same = this.db.prepare("SELECT id FROM budget_people WHERE name = ? COLLATE NOCASE").get(clean) as { id: string } | undefined;
    if (same) this.db.prepare("UPDATE budget_people SET archived = 0 WHERE id = ?").run(same.id);
    const id = same?.id ?? randomUUID();
    if (!same) this.db.prepare("INSERT INTO budget_people (id, name, created_at) VALUES (?, ?, ?)").run(id, clean, new Date().toISOString());
    return this.state().people.find((p) => p.id === id)!;
  }
  updatePerson(id: string, b: { name?: string; archived?: boolean }) {
    const p = this.person(id);
    this.db.prepare("UPDATE budget_people SET name = ?, archived = ? WHERE id = ?").run(b.name?.trim() ?? p.name, Number(b.archived ?? p.archived), id);
  }
  /** Someone with entries is archived instead: their history explains past balances. */
  deletePerson(id: string) {
    if (this.person(id).entries) throw new BudgetError("Cette personne a des dépenses partagées : archive-la plutôt.", 409);
    this.db.prepare("DELETE FROM budget_people WHERE id = ?").run(id);
  }
  private person(id: string) {
    const p = this.state().people.find((p) => p.id === id);
    if (!p) throw new BudgetError("Cette personne n'existe pas.", 404);
    return p;
  }

  private check(b: NewShared): { person: string; cents: number }[] {
    const known = new Set(["me", ...(this.db.prepare("SELECT id FROM budget_people").all() as { id: string }[]).map((p) => p.id)]);
    if (b.total <= 0) throw new BudgetError("Le montant doit être positif.");
    if (!known.has(b.payer)) throw new BudgetError("Choisis qui a payé.");
    const names = [...new Set(b.between ?? [])];
    const parts = b.parts?.length ? b.parts.filter((p) => p.cents) : equalParts(b.total, Math.max(1, names.length)).flatMap((cents, i) => (names[i] && cents ? [{ person: names[i], cents }] : []));
    if (!parts.length) throw new BudgetError("Choisis avec qui partager.");
    if (parts.some((p) => !known.has(p.person) || p.cents < 0) || new Set(parts.map((p) => p.person)).size !== parts.length) throw new BudgetError("Une part est incorrecte.");
    if (parts.reduce((n, p) => n + p.cents, 0) !== b.total) throw new BudgetError("Le total des parts ne correspond pas au montant.");
    if (parts.every((p) => p.person === b.payer)) throw new BudgetError("Il faut au moins une autre personne.");
    if (b.payer !== "me" && !parts.some((p) => p.person === "me")) throw new BudgetError("Tu n'as rien à voir dans cette dépense : elle ne change aucun compte.");
    if (b.kind !== "expense" && parts.length !== 1) throw new BudgetError("Un prêt ou un remboursement se fait entre deux personnes.");
    return parts;
  }
  add(b: NewShared): BudgetShared {
    const parts = this.check(b);
    const id = randomUUID();
    this.db.transaction(() => {
      this.db
        .prepare("INSERT INTO budget_shared (id, kind, date, label, total_cents, payer, due_date, op_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(id, b.kind, b.date, b.label.trim(), b.total, b.payer, b.kind === "loan" ? (b.dueDate ?? null) : null, null, new Date().toISOString());
      const ins = this.db.prepare("INSERT INTO budget_shared_parts (shared_id, person, cents) VALUES (?, ?, ?)");
      for (const p of parts) ins.run(id, p.person, p.cents);
      if (b.operationId) this.tie(id, b, parts, this.budget.operation(b.operationId));
    })();
    this.budget.touch();
    return this.entries(id)[0]!;
  }
  /** The operation keeps my part in its category; the part of the others leaves the spending. */
  private tie(id: string, b: NewShared, parts: { person: string; cents: number }[], op: BudgetOperation) {
    if (op.sharedId) throw new BudgetError("Cette opération est déjà partagée.", 409);
    if (op.transfer) throw new BudgetError("C'est un virement entre tes comptes : il ne se partage pas.");
    if (Math.abs(op.cents) !== b.total || op.cents < 0 !== (b.payer === "me")) throw new BudgetError("Le montant de l'opération n'est pas celui du partage.");
    this.db.prepare("UPDATE budget_shared SET op_id = ? WHERE id = ?").run(op.id, id);
    // Paying back my share is my spending, at last: its category stays. All the rest is money that only passes through.
    if (b.kind === "settlement" && b.payer === "me") return;
    this.advances();
    const mine = parts.find((p) => p.person === "me")?.cents ?? 0;
    if (b.payer !== "me" || !mine) this.budget.updateOperation(op.id, { categoryId: ADVANCES });
    else {
      if (op.splits.length) throw new BudgetError("Cette opération est déjà répartie en plusieurs catégories : enlève d'abord la répartition.", 409);
      const category = op.categoryId ?? op.proposal?.categoryId ?? null;
      this.budget.updateOperation(op.id, {
        splits: [
          { categoryId: category, cents: -mine, note: "" },
          { categoryId: ADVANCES, cents: mine - b.total, note: "" },
        ],
      });
    }
  }
  private advances() {
    this.db.prepare("INSERT OR IGNORE INTO budget_categories (id, grp, name, kind, sort) VALUES (?, 'Mouvements', 'Avances entre amis', 'transfer', 999)").run(ADVANCES);
    this.budget.touch();
  }
  /** Its operation gets back the category it had. */
  remove(id: string) {
    const s = this.entries(id)[0];
    if (!s) throw new BudgetError("Ce partage n'existe pas.", 404);
    this.db.transaction(() => {
      this.db.prepare("DELETE FROM budget_shared WHERE id = ?").run(id);
      if (!s.operationId || !this.db.prepare("SELECT 1 FROM budget_ops WHERE id = ? AND deleted_at IS NULL").get(s.operationId)) return;
      const op = this.budget.operation(s.operationId);
      if (op.transfer) return;
      // Only what the sharing itself did is undone.
      if (op.splits.length === 2 && op.splits[1]!.categoryId === ADVANCES) this.budget.updateOperation(op.id, { categoryId: op.splits[0]!.categoryId });
      else if (op.categoryId === ADVANCES) this.budget.updateOperation(op.id, { categoryId: null });
    })();
    this.budget.touch();
  }
}

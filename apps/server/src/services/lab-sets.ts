import type { LabChecks, LabDataset, LabSourceId, LabSourcePair } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { checkRows, LIMITS, splitRows, type Pair } from "./lab-data.js";

/** The sets of examples: rows, who is held out for the test, and how many changed since a training. */

export interface DatasetRow {
  id: string;
  name: string;
  system: string;
  test_share: number;
  updated_at: string;
}
export interface PairRow extends Pair {
  id: number;
  split: "train" | "test";
}
const now = () => new Date().toISOString();

export class Sets {
  constructor(private db: Database.Database) {}
  one(id: string) {
    return this.db.prepare("SELECT * FROM lab_datasets WHERE id = ?").get(id) as DatasetRow | undefined;
  }
  rows(id: string) {
    return this.db.prepare("SELECT id, prompt, answer, split FROM lab_rows WHERE dataset_id = ? ORDER BY id").all(id) as PairRow[];
  }
  describe(d: DatasetRow): LabDataset {
    const c = this.db.prepare("SELECT COUNT(*) n, SUM(split = 'test') t FROM lab_rows WHERE dataset_id = ?").get(d.id) as { n: number; t: number | null };
    const s = this.db.prepare("SELECT source FROM lab_sources WHERE dataset_id = ?").get(d.id) as { source: LabSourceId } | undefined;
    return { id: d.id, name: d.name, system: d.system, testShare: d.test_share, rows: c.n, train: c.n - (c.t ?? 0), test: c.t ?? 0, updatedAt: d.updated_at, source: s?.source ?? null };
  }
  list() {
    return (this.db.prepare("SELECT * FROM lab_datasets ORDER BY updated_at DESC").all() as DatasetRow[]).map((d) => this.describe(d));
  }
  /** After any change of the rows: who is in the test, and the date. */
  settle(id: string) {
    const d = this.one(id)!;
    const rows = this.rows(id);
    const test = splitRows(rows, d.test_share);
    const up = this.db.prepare("UPDATE lab_rows SET split = ? WHERE id = ?");
    for (const r of rows) {
      const s = test.has(r.id) ? "test" : "train";
      if (s !== r.split) up.run(s, r.id);
    }
    this.db.prepare("UPDATE lab_datasets SET updated_at = ? WHERE id = ?").run(now(), id);
  }
  /** `n` examples were added or corrected: what decides whether learning again is worth it. */
  changed(id: string, n: number) {
    if (n > 0) this.db.prepare("INSERT INTO lab_changes (dataset_id, n) VALUES (?, ?) ON CONFLICT(dataset_id) DO UPDATE SET n = n + excluded.n").run(id, n);
  }
  changes(id: string): number {
    return (this.db.prepare("SELECT n FROM lab_changes WHERE dataset_id = ?").get(id) as { n: number } | undefined)?.n ?? 0;
  }
  add(id: string, pairs: Pair[]): number {
    return this.db.transaction(() => {
      const room = LIMITS.rows - (this.db.prepare("SELECT COUNT(*) n FROM lab_rows WHERE dataset_id = ?").get(id) as { n: number }).n;
      const ins = this.db.prepare("INSERT INTO lab_rows (dataset_id, prompt, answer) VALUES (?, ?, ?)");
      const kept = pairs.slice(0, Math.max(0, room));
      for (const p of kept) ins.run(id, p.prompt, p.answer);
      this.settle(id);
      this.changed(id, kept.length);
      return kept.length;
    })();
  }
  /** From the hub's own data: what was already taken, or taken then removed, does not come back. */
  take(id: string, pairs: LabSourcePair[], refused: string[] = []): number {
    return this.db.transaction(() => {
      const mark = this.db.prepare("INSERT OR IGNORE INTO lab_source_keys (dataset_id, key) VALUES (?, ?)");
      for (const k of refused) mark.run(id, k);
      return this.add(id, pairs.filter((p) => mark.run(id, p.key).changes > 0));
    })();
  }
  known(id: string): Set<string> {
    return new Set((this.db.prepare("SELECT key FROM lab_source_keys WHERE dataset_id = ?").all(id) as { key: string }[]).map((r) => r.key));
  }
  checks(id: string): LabChecks {
    const d = this.one(id)!;
    const rows = this.rows(id);
    const found = [...checkRows(rows, d.system).values()].flat();
    const n = (k: string) => found.filter((x) => x === k).length;
    const test = rows.filter((r) => r.split === "test").length;
    return { duplicates: n("duplicate"), long: n("long"), empty: n("empty"), few: rows.length < LIMITS.few, train: rows.length - test, test };
  }
  /** What a training really reads: rows without a problem, on their side of the split. */
  usable(id: string): { train: Pair[]; test: Pair[] } {
    const rows = this.rows(id);
    const bad = checkRows(rows, this.one(id)!.system);
    const keep = (s: string) => rows.filter((r) => r.split === s && !bad.has(r.id)).map(({ prompt, answer }) => ({ prompt, answer }));
    return { train: keep("train"), test: keep("test") };
  }
}

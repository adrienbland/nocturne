import type { BudgetAccountKind, BudgetFlow, BudgetMapping, BudgetPeriod, BudgetPreview, BudgetSavingsKind, BudgetSettings, BudgetSorting, BudgetSplit, BudgetWhatIf } from "@nocturne/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Hub } from "./module.js";
import { dateSchema, idParams } from "./schemas.js";
import { BudgetAi } from "../services/budget-ai.js";
import { BudgetRegistry } from "../services/budget-registry.js";
import { BankError, BankSync, type Visitor } from "../services/budget-bank.js";
import { decode, fileKind, guessMapping, parseCsv, readCsvs, readOfx, readQif, type Statement } from "../services/budget-import.js";
import { MERCHANTS, shopName } from "../services/budget-merchants.js";
import { isXlsx, readXlsx } from "../services/budget-xlsx.js";
import { dayOf, isDay } from "../services/budget-money.js";
import { BudgetIdeas } from "../services/budget-ideas.js";
import { BudgetReports, monthsBetween, type ReportQuery } from "../services/budget-reports.js";
import { KINDS } from "../services/budget-rates.js";
import { Savings } from "../services/budget-savings.js";
import { BudgetStory } from "../services/budget-story.js";
import { SharedBook, type NewShared } from "../services/budget-shared.js";
import { Budget, BudgetError, MAX_TAGS, RECEIPT_BYTES, type OpFilter, type OpPatch } from "../services/budget.js";

const cents = { type: "integer", minimum: -1e11, maximum: 1e11 } as const;
const orNull = <T extends { type: string }>(s: T) => ({ ...s, type: [s.type, "null"] }) as const;
const id = { type: "string", minLength: 1, maxLength: 64 } as const;
const name = { type: "string", minLength: 1, maxLength: 80, pattern: "\\S" } as const;
const label = { type: "string", minLength: 1, maxLength: 200, pattern: "\\S" } as const;
const note = { type: "string", maxLength: 500 } as const;
const month = { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$" } as const;
const bool = { type: "boolean" } as const;
const ids = { type: "array", items: id, minItems: 1, maxItems: 5000 } as const;
const kind = { type: "string", enum: ["current", "savings", "cash", "credit"] } as const;
const flow = { type: "string", enum: ["expense", "income", "transfer"] } as const;
const period = { type: "string", enum: ["week", "month", "quarter", "year"] } as const;
const splits = {
  type: "array",
  maxItems: 20,
  items: { type: "object", required: ["categoryId", "cents", "note"], additionalProperties: false, properties: { categoryId: orNull(id), cents, note } },
} as const;
const tags = { type: "array", maxItems: MAX_TAGS, items: { type: "string", minLength: 1, maxLength: 40, pattern: "[\\p{L}\\p{N}]" } } as const;
const abs = { type: "integer", minimum: 0, maximum: 1e11 } as const;
const filters = {
  q: { type: "string", maxLength: 100 },
  account: id,
  category: id,
  month,
  from: dateSchema,
  to: dateSchema,
  min: abs,
  max: abs,
  way: { type: "string", enum: ["in", "out"] },
  tag: { type: "string", minLength: 1, maxLength: 40 },
  status: { type: "string", enum: ["guess", "transfer", "receipt", "note", "shared"] },
  sort: { type: "string", enum: ["date", "amount"] },
} as const;
const query = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", additionalProperties: false, properties, required });
const column = { type: "integer", minimum: 0, maximum: 200 } as const;
const mapping = {
  type: "object",
  required: ["headerRow", "date", "labels", "amount", "debit", "credit"],
  additionalProperties: false,
  properties: {
    headerRow: { type: "integer", minimum: -1, maximum: 1000 },
    date: column,
    labels: { type: "array", items: column, maxItems: 6 },
    amount: orNull(column),
    debit: orNull(column),
    credit: orNull(column),
  },
} as const;
const object = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", additionalProperties: false, properties, required, ...(required.length ? {} : { minProperties: 1 }) });
const FILE_LIMIT = 12_000_000; // base64 of a 9 MB file

interface FileBody {
  accountId: string;
  filename: string;
  content: string;
  mapping?: BudgetMapping;
  statement?: number;
  balance?: { cents: number; date: string } | null;
}

export function registerBudgetRoutes(hub: Hub) {
  const { app, db, bus } = hub;
  const budget = new Budget(db, bus);
  budget.ideas = new BudgetIdeas(hub, () => budget.touch());
  const reports = new BudgetReports(db, budget);
  const shared = new SharedBook(db, budget);
  const savings = new Savings(db, budget);
  const story = new BudgetStory(db, budget);
  const ai = new BudgetAi(budget, hub.config);
  const registry = new BudgetRegistry(budget, hub.config);
  /** What nothing recognised: the register first, the local model for the rest. */
  const lookUp = () => void registry.wake().then(() => ai.wake());
  const bank = new BankSync(db, budget, hub.dataDir);
  budget.upgrade(`2:${MERCHANTS}`);
  const url = (p: string) => `/api/budget${p}`;

  const fail = (reply: FastifyReply, e: unknown) => {
    if (e instanceof BudgetError) return reply.code(e.status).send({ error: e.message });
    if (e instanceof BankError) return reply.code(502).send({ error: e.message, code: e.code });
    throw e;
  };
  /** Runs, turns the area's own errors into answers, then publishes what became true. */
  const read = <R extends FastifyRequest>(fn: (req: R, reply: FastifyReply) => unknown) => async (req: R, reply: FastifyReply) => {
    try {
      return await fn(req, reply);
    } catch (e) {
      return fail(reply, e);
    }
  };
  const act = <R extends FastifyRequest>(fn: (req: R, reply: FastifyReply) => unknown) =>
    read<R>(async (req, reply) => {
      const out = await fn(req, reply);
      budget.checkAlerts();
      return out;
    });
  type P = FastifyRequest<{ Params: { id: string } }>;
  type B<T> = FastifyRequest<{ Body: T }>;
  type PB<T> = FastifyRequest<{ Params: { id: string }; Body: T }>;
  /** The schema checks the shape; this one refuses the 31st of February. */
  const day = (d: string | null | undefined) => {
    if (d && !isDay(d)) throw new BudgetError("Cette date n'existe pas.");
  };

  // ── Overview ──
  app.get(url("/summary"), read(() => budget.summary()));
  app.get(url("/overview"), read(() => budget.overview()));
  app.get(url("/settings"), read(() => budget.settings()));
  app.put(
    url("/settings"),
    { schema: { body: object({ payday: orNull({ type: "integer", minimum: 1, maximum: 31 }), weekend: { type: "string", enum: ["none", "before", "after"] }, lowBalance: orNull(cents), weekHours: { type: "integer", minimum: 1, maximum: 60 }, alertEnvelope: bool, envelopeWarn: orNull({ type: "integer", minimum: 50, maximum: 99 }), alertRise: bool, alertUnusual: bool, renewalDays: orNull({ type: "integer", minimum: 1, maximum: 60 }), staleDays: orNull({ type: "integer", minimum: 3, maximum: 120 }), leftOut: { type: "array", maxItems: 100, uniqueItems: true, items: id } }) } },
    act((req: B<Partial<Omit<BudgetSettings, "detectedPayday">>>) => budget.saveSettings(req.body)),
  );

  // ── Accounts ──
  const account = { name, kind, openingCents: cents, openingDate: dateSchema };
  app.get(url("/accounts"), read(() => budget.accounts()));
  app.post(
    url("/accounts"),
    { schema: { body: object(account, ["name", "kind"]) } },
    act((req: B<{ name: string; kind: BudgetAccountKind; openingCents?: number; openingDate?: string }>, reply) => {
      day(req.body.openingDate);
      return reply.code(201).send(budget.createAccount(req.body));
    }),
  );
  app.patch(
    url("/accounts/:id"),
    { schema: { params: idParams, body: object({ ...account, archived: bool }) } },
    act((req: PB<{ openingDate?: string }>) => (day(req.body.openingDate), budget.updateAccount(req.params.id, req.body))),
  );
  app.delete(url("/accounts/:id"), { schema: { params: idParams } }, act((req: P) => (budget.deleteAccount(req.params.id), { deleted: true })));
  app.post(
    url("/accounts/:id/reconcile"),
    { schema: { params: idParams, body: object({ cents, date: dateSchema }, ["cents"]) } },
    act((req: PB<{ cents: number; date?: string }>) => {
      day(req.body.date);
      const adjustment = budget.reconcile(req.params.id, req.body.cents, req.body.date);
      return { adjustment, account: budget.account(req.params.id) };
    }),
  );

  // ── Operations ──
  app.get(
    url("/operations"),
    {
      schema: {
        querystring: query({ ...filters, page: { type: "integer", minimum: 1, maximum: 100_000 }, limit: { type: "integer", minimum: 1, maximum: 200 } }),
      },
    },
    read((req: FastifyRequest<{ Querystring: OpFilter }>) => budget.operations(req.query)),
  );
  app.post(
    url("/operations"),
    { schema: { body: object({ accountId: id, date: dateSchema, cents, label, note, categoryId: orNull(id), splits, tags }, ["accountId", "date", "cents", "label"]) } },
    act((req: B<{ accountId: string; date: string; cents: number; label: string; note?: string; categoryId?: string | null; splits?: BudgetSplit[]; tags?: string[] }>, reply) => {
      day(req.body.date);
      return reply.code(201).send(budget.createOperation(req.body));
    }),
  );
  app.patch(
    url("/operations/:id"),
    { schema: { params: idParams, body: object({ accountId: id, date: dateSchema, cents, label, note, categoryId: orNull(id), splits, tags }) } },
    act((req: PB<OpPatch>) => (day(req.body.date), budget.updateOperation(req.params.id, req.body))),
  );
  app.post(url("/operations/category"), { schema: { body: object({ ids, categoryId: orNull(id) }, ["ids", "categoryId"]) } }, act((req: B<{ ids: string[]; categoryId: string | null }>) => ({ changed: budget.bulkCategory(req.body.ids, req.body.categoryId) })));
  app.post(url("/operations/confirm"), { schema: { body: object({ ids, all: bool }) } }, act((req: B<{ ids?: string[]; all?: boolean }>) => ({ changed: budget.confirm(req.body.all ? "all" : (req.body.ids ?? [])) })));
  app.post(url("/operations/delete"), { schema: { body: object({ ids }, ["ids"]) } }, act((req: B<{ ids: string[] }>) => ({ ids: budget.deleteOperations(req.body.ids) })));
  app.post(url("/operations/restore"), { schema: { body: object({ ids }, ["ids"]) } }, act((req: B<{ ids: string[] }>) => ({ changed: budget.restoreOperations(req.body.ids) })));

  app.get(url("/operations/ids"), { schema: { querystring: query(filters) } }, read((req: FastifyRequest<{ Querystring: OpFilter }>) => ({ ids: budget.operationIds(req.query) })));
  app.post(
    url("/operations/edit"),
    { schema: { body: object({ ids, categoryId: orNull(id), addTags: tags, removeTags: tags, note }, ["ids"]) } },
    act((req: B<{ ids: string[]; categoryId?: string | null; addTags?: string[]; removeTags?: string[]; note?: string }>) => ({ changed: budget.bulkEdit(req.body.ids, req.body) })),
  );
  app.get(url("/tags"), read(() => budget.tags()));
  app.get(url("/duplicates"), read(() => budget.duplicates()));
  app.post(url("/duplicates/keep"), { schema: { body: object({ a: id, b: id }, ["a", "b"]) } }, act((req: B<{ a: string; b: string }>) => (budget.notDuplicate(req.body.a, req.body.b), { kept: true })));
  app.get(url("/merchants"), read(() => budget.merchants()));
  app.post(url("/merchants/sort"), { schema: { body: object({ key: { type: "string", minLength: 2, maxLength: 200 }, categoryId: id }, ["key", "categoryId"]) } }, act((req: B<{ key: string; categoryId: string }>) => budget.sortMerchant(req.body.key, req.body.categoryId)));
  app.post(url("/merchants/unsort"), { schema: { body: object({ ids, rule: orNull(id) }, ["ids", "rule"]) } }, act((req: B<{ ids: string[]; rule: string | null }>) => ({ changed: budget.unsortMerchant(req.body.ids, req.body.rule) })));

  app.get(url("/sorting"), read((): BudgetSorting => {
    lookUp();
    const transfers = savings.doubts();
    // A doubtful transfer to a savings account is asked once, as a transfer.
    return { shops: budget.merchants().filter((m) => !transfers.length || m.proposal !== "saving"), transfers, ...budget.sortedShare(), ai: ai.state(), registry: registry.on };
  }));

  // ── Savings ──
  const percent = { type: "number", minimum: 0, maximum: 20 } as const;
  const product = { type: "string", enum: KINDS } as const;
  const livret = { name, kind: product, cents, date: dateSchema, openedOn: orNull(dateSchema), percent: orNull(percent), follow: bool, match: { type: "string", maxLength: 60 } };
  type Livret = Parameters<Savings["save"]>[1];
  app.get(url("/savings"), read(() => savings.state()));
  app.post(url("/savings"), { schema: { body: object(livret, ["name", "kind", "cents"]) } }, act((req: B<Livret>, reply) => (day(req.body.date), day(req.body.openedOn), savings.save(null, req.body), reply.code(201).send(savings.state()))));
  app.put(url("/savings/:id"), { schema: { params: idParams, body: object({ name, kind: product, openedOn: livret.openedOn, percent: livret.percent, follow: bool, match: livret.match }) } }, act((req: PB<Livret>) => (day(req.body.openedOn), savings.save(req.params.id, req.body), savings.state())));
  app.post(url("/savings/settle"), { schema: { body: object({ operationId: id, accountId: orNull(id) }, ["operationId", "accountId"]) } }, act((req: B<{ operationId: string; accountId: string | null }>) => (savings.settle(req.body.operationId, req.body.accountId), { settled: true })));
  app.put(url("/savings/rates"), { schema: { body: object({ kind: product, from: dateSchema, percent: orNull(percent) }, ["kind", "from", "percent"]) } }, act((req: B<{ kind: BudgetSavingsKind; from: string; percent: number | null }>) => (day(req.body.from), savings.setRate(req.body.kind, req.body.from, req.body.percent), savings.state())));

  // ── Where the money goes ──
  app.get(url("/insights"), read(() => story.insights()));
  app.get(
    url("/flow"),
    { schema: { querystring: query({ from: month, to: month }, ["from", "to"]) } },
    read((req: FastifyRequest<{ Querystring: { from: string; to: string } }>) => {
      const n = monthsBetween(req.query.from, req.query.to);
      if (n < 1 || n > 60) throw new BudgetError("Choisis une période d'un mois à cinq ans.");
      const end = dayOf(req.query.to, 31);
      return story.flow(`${req.query.from}-01`, end > budget.today() ? budget.today() : end);
    }),
  );
  app.get(url("/year"), { schema: { querystring: query({ year: { type: "integer", minimum: 1990, maximum: 2200 } }) } }, read((req: FastifyRequest<{ Querystring: { year?: number } }>) => story.year(req.query.year)));

  // ── Receipts ──
  app.get(url("/operations/:id/receipts"), { schema: { params: idParams } }, read((req: P) => budget.receipts(req.params.id)));
  app.post(
    url("/operations/:id/receipts"),
    { schema: { params: idParams, body: object({ name: { type: "string", maxLength: 200 }, content: { type: "string", minLength: 1 } }, ["name", "content"]) }, bodyLimit: Math.ceil(RECEIPT_BYTES * 1.4) },
    act((req: PB<{ name: string; content: string }>, reply) => reply.code(201).send(budget.addReceipt(req.params.id, req.body.name, Buffer.from(req.body.content, "base64")))),
  );
  /** The type comes from the bytes, checked when it was added: an image or a PDF, never a page. */
  app.get(
    url("/receipts/:id"),
    { schema: { params: idParams } },
    read((req: P, reply) => {
      const r = budget.receipt(req.params.id);
      return reply
        .header("content-type", r.mime)
        .header("cache-control", "private, no-store")
        .header("x-content-type-options", "nosniff")
        .header("content-disposition", `inline; filename*=UTF-8''${encodeURIComponent(r.name)}`)
        .send(r.data);
    }),
  );
  app.delete(url("/receipts/:id"), { schema: { params: idParams } }, act((req: P) => (budget.deleteReceipt(req.params.id), { deleted: true })));

  // ── Reports and what if ──
  app.get(
    url("/reports"),
    { schema: { querystring: query({ from: month, to: month, compare: { type: "string", enum: ["before", "year"], default: "before" }, account: id }, ["from", "to"]) } },
    read((req: FastifyRequest<{ Querystring: ReportQuery }>) => {
      const n = monthsBetween(req.query.from, req.query.to);
      if (n < 1 || n > 60) throw new BudgetError("Choisis une période d'un mois à cinq ans.");
      return reports.report(req.query);
    }),
  );
  const whatIf = {
    type: "object",
    required: ["kind", "date"],
    additionalProperties: false,
    properties: { kind: { type: "string", enum: ["once", "monthly", "salary", "stop"] }, label: { type: "string", maxLength: 80 }, cents, date: dateSchema, until: dateSchema, recurringId: id },
  };
  app.post(
    url("/simulate"),
    { schema: { body: object({ months: { type: "integer", minimum: 1, maximum: 12 }, changes: { type: "array", maxItems: 20, items: whatIf } }, ["months", "changes"]) } },
    read((req: B<{ months: number; changes: BudgetWhatIf[] }>) => {
      for (const c of req.body.changes) {
        day(c.date);
        if (c.kind === "stop" ? !c.recurringId : !Number.isInteger(c.cents)) throw new BudgetError("Une hypothèse est incomplète.");
      }
      return budget.simulate(req.body.months, req.body.changes);
    }),
  );

  // ── Shared expenses ──
  const person = { type: "string", minLength: 1, maxLength: 64 } as const;
  app.get(url("/shared"), read(() => shared.state()));
  app.post(url("/shared/people"), { schema: { body: object({ name }, ["name"]) } }, act((req: B<{ name: string }>, reply) => reply.code(201).send(shared.addPerson(req.body.name))));
  app.patch(url("/shared/people/:id"), { schema: { params: idParams, body: object({ name, archived: bool }) } }, act((req: PB<{ name?: string; archived?: boolean }>) => (shared.updatePerson(req.params.id, req.body), shared.state())));
  app.delete(url("/shared/people/:id"), { schema: { params: idParams } }, act((req: P) => (shared.deletePerson(req.params.id), { deleted: true })));
  app.post(
    url("/shared"),
    {
      schema: {
        body: object(
          {
            kind: { type: "string", enum: ["expense", "loan", "settlement"] },
            date: dateSchema,
            label,
            total: { ...cents, minimum: 1 },
            payer: person,
            parts: { type: "array", maxItems: 30, items: { type: "object", required: ["person", "cents"], additionalProperties: false, properties: { person, cents: abs } } },
            between: { type: "array", maxItems: 30, items: person },
            dueDate: orNull(dateSchema),
            operationId: orNull(id),
          },
          ["kind", "date", "label", "total", "payer"],
        ),
      },
    },
    act((req: B<NewShared>, reply) => (day(req.body.date), day(req.body.dueDate), reply.code(201).send(shared.add(req.body)))),
  );
  app.delete(url("/shared/:id"), { schema: { params: idParams } }, act((req: P) => (shared.remove(req.params.id), { deleted: true })));
  app.get(url("/shared/matches"), { schema: { querystring: query({ cents }, ["cents"]) } }, read((req: FastifyRequest<{ Querystring: { cents: number } }>) => budget.withAmount(req.query.cents)));

  // ── Transfers ──
  app.post(
    url("/transfers"),
    { schema: { body: object({ from: id, to: id, cents, date: dateSchema, label: { type: "string", maxLength: 200 } }, ["from", "to", "cents", "date"]) } },
    act((req: B<{ from: string; to: string; cents: number; date: string; label?: string }>, reply) => (day(req.body.date), reply.code(201).send(budget.createTransfer(req.body)))),
  );
  app.post(url("/transfers/link"), { schema: { body: object({ a: id, b: id }, ["a", "b"]) } }, act((req: B<{ a: string; b: string }>) => budget.linkTransfer(req.body.a, req.body.b)));
  app.get(url("/operations/:id/candidates"), { schema: { params: idParams } }, read((req: P) => budget.transferCandidates(req.params.id)));
  app.delete(url("/operations/:id/transfer"), { schema: { params: idParams } }, act((req: P) => budget.unlinkTransfer(req.params.id)));

  // ── Categories, rules, learning ──
  app.get(url("/categories"), read(() => budget.categories()));
  app.post(url("/categories"), { schema: { body: object({ group: name, name, kind: flow }, ["group", "name", "kind"]) } }, act((req: B<{ group: string; name: string; kind: BudgetFlow }>, reply) => reply.code(201).send(budget.createCategory(req.body))));
  app.patch(url("/categories/:id"), { schema: { params: idParams, body: object({ group: name, name, kind: flow }) } }, act((req: PB<{ group?: string; name?: string; kind?: BudgetFlow }>) => budget.updateCategory(req.params.id, req.body)));
  app.delete(
    url("/categories/:id"),
    { schema: { params: idParams, querystring: { type: "object", additionalProperties: false, properties: { into: id } } } },
    act((req: FastifyRequest<{ Params: { id: string }; Querystring: { into?: string } }>) => (budget.deleteCategory(req.params.id, req.query.into ?? null), { deleted: true })),
  );
  app.get(url("/rules"), read(() => budget.rules()));
  app.post(url("/rules"), { schema: { body: object({ contains: { type: "string", minLength: 2, maxLength: 80 }, categoryId: id, past: bool }, ["contains", "categoryId"]) } }, act((req: B<{ contains: string; categoryId: string; past?: boolean }>, reply) => reply.code(201).send(budget.saveRule(req.body))));
  app.delete(url("/rules/:id"), { schema: { params: idParams } }, act((req: P) => (budget.deleteRule(req.params.id), { deleted: true })));
  app.get(url("/learning"), read(() => budget.learning()));
  app.post(url("/learning"), act(() => ({ ...budget.relearn(), learning: budget.learning() })));

  // ── Import ──
  const file = {
    schema: {
      body: object(
        { accountId: id, filename: { type: "string", maxLength: 200 }, content: { type: "string", minLength: 1 }, mapping, statement: { type: "integer", minimum: 0, maximum: 50 }, balance: { ...object({ cents, date: dateSchema }, ["cents", "date"]), type: ["object", "null"] } },
        ["accountId", "filename", "content"],
      ),
    },
    bodyLimit: FILE_LIMIT,
  };
  const parse = (b: FileBody) => {
    const data = Buffer.from(b.content, "base64");
    const sheet = isXlsx(data);
    if (data.subarray(0, 4).toString("hex") === "d0cf11e0") throw new BudgetError("Cet ancien fichier Excel (.xls) ne se lit pas ici : choisis le format CSV, OFX ou Excel .xlsx.");
    if (data.subarray(0, 5).toString("latin1") === "%PDF-") throw new BudgetError("Un relevé PDF ne se lit pas ici : sur le site de ta banque, télécharge les opérations au format CSV, OFX ou Excel.");
    const text = sheet ? "" : decode(data);
    const type = sheet ? "csv" : fileKind(text);
    let statements: Statement[];
    let map: BudgetMapping | null = null;
    let table: { rows: string[][] } | null = null;
    if (type === "csv") {
      let t;
      try {
        t = sheet ? readXlsx(data) : parseCsv(text);
      } catch {
        throw new BudgetError("Ce fichier Excel est illisible : choisis plutôt le format CSV.");
      }
      table = t;
      map = b.mapping ?? null;
      if (!map) {
        // Remembered from the last file of this account, when this one has the same header.
        const kept = budget.mappingOf(b.accountId) as { header: string[]; mapping: BudgetMapping } | null;
        const at = kept?.header ? t.rows.slice(0, 40).findIndex((r) => r.join("|") === kept.header.join("|")) : -1;
        map = at >= 0 ? { ...kept!.mapping, headerRow: at } : guessMapping(t);
      }
      statements = readCsvs(t, map);
    } else statements = type === "ofx" ? readOfx(text) : [readQif(text)];
    const index = Math.min(b.statement ?? 0, statements.length - 1);
    return { type, statements, index, statement: statements[index]!, map, table };
  };
  app.post(
    url("/import/preview"),
    file,
    read(async (req: B<FileBody>): Promise<BudgetPreview> => {
      budget.account(req.body.accountId);
      const p = parse(req.body);
      const s = p.statement;
      const r = await budget.ingestSlowly(req.body.accountId, p.type, req.body.filename, s.rows, { dry: true });
      const dates = s.rows.map((x) => x.date).sort();
      const counts = { new: 0, known: 0, manual: 0 };
      for (const x of r.rows) counts[x.state]++;
      const width = Math.max(0, ...(p.table?.rows.slice(0, 60).map((x) => x.length) ?? []));
      const head = p.map && p.map.headerRow >= 0 ? (p.table!.rows[p.map.headerRow] ?? []) : [];
      return {
        kind: p.type,
        columns: Array.from({ length: width }, (_, i) => head[i] || `Colonne ${i + 1}`),
        sample: p.map ? p.table!.rows.slice(p.map.headerRow + 1, p.map.headerRow + 4) : [],
        mapping: p.map,
        statements: p.statements.map((x) => x.name),
        statement: p.index,
        counts,
        from: dates[0] ?? null,
        to: dates[dates.length - 1] ?? null,
        rows: s.rows.map((x, i) => ({ date: x.date, cents: x.cents, label: shopName(x.raw, x.cents), rawLabel: x.raw, state: r.rows[i]!.state, categoryId: r.rows[i]!.categoryId })).slice(0, 300),
        skipped: s.skipped.slice(0, 50),
        balance: s.balance,
        first: budget.isFirstImport(req.body.accountId),
      };
    }),
  );
  /** `balance`: what the account held on that day (typed or read in the file); null leaves the opening balance alone. */
  app.post(
    url("/import"),
    file,
    act(async (req: B<FileBody>, reply) => {
      day(req.body.balance?.date);
      budget.account(req.body.accountId);
      const p = parse(req.body);
      if (!p.statement.rows.length) throw new BudgetError("Aucune opération lisible dans ce fichier : vérifie les colonnes.");
      const { rows: _, ...r } = await budget.ingestSlowly(req.body.accountId, p.type, req.body.filename, p.statement.rows, { balance: req.body.balance ?? p.statement.balance, setOpening: !!req.body.balance });
      if (p.map) budget.rememberMapping(req.body.accountId, { header: p.table!.rows[p.map.headerRow] ?? [], mapping: p.map });
      if (r.import.added)
        bus.publish({
          type: "budget.imported",
          level: "success",
          title: `${r.import.added} opération${r.import.added > 1 ? "s importées" : " importée"} dans ${budget.account(req.body.accountId).name}.`,
          data: { account: budget.account(req.body.accountId).name, added: r.import.added, known: r.import.known, source: p.type },
        });
      lookUp();
      return reply.code(201).send(r);
    }),
  );
  app.get(url("/imports"), read(() => budget.imports()));
  app.delete(url("/imports/:id"), { schema: { params: idParams } }, act((req: P) => ({ removed: budget.undoImport(req.params.id) })));

  // ── Envelopes and goals ──
  app.get(url("/envelopes"), { schema: { querystring: { type: "object", additionalProperties: false, properties: { month } } } }, read((req: FastifyRequest<{ Querystring: { month?: string } }>) => budget.envelopes(req.query.month)));
  app.put(
    url("/envelopes/:id"),
    { schema: { params: idParams, body: object({ month, amount: orNull({ ...cents, minimum: 0 }), carry: bool, only: bool }, ["month"]) } },
    act((req: PB<{ month: string; amount?: number | null; carry?: boolean; only?: boolean }>) => (budget.setEnvelope(req.params.id, req.body), budget.envelopes(req.body.month))),
  );
  app.post(url("/envelopes/copy"), { schema: { body: object({ month }, ["month"]) } }, act((req: B<{ month: string }>) => ({ changed: budget.copyMonth(req.body.month), envelopes: budget.envelopes(req.body.month) })));
  app.put(
    url("/envelopes"),
    { schema: { body: object({ month, only: bool, amounts: { type: "array", minItems: 1, maxItems: 200, items: { type: "object", required: ["categoryId", "amount"], additionalProperties: false, properties: { categoryId: id, amount: orNull(abs) } } } }, ["month", "amounts"]) } },
    act((req: B<{ month: string; only?: boolean; amounts: { categoryId: string; amount: number | null }[] }>) => (budget.planMonth(req.body.month, req.body.amounts, req.body.only), budget.envelopes(req.body.month))),
  );
  app.post(url("/envelopes/move"), { schema: { body: object({ month, from: id, to: id, cents }, ["month", "from", "to", "cents"]) } }, act((req: B<{ month: string; from: string; to: string; cents: number }>) => (budget.moveEnvelope(req.body.month, req.body.from, req.body.to, req.body.cents), budget.envelopes(req.body.month))));
  app.delete(url("/envelopes/moves/:id"), { schema: { params: idParams } }, act((req: P) => (budget.undoMove(req.params.id), { deleted: true })));
  const goal = { name, target: { ...cents, minimum: 1 }, date: orNull(dateSchema), accountId: orNull(id), saved: { ...cents, minimum: 0 }, monthly: orNull({ ...cents, minimum: 1 }) };
  type Goal = { name?: string; target?: number; date?: string | null; accountId?: string | null; saved?: number; monthly?: number | null };
  app.post(url("/goals"), { schema: { body: object(goal, ["name", "target"]) } }, act((req: B<Goal>, reply) => (day(req.body.date), reply.code(201).send(budget.saveGoal(null, req.body)))));
  app.patch(url("/goals/:id"), { schema: { params: idParams, body: object(goal) } }, act((req: PB<Goal>) => (day(req.body.date), budget.saveGoal(req.params.id, req.body))));
  app.delete(url("/goals/:id"), { schema: { params: idParams } }, act((req: P) => (budget.deleteGoal(req.params.id), { deleted: true })));

  // ── Recurring ──
  const recurring = { label: name, cents, period, date: dateSchema, categoryId: orNull(id), status: { type: "string", enum: ["confirmed", "ignored"] }, endedOn: orNull(dateSchema), remind: orNull({ type: "integer", minimum: 0, maximum: 60 }), trialEnd: orNull(dateSchema), notice: orNull({ type: "integer", minimum: 1, maximum: 120 }), commitUntil: orNull(dateSchema), used: bool, settled: orNull(dateSchema) };
  type Recurring = { label?: string; cents?: number; period?: BudgetPeriod; date?: string; categoryId?: string | null; status?: "confirmed" | "ignored"; endedOn?: string | null; remind?: number | null; trialEnd?: string | null; notice?: number | null; commitUntil?: string | null; used?: boolean; settled?: string | null };
  app.get(url("/recurring"), read(() => budget.recurring()));
  app.get(url("/subscriptions"), read(() => budget.subscriptions()));
  app.post(url("/recurring"), { schema: { body: object(recurring, ["label", "cents", "period", "date"]) } }, act((req: B<Recurring>, reply) => (day(req.body.date), reply.code(201).send(budget.saveRecurring(null, req.body)))));
  app.patch(url("/recurring/:id"), { schema: { params: idParams, body: object(recurring) } }, act((req: PB<Recurring>) => (day(req.body.date), day(req.body.endedOn), day(req.body.trialEnd), day(req.body.commitUntil), day(req.body.settled), budget.saveRecurring(req.params.id, req.body))));
  app.get(url("/ahead"), read(() => budget.monthsAhead()));
  app.get(url("/calendar"), { schema: { querystring: query({ month }, ["month"]) } }, read((req: FastifyRequest<{ Querystring: { month: string } }>) => budget.calendar(req.query.month)));
  app.delete(url("/recurring/:id"), { schema: { params: idParams } }, act((req: P) => (budget.deleteRecurring(req.params.id), { deleted: true })));

  // ── Export ──
  const attach = (reply: FastifyReply, type: string, ext: string) => reply.header("content-type", type).header("cache-control", "no-store").header("content-disposition", `attachment; filename="nocturne-budget-${budget.today()}.${ext}"`);
  /** With the filters of the operations page: what is on screen, whole. */
  app.get(url("/export.csv"), { schema: { querystring: query(filters) } }, read((req: FastifyRequest<{ Querystring: OpFilter }>, reply) => attach(reply, "text/csv; charset=utf-8", "csv").send(budget.exportCsv(req.query))));
  app.get(url("/export.json"), read((_req, reply) => attach(reply, "application/json; charset=utf-8", "json").send(JSON.stringify(budget.exportJson(), null, 2))));

  // ── Bank ──
  /** The browser in front of which the user asked for a reading: banks want to know it is not an automatic one. */
  const visitor = (req: FastifyRequest): Visitor => {
    const h = (k: string) => (typeof req.headers[k] === "string" ? (req.headers[k] as string).slice(0, 400) : undefined);
    return { ip: req.ip, agent: h("user-agent") ?? "", accept: h("accept"), language: h("accept-language"), encoding: h("accept-encoding") };
  };
  const synced = async (who: Visitor | null = null) => {
    const r = await bank.sync(who);
    if (r.added) bus.publish({ type: "budget.imported", level: "success", title: `${r.added} opération${r.added > 1 ? "s reçues" : " reçue"} de la banque.`, data: { added: r.added, source: "bank" } });
    budget.checkAlerts();
    lookUp();
    return r;
  };
  app.get(url("/bank"), read(() => bank.state()));
  // The assistant, step by step: the key made here, the application it opens, whether it can be used.
  app.post(
    url("/bank/setup/key"),
    { schema: { body: { type: "object", additionalProperties: false, properties: { again: bool } } } },
    read(async (req: B<{ again?: boolean }>, reply) => {
      if (hub.needAdmin(req, reply)) return reply;
      await bank.prepare(req.body.again);
      hub.audit(req.ip, "budget.bank.key", req.body.again ? "new" : "");
      return bank.state();
    }),
  );
  const callback = { type: "string", maxLength: 300, pattern: "^https?://[^/?#\\s]+/budget/callback$" } as const;
  app.post(
    url("/bank/setup/check"),
    { schema: { body: object({ appId: { type: "string", pattern: "^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$" }, redirectUrl: callback }, ["redirectUrl"]) } },
    read(async (req: B<{ appId?: string; redirectUrl: string }>, reply) => {
      if (hub.needAdmin(req, reply)) return reply;
      await bank.check(req.body.appId?.toLowerCase() ?? null, req.body.redirectUrl);
      if (req.body.appId) hub.audit(req.ip, "budget.bank.application", req.body.appId);
      return bank.state();
    }),
  );
  app.put(
    url("/bank/credentials"),
    { schema: { body: object({ appId: { type: "string", pattern: "^[0-9a-fA-F-]{8,64}$" }, key: { type: "string", minLength: 100, maxLength: 20_000 } }, ["appId", "key"]) } },
    read(async (req: B<{ appId: string; key: string }>, reply) => {
      if (hub.needAdmin(req, reply)) return reply;
      await bank.setCredentials(req.body.appId, req.body.key);
      hub.audit(req.ip, "budget.bank.credentials", req.body.appId);
      return bank.state();
    }),
  );
  app.delete(
    url("/bank/credentials"),
    read((req, reply) => {
      if (hub.needAdmin(req, reply)) return reply;
      bank.clearCredentials();
      hub.audit(req.ip, "budget.bank.credentials.removed");
      return bank.state();
    }),
  );
  app.get(url("/bank/institutions"), { schema: { querystring: { type: "object", additionalProperties: false, properties: { country: { type: "string", pattern: "^[A-Z]{2}$" } } } } }, read((req: FastifyRequest<{ Querystring: { country?: string } }>) => bank.institutions(req.query.country ?? "FR")));
  app.post(
    url("/bank/connect"),
    { schema: { body: object({ bank: { type: "string", minLength: 1, maxLength: 120 }, country: { type: "string", pattern: "^[A-Z]{2}$" }, redirectUrl: { type: "string", maxLength: 300, pattern: "^https?://[^/?#\\s]+/budget/callback$" } }, ["bank", "country", "redirectUrl"]) } },
    read((req: B<{ bank: string; country: string; redirectUrl: string }>) => bank.connect(req.body.bank, req.body.country, req.body.redirectUrl)),
  );
  /**
   * The bank sends the browser back to the page /budget/callback, which calls this. The page and not an
   * API address: the session cookie is SameSite=Strict, so it does not come with a visit from another site.
   */
  app.post(
    url("/bank/callback"),
    { schema: { body: object({ code: { type: "string", minLength: 1, maxLength: 4000 }, state: { type: "string", minLength: 1, maxLength: 200 } }, ["code", "state"]) } },
    read(async (req: B<{ code: string; state: string }>) => {
      await bank.finish(req.body.code, req.body.state);
      const r = await synced(visitor(req));
      return { ...r, state: bank.state() };
    }),
  );
  app.put(
    url("/bank/accounts/:id"),
    { schema: { params: { ...idParams, properties: { id: { type: "string", minLength: 1, maxLength: 500 } } }, body: object({ accountId: orNull(id) }, ["accountId"]) } },
    read((req: PB<{ accountId: string | null }>) => (bank.link(req.params.id, req.body.accountId), bank.state())),
  );
  app.post(url("/bank/sync"), read(async (req) => ({ ...(await synced(visitor(req))), state: bank.state() })));
  app.delete(url("/bank/sessions/:id"), { schema: { params: idParams } }, read(async (req: P) => (await bank.disconnect(req.params.id), bank.state())));

  // Every six hours for each bank: the service knows when the last one was, whatever restarts in between.
  hub.every(20, "budget bank sync", async () => void (bank.due() && (await synced())));
  hub.every(60, "budget alerts", () => {
    savings.credit();
    budget.purge();
    budget.checkAlerts();
  });
}

import type { BudgetBankApp, BudgetBankState, BudgetInstitution } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { createCipheriv, createDecipheriv, createPrivateKey, randomBytes, sign } from "node:crypto";
import { daysBetween, localDate } from "../lib/time.js";
import { Budget, BudgetError } from "./budget.js";
import { makeKey } from "./budget-cert.js";
import type { RawRow } from "./budget-import.js";
import { addDays, isDay, parseCents } from "./budget-money.js";
import { regionOf } from "./budget-regions.js";
import { secretKey } from "./sso.js";

/**
 * Automatic sync through Enable Banking (https://enablebanking.com/docs/api/reference/): the user's own
 * application, in production restricted to the accounts they linked. Read only: accounts, balances,
 * booked transactions. The key is encrypted at rest and never leaves the server.
 */

const API = "https://api.enablebanking.com";
const SECRET = "budget.bank";
/** The key made here and the application under way, until Enable Banking says it can be used. */
const DRAFT = "budget.bank.draft";
const PENDING = "budget.bank.pending";
/** What banks allow without the user in front of the screen, per day (article 36 of the technical standards of PSD2). */
const DAILY_READS = 4;
const REST_MS = 6 * 3_600_000;
const RETRY_MS = 2 * 3_600_000;
const PENDING_MS = 30 * 60_000;
/** Longest consent asked for; the bank may allow less. */
const MAX_CONSENT_S = 180 * 86_400;
/** Days read again at each sync: a payment may be booked late with an earlier date. */
const OVERLAP = 10;
const ENDED = new Set(["EXPIRED_SESSION", "REVOKED_SESSION", "CLOSED_SESSION", "WRONG_SESSION_STATUS", "SESSION_DOES_NOT_EXIST"]);

interface Credentials {
  appId: string;
  key: string;
}
interface Draft {
  key: string;
  certificate: string;
  appId: string | null;
  app: BudgetBankApp | null;
  checkedAt: string | null;
}
interface Application {
  name?: string;
  active?: boolean;
  environment?: string;
  redirect_urls?: string[];
}
/** Who is in front of the screen: with it, a reading is not an automatic one. */
export interface Visitor {
  ip: string;
  agent: string;
  accept?: string;
  language?: string;
  encoding?: string;
}
interface Amount {
  amount: string;
  currency: string;
}
interface Transaction {
  entry_reference?: string | null;
  transaction_amount: Amount;
  credit_debit_indicator: "CRDT" | "DBIT";
  status: string;
  booking_date?: string | null;
  value_date?: string | null;
  transaction_date?: string | null;
  remittance_information?: string[] | null;
  creditor?: { name?: string | null } | null;
  debtor?: { name?: string | null } | null;
}
interface Session {
  session_id: string;
  accounts: { uid?: string | null; identification_hash: string; name?: string | null; details?: string | null; product?: string | null; cash_account_type?: string; currency: string; account_id?: { iban?: string | null } | null }[];
  aspsp: { name: string; country: string };
  access: { valid_until: string };
}

export class BankError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
export function makeJwt(c: Credentials, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const body = `${b64({ typ: "JWT", alg: "RS256", kid: c.appId })}.${b64({ iss: "enablebanking.com", aud: "api.enablebanking.com", iat, exp: iat + 3600 })}`;
  return `${body}.${sign("RSA-SHA256", Buffer.from(body), c.key).toString("base64url")}`;
}

/** One booked transaction as a row of an import; null when it is not one. */
export function toRow(t: Transaction): RawRow | null {
  if (t.status !== "BOOK" || t.transaction_amount.currency !== "EUR") return null;
  const date = t.booking_date ?? t.value_date ?? t.transaction_date ?? "";
  // "12.5" or "12.50": always a point, never thousands.
  const abs = parseCents(Number(t.transaction_amount.amount).toFixed(2));
  if (!isDay(date) || !abs) return null;
  const out = t.credit_debit_indicator === "DBIT";
  const text = (t.remittance_information ?? []).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  const who = ((out ? t.creditor?.name : t.debtor?.name) ?? "").trim();
  const raw = !who || text.toUpperCase().includes(who.toUpperCase()) ? text || who : text ? `${who} ${text}` : who;
  return { date, cents: out ? -Math.abs(abs) : Math.abs(abs), raw, ...(t.entry_reference ? { bankId: t.entry_reference } : {}) };
}

export class BankSync {
  private running: Promise<{ added: number; errors: string[] }> | null = null;
  private banks: { at: number; country: string; list: (BudgetInstitution & { maxConsent: number; psu: string[] })[] } | null = null;
  constructor(
    private db: Database.Database,
    private budget: Budget,
    private dataDir: string,
    private base = process.env.ENABLE_BANKING_URL || API,
    private now: () => Date = () => new Date(),
  ) {}

  // ── Secrets ──
  private open<T>(name: string): T | null {
    const row = this.db.prepare("SELECT value FROM app_state WHERE key = ?").get(name) as { value: string } | undefined;
    if (!row) return null;
    try {
      const [iv, tag, enc] = row.value.split(".").map((x) => Buffer.from(x, "base64"));
      const d = createDecipheriv("aes-256-gcm", secretKey(this.dataDir), iv!);
      d.setAuthTag(tag!);
      return JSON.parse(Buffer.concat([d.update(enc!), d.final()]).toString("utf8")) as T;
    } catch {
      return null;
    }
  }
  private seal(name: string, value: object) {
    const iv = randomBytes(12);
    const ci = createCipheriv("aes-256-gcm", secretKey(this.dataDir), iv);
    const enc = Buffer.concat([ci.update(JSON.stringify(value), "utf8"), ci.final()]);
    this.db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(name, [iv, ci.getAuthTag(), enc].map((b) => b.toString("base64")).join("."));
  }
  private read = () => this.open<Credentials>(SECRET);

  // ── The assistant ──
  /** The key pair, made once: asking again gives the same certificate, unless a new one is wanted. */
  async prepare(again = false) {
    const d = this.open<Draft>(DRAFT);
    if (d && !again) return;
    this.seal(DRAFT, { ...(await makeKey("Nocturne", this.now())), appId: null, app: null, checkedAt: null } satisfies Draft);
  }
  /** Asks Enable Banking about the application of that id. Kept as soon as the key opens it, used once active. */
  async check(appId: string | null, redirectUrl: string) {
    const d = this.open<Draft>(DRAFT);
    if (!d) throw new BudgetError("Prépare d'abord la clé.", 409);
    const id = appId ?? d.appId;
    if (!id) throw new BudgetError("Colle d'abord l'identifiant de l'application.");
    const app = await this.call<Application>("GET", "/application", undefined, { appId: id, key: d.key }).catch((e: unknown) => {
      if (e instanceof BankError && [400, 401, 403, 404, 422].includes(e.status)) throw new BudgetError("Enable Banking ne reconnaît pas cet identifiant avec notre certificat. Vérifie que tu as bien collé le certificat dans cette application, puis recopie son identifiant.");
      throw e;
    });
    const seen: BudgetBankApp = {
      name: app.name ?? "",
      production: (app.environment ?? "PRODUCTION").toUpperCase() === "PRODUCTION",
      redirects: app.redirect_urls ?? [],
      redirectOk: (app.redirect_urls ?? []).includes(redirectUrl),
      active: app.active !== false,
    };
    this.seal(DRAFT, { ...d, appId: id, app: seen, checkedAt: this.now().toISOString() });
    if (seen.active && seen.production && seen.redirectOk) this.seal(SECRET, { appId: id, key: d.key } satisfies Credentials);
    this.banks = null;
  }
  /** Checked against the API before being kept. */
  async setCredentials(appId: string, pem: string) {
    let key;
    try {
      key = createPrivateKey(pem.trim());
    } catch {
      throw new BudgetError("Cette clé privée est illisible : colle tout le contenu du fichier .pem.");
    }
    if (key.asymmetricKeyType !== "rsa") throw new BudgetError("Il faut une clé RSA.");
    const c: Credentials = { appId, key: key.export({ type: "pkcs8", format: "pem" }).toString() };
    const app = await this.call<{ active?: boolean; name?: string }>("GET", "/application", undefined, c).catch((e: unknown) => {
      if (e instanceof BankError && (e.status === 401 || e.status === 403 || e.status === 404)) throw new BudgetError("Enable Banking refuse cet identifiant ou cette clé.");
      throw e;
    });
    if (app.active === false) throw new BudgetError("Cette application n'est pas encore active : relie d'abord tes comptes dans Enable Banking.");
    this.seal(SECRET, c);
    this.banks = null;
  }
  clearCredentials() {
    this.db.prepare("DELETE FROM app_state WHERE key IN (?, ?, ?)").run(SECRET, PENDING, DRAFT);
  }

  private async call<T>(method: "GET" | "POST" | "DELETE", path: string, body?: object, c = this.read(), extra: Record<string, string> = {}): Promise<T> {
    if (!c) throw new BudgetError("Ajoute d'abord l'identifiant et la clé Enable Banking.", 409);
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        method,
        headers: { authorization: `Bearer ${makeJwt(c, this.now().getTime())}`, ...(body ? { "content-type": "application/json" } : {}), ...extra },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new BankError(502, "NETWORK", "Enable Banking ne répond pas.");
    }
    const data = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
    if (!res.ok) throw new BankError(res.status, data?.error ?? "", explain(res.status, data?.error ?? "", data?.message ?? ""));
    return data as T;
  }

  // ── Connection ──
  async institutions(country: string): Promise<BudgetInstitution[]> {
    return (await this.list(country)).map(({ maxConsent: _, psu: _p, ...b }) => b);
  }
  /** The days a consent lasts, and what each bank wants to know, change little: read once a day. */
  private async list(country: string) {
    if (this.banks && this.banks.country === country && this.now().getTime() - this.banks.at < 86_400_000) return this.banks.list;
    const r = await this.call<{ aspsps: { name: string; country: string; logo?: string; beta?: boolean; psu_types?: string[]; maximum_consent_validity?: number; required_psu_headers?: string[] }[] }>("GET", `/aspsps?country=${country}&psu_type=personal&service=AIS`);
    const list = r.aspsps
      .filter((b) => !b.psu_types || b.psu_types.includes("personal"))
      .map((b) => ({ name: b.name, country: b.country, logo: /^https:\/\//.test(b.logo ?? "") ? b.logo! : null, beta: !!b.beta, ...regionOf(b.name), days: Math.floor(Math.min(b.maximum_consent_validity ?? 90 * 86_400, MAX_CONSENT_S) / 86_400), maxConsent: b.maximum_consent_validity ?? 90 * 86_400, psu: b.required_psu_headers ?? [] }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
    this.banks = { at: this.now().getTime(), country, list };
    return list;
  }
  /** The bank's page to send the user to. */
  async connect(bank: string, country: string, redirectUrl: string): Promise<{ url: string }> {
    const b = (await this.list(country)).find((x) => x.name === bank);
    if (!b) throw new BudgetError("Cette banque n'est pas dans la liste.", 404);
    const state = randomBytes(24).toString("base64url");
    // A minute of margin: the limit counts from the moment the request arrives.
    const until = new Date(this.now().getTime() + (Math.min(b.maxConsent, MAX_CONSENT_S) - 60) * 1000);
    const r = await this.call<{ url: string }>("POST", "/auth", {
      access: { valid_until: until.toISOString().replace("Z", "+00:00"), balances: true, transactions: true },
      aspsp: { name: b.name, country: b.country },
      state,
      redirect_url: redirectUrl,
      psu_type: "personal",
      language: "fr",
    });
    if (!/^https?:\/\//.test(r.url)) throw new BankError(502, "", "Réponse inattendue d'Enable Banking.");
    this.db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(PENDING, JSON.stringify({ state, at: this.now().getTime() }));
    return { url: r.url };
  }
  /** Back from the bank. The state is good once, for half an hour. */
  async finish(code: string, state: string) {
    const row = this.db.prepare("SELECT value FROM app_state WHERE key = ?").get(PENDING) as { value: string } | undefined;
    const p = row && (JSON.parse(row.value) as { state: string; at: number });
    if (!p || p.state !== state || this.now().getTime() - p.at > PENDING_MS) throw new BudgetError("Cette demande n'est plus valable : recommence la connexion.", 409);
    this.db.prepare("DELETE FROM app_state WHERE key = ?").run(PENDING);
    const s = await this.call<Session>("POST", "/sessions", { code });
    this.db.transaction(() => {
      this.db
        .prepare("INSERT OR REPLACE INTO budget_bank_sessions (id, bank, country, valid_until, created_at) VALUES (?, ?, ?, ?, ?)")
        .run(s.session_id, s.aspsp.name, s.aspsp.country, new Date(s.access.valid_until).toISOString(), this.now().toISOString());
      // The hash stays the same from one consent to the next: a renewed bank finds its accounts again.
      const put = this.db.prepare(
        `INSERT INTO budget_bank_accounts (hash, uid, session_id, name, iban_end, kind, currency) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (hash) DO UPDATE SET uid = excluded.uid, session_id = excluded.session_id, name = excluded.name, kind = excluded.kind`,
      );
      for (const a of s.accounts)
        if (a.uid) put.run(a.identification_hash, a.uid, s.session_id, (a.product || a.details || a.name || s.aspsp.name).slice(0, 80), (a.account_id?.iban ?? "").slice(-4), a.cash_account_type ?? "CACC", a.currency);
      this.db.prepare("DELETE FROM budget_bank_sessions WHERE bank = ? AND country = ? AND id != ? AND NOT EXISTS (SELECT 1 FROM budget_bank_accounts b WHERE b.session_id = budget_bank_sessions.id)").run(s.aspsp.name, s.aspsp.country, s.session_id);
    })();
  }
  /** Chooses where a bank account goes: one of ours, "new", or null to leave it out. */
  link(hash: string, target: string | null) {
    const b = this.db.prepare("SELECT * FROM budget_bank_accounts WHERE hash = ?").get(hash) as { name: string; kind: string; currency: string } | undefined;
    if (!b) throw new BudgetError("Ce compte bancaire n'existe pas.", 404);
    if (target && b.currency !== "EUR") throw new BudgetError("Seuls les comptes en euros peuvent être suivis.");
    const id = target === "new" ? this.budget.createAccount({ name: b.name, kind: b.kind === "SVGS" ? "savings" : b.kind === "CARD" ? "credit" : "current" }).id : target;
    if (id) {
      this.budget.account(id);
      if (this.db.prepare("SELECT 1 FROM budget_bank_accounts WHERE account_id = ? AND hash != ?").get(id, hash)) throw new BudgetError("Ce compte suit déjà un autre compte bancaire.", 409);
    }
    this.db.prepare("UPDATE budget_bank_accounts SET account_id = ?, synced_to = NULL WHERE hash = ?").run(id, hash);
  }
  /** Closes the consent at the bank (best effort) and forgets it. The operations stay. */
  async disconnect(id: string) {
    if (!this.db.prepare("SELECT 1 FROM budget_bank_sessions WHERE id = ?").get(id)) throw new BudgetError("Cette connexion n'existe pas.", 404);
    await this.call("DELETE", `/sessions/${encodeURIComponent(id)}`).catch(() => null);
    this.db.prepare("DELETE FROM budget_bank_sessions WHERE id = ?").run(id);
  }

  state(): BudgetBankState {
    const c = this.read();
    const accounts = this.db.prepare("SELECT * FROM budget_bank_accounts ORDER BY name").all() as { hash: string; session_id: string; name: string; iban_end: string; currency: string; kind: string; account_id: string | null }[];
    const draft = this.open<Draft>(DRAFT);
    const today = localDate(this.now());
    const left = (s: { reads_day: string | null; reads: number }) => Math.max(0, DAILY_READS - (s.reads_day === today ? s.reads : 0));
    return {
      configured: !!c,
      appId: c?.appId ?? null,
      sessions: (this.db.prepare("SELECT * FROM budget_bank_sessions ORDER BY created_at").all() as { id: string; bank: string; valid_until: string; status: "ok" | "expired"; last_sync_at: string | null; last_error: string | null; reads_day: string | null; reads: number; retry_after: string | null; last_added: number }[]).map((s) => ({
        id: s.id,
        bank: s.bank,
        validUntil: s.valid_until,
        daysLeft: Math.max(0, daysBetween(today, localDate(new Date(s.valid_until)))),
        status: Date.parse(s.valid_until) <= this.now().getTime() ? "expired" : s.status,
        lastSyncAt: s.last_sync_at,
        lastError: s.last_error,
        lastAdded: s.last_added,
        readsLeft: left(s),
        nextSyncAt: this.next(s.last_sync_at, s.retry_after, left(s)),
        accounts: accounts.filter((a) => a.session_id === s.id).map((a) => ({ hash: a.hash, name: a.name, ibanEnd: a.iban_end, currency: a.currency, accountId: a.account_id, kind: a.kind })),
      })),
      setup: { certificate: draft?.certificate ?? null, appId: draft?.appId ?? null, app: draft?.app ?? null, checkedAt: draft?.checkedAt ?? null },
    };
  }

  // ── Sync ──
  /**
   * One at a time: a second call waits for the first. `visitor`: the user is there and asked for it, which
   * banks do not count; without one it is an automatic reading, four a day for each bank.
   */
  sync(visitor: Visitor | null = null): Promise<{ added: number; errors: string[] }> {
    return (this.running ??= this.run(visitor).finally(() => (this.running = null)));
  }
  /** When the next automatic reading comes; null: as soon as possible. */
  private next(last: string | null, retry: string | null, left: number): string | null {
    const tomorrow = left > 0 ? 0 : new Date(this.now()).setHours(24, 5, 0, 0);
    const at = Math.max(last ? Date.parse(last) + REST_MS : 0, retry ? Date.parse(retry) : 0, tomorrow);
    return at > this.now().getTime() + 60_000 ? new Date(at).toISOString() : null;
  }
  /** Something to read without the user: a linked bank that was not read for six hours. */
  due(): boolean {
    return this.state().sessions.some((s) => s.status === "ok" && s.accounts.some((a) => a.accountId) && !s.nextSyncAt);
  }
  /** All the headers a bank wants about the visitor, or none: half of them is refused. A private address says nothing. */
  private async headers(bank: string, country: string, v: Visitor | null): Promise<Record<string, string>> {
    if (!v || !v.agent || !isPublic(v.ip)) return {};
    const have: Record<string, string | undefined> = { "psu-ip-address": v.ip, "psu-user-agent": v.agent, "psu-accept": v.accept, "psu-accept-language": v.language, "psu-accept-encoding": v.encoding };
    const wanted = (await this.list(country).catch(() => [])).find((b) => b.name === bank)?.psu.map((h) => h.toLowerCase()) ?? [];
    if (wanted.some((h) => !have[h])) return {};
    return Object.fromEntries([...new Set(["psu-ip-address", "psu-user-agent", ...wanted])].map((h) => [h, have[h]!]));
  }
  private async run(visitor: Visitor | null) {
    let added = 0;
    const errors: string[] = [];
    const today = localDate(this.now());
    for (const s of this.state().sessions) {
      const linked = s.accounts.filter((a) => a.accountId);
      if (s.status === "expired" || !linked.length) continue;
      const row = this.db.prepare("SELECT country, retry_after, last_error FROM budget_bank_sessions WHERE id = ?").get(s.id) as { country: string; retry_after: string | null; last_error: string | null };
      // Another bank was due, not this one.
      if (!visitor && s.nextSyncAt) continue;
      const extra = await this.headers(s.bank, row.country, visitor);
      const present = Object.keys(extra).length > 0;
      if (!present) {
        // Asked by hand: only a bank that said "too many" is left alone.
        const resting = row.last_error === LIMITED && !!row.retry_after && Date.parse(row.retry_after) > this.now().getTime();
        if (resting || !s.readsLeft) {
          errors.push(`${s.bank} : ${resting ? "la banque demande d'attendre un peu avant la prochaine lecture." : "les quatre lectures du jour sont faites, la suite viendra demain."}`);
          continue;
        }
        this.db.prepare("UPDATE budget_bank_sessions SET reads = CASE WHEN reads_day = ? THEN reads + 1 ELSE 1 END, reads_day = ? WHERE id = ?").run(today, today, s.id);
      }
      try {
        let n = 0;
        for (const a of linked) n += await this.syncAccount(a.hash, extra);
        added += n;
        this.db.prepare("UPDATE budget_bank_sessions SET last_sync_at = ?, last_error = NULL, retry_after = NULL, last_added = ? WHERE id = ?").run(this.now().toISOString(), n, s.id);
      } catch (e) {
        const msg = e instanceof BankError || e instanceof BudgetError ? e.message : "La synchronisation a échoué.";
        errors.push(`${s.bank} : ${msg}`);
        const limited = e instanceof BankError && e.status === 429;
        this.db
          .prepare("UPDATE budget_bank_sessions SET last_error = ?, status = ?, retry_after = ? WHERE id = ?")
          .run(msg, e instanceof BankError && ENDED.has(e.code) ? "expired" : "ok", new Date(this.now().getTime() + (limited ? REST_MS : RETRY_MS)).toISOString(), s.id);
      }
    }
    return { added, errors };
  }
  private async syncAccount(hash: string, extra: Record<string, string>): Promise<number> {
    const a = this.db.prepare("SELECT * FROM budget_bank_accounts WHERE hash = ?").get(hash) as { uid: string; account_id: string; synced_to: string | null };
    const path = `/accounts/${encodeURIComponent(a.uid)}`;
    const base = a.synced_to ? `date_from=${addDays(a.synced_to, -OVERLAP)}` : "strategy=longest";
    const rows: RawRow[] = [];
    const seen = new Set<string>();
    let key: string | null | undefined;
    do {
      const page = await this.call<{ transactions: Transaction[]; continuation_key?: string | null }>("GET", `${path}/transactions?${base}${key ? `&continuation_key=${encodeURIComponent(key)}` : ""}`, undefined, undefined, extra);
      for (const t of page.transactions) {
        const r = toRow(t);
        if (r) rows.push(r);
      }
      key = page.continuation_key;
      // Half a list would look like a complete one: better to fail and start again later.
      if (key && (seen.has(key) || seen.size > 500)) throw new BankError(502, "", "La banque renvoie sans fin la même page.");
      if (key) seen.add(key);
    } while (key);
    const { balances } = await this.call<{ balances: { balance_type: string; balance_amount: Amount; reference_date?: string | null }[] }>("GET", `${path}/balances`, undefined, undefined, extra);
    const today = localDate(this.now());
    const first = this.budget.isFirstImport(a.account_id);
    // Booked balances match booked transactions; the others include payments still pending.
    const booked = balances.find((b) => b.balance_type === "CLBD") ?? balances.find((b) => b.balance_type === "ITBD");
    const b = booked ?? (first ? balances[0] : undefined);
    const cents = b && parseCents(Number(b.balance_amount.amount).toFixed(2));
    const day = b?.reference_date && isDay(b.reference_date) && b.reference_date <= today ? b.reference_date : today;
    // The user may have unlinked or moved it during the calls.
    if ((this.db.prepare("SELECT account_id FROM budget_bank_accounts WHERE hash = ?").get(hash) as { account_id: string | null } | undefined)?.account_id !== a.account_id) return 0;
    const r = await this.budget.ingestSlowly(a.account_id, "bank", "", rows, { balance: typeof cents === "number" ? { cents, date: day } : null, setOpening: true });
    // Nothing new: no line in the list of imports.
    if (!r.import.added && !first) this.db.prepare("DELETE FROM budget_imports WHERE id = ?").run(r.import.id);
    this.db.prepare("UPDATE budget_bank_accounts SET synced_to = ? WHERE hash = ?").run(today, hash);
    return r.import.added;
  }
}

/** An address of the internet, not one of the house or of a private network. */
export function isPublic(ip: string): boolean {
  const v4 = /^(?:::ffff:)?(\d+)\.(\d+)\.\d+\.\d+$/i.exec(ip);
  if (!v4) return /^[23][0-9a-f]{3}:/i.test(ip);
  const [a, b] = [Number(v4[1]), Number(v4[2])];
  return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168));
}

const LIMITED = "La banque limite le nombre de lectures par jour : la suite viendra à la prochaine synchronisation.";
function explain(status: number, code: string, message: string): string {
  if (ENDED.has(code)) return "L'accès a expiré ou a été retiré : reconnecte la banque.";
  if (status === 429) return LIMITED;
  if (code === "REDIRECT_URI_NOT_ALLOWED") return "L'adresse de retour n'est pas déclarée dans ton application Enable Banking.";
  if (code === "ASPSP_ERROR" || status >= 500) return "La banque a un problème passager : la lecture sera refaite plus tard.";
  if (code === "PSU_HEADER_NOT_PROVIDED") return "La banque veut que tu sois devant l'écran : relance la lecture depuis Nocturne.";
  if (code === "ASPSP_TIMEOUT" || status === 408) return "La banque met trop de temps à répondre.";
  return `Enable Banking a refusé la demande (${status}${code ? `, ${code}` : ""}${message ? ` : ${message.slice(0, 160)}` : ""}).`;
}

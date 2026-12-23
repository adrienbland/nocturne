import type { BudgetBankState, BudgetInstitution } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { createCipheriv, createDecipheriv, createPrivateKey, randomBytes, sign } from "node:crypto";
import { daysBetween, localDate } from "../lib/time.js";
import { Budget, BudgetError } from "./budget.js";
import type { RawRow } from "./budget-import.js";
import { addDays, isDay, parseCents } from "./budget-money.js";
import { secretKey } from "./sso.js";

/**
 * Automatic sync through Enable Banking (https://enablebanking.com/docs/api/reference/): the user's own
 * application, in production restricted to the accounts they linked. Read only: accounts, balances,
 * booked transactions. The key is encrypted at rest and never leaves the server.
 */

const API = "https://api.enablebanking.com";
const SECRET = "budget.bank";
const PENDING = "budget.bank.pending";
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
  private banks: { at: number; country: string; list: (BudgetInstitution & { maxConsent: number })[] } | null = null;
  constructor(
    private db: Database.Database,
    private budget: Budget,
    private dataDir: string,
    private base = process.env.ENABLE_BANKING_URL || API,
    private now: () => Date = () => new Date(),
  ) {}

  // ── Secrets ──
  private read(): Credentials | null {
    const row = this.db.prepare("SELECT value FROM app_state WHERE key = ?").get(SECRET) as { value: string } | undefined;
    if (!row) return null;
    try {
      const [iv, tag, enc] = row.value.split(".").map((x) => Buffer.from(x, "base64"));
      const d = createDecipheriv("aes-256-gcm", secretKey(this.dataDir), iv!);
      d.setAuthTag(tag!);
      return JSON.parse(Buffer.concat([d.update(enc!), d.final()]).toString("utf8")) as Credentials;
    } catch {
      return null;
    }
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
    const iv = randomBytes(12);
    const ci = createCipheriv("aes-256-gcm", secretKey(this.dataDir), iv);
    const enc = Buffer.concat([ci.update(JSON.stringify(c), "utf8"), ci.final()]);
    this.db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(SECRET, [iv, ci.getAuthTag(), enc].map((b) => b.toString("base64")).join("."));
    this.banks = null;
  }
  clearCredentials() {
    this.db.prepare("DELETE FROM app_state WHERE key IN (?, ?)").run(SECRET, PENDING);
  }

  private async call<T>(method: "GET" | "POST" | "DELETE", path: string, body?: object, c = this.read()): Promise<T> {
    if (!c) throw new BudgetError("Ajoute d'abord l'identifiant et la clé Enable Banking.", 409);
    let res: Response;
    try {
      res = await fetch(`${this.base}${path}`, {
        method,
        headers: { authorization: `Bearer ${makeJwt(c, this.now().getTime())}`, ...(body ? { "content-type": "application/json" } : {}) },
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
    return (await this.list(country)).map(({ maxConsent: _, ...b }) => b);
  }
  private async list(country: string) {
    if (this.banks && this.banks.country === country && this.now().getTime() - this.banks.at < 86_400_000) return this.banks.list;
    const r = await this.call<{ aspsps: { name: string; country: string; logo?: string; beta?: boolean; psu_types?: string[]; maximum_consent_validity?: number }[] }>("GET", `/aspsps?country=${country}&psu_type=personal&service=AIS`);
    const list = r.aspsps
      .filter((b) => !b.psu_types || b.psu_types.includes("personal"))
      .map((b) => ({ name: b.name, country: b.country, logo: /^https:\/\//.test(b.logo ?? "") ? b.logo! : null, beta: !!b.beta, maxConsent: b.maximum_consent_validity ?? 90 * 86_400 }))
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
    const accounts = this.db.prepare("SELECT * FROM budget_bank_accounts ORDER BY name").all() as { hash: string; session_id: string; name: string; iban_end: string; currency: string; account_id: string | null }[];
    const today = localDate(this.now());
    return {
      configured: !!c,
      appId: c?.appId ?? null,
      sessions: (this.db.prepare("SELECT * FROM budget_bank_sessions ORDER BY created_at").all() as { id: string; bank: string; valid_until: string; status: "ok" | "expired"; last_sync_at: string | null; last_error: string | null }[]).map((s) => ({
        id: s.id,
        bank: s.bank,
        validUntil: s.valid_until,
        daysLeft: Math.max(0, daysBetween(today, localDate(new Date(s.valid_until)))),
        status: Date.parse(s.valid_until) <= this.now().getTime() ? "expired" : s.status,
        lastSyncAt: s.last_sync_at,
        lastError: s.last_error,
        accounts: accounts.filter((a) => a.session_id === s.id).map((a) => ({ hash: a.hash, name: a.name, ibanEnd: a.iban_end, currency: a.currency, accountId: a.account_id })),
      })),
    };
  }

  // ── Sync ──
  /** One at a time: a second call waits for the first. */
  sync(): Promise<{ added: number; errors: string[] }> {
    return (this.running ??= this.run().finally(() => (this.running = null)));
  }
  private async run() {
    let added = 0;
    const errors: string[] = [];
    for (const s of this.state().sessions) {
      const linked = s.accounts.filter((a) => a.accountId);
      if (s.status === "expired" || !linked.length) continue;
      try {
        for (const a of linked) added += await this.syncAccount(a.hash);
        this.db.prepare("UPDATE budget_bank_sessions SET last_sync_at = ?, last_error = NULL WHERE id = ?").run(this.now().toISOString(), s.id);
      } catch (e) {
        const msg = e instanceof BankError || e instanceof BudgetError ? e.message : "La synchronisation a échoué.";
        errors.push(`${s.bank} : ${msg}`);
        this.db.prepare("UPDATE budget_bank_sessions SET last_error = ?, status = ? WHERE id = ?").run(msg, e instanceof BankError && ENDED.has(e.code) ? "expired" : "ok", s.id);
      }
    }
    return { added, errors };
  }
  /** No PSU header is sent: every fetch counts as a background one (most banks allow four a day). */
  private async syncAccount(hash: string): Promise<number> {
    const a = this.db.prepare("SELECT * FROM budget_bank_accounts WHERE hash = ?").get(hash) as { uid: string; account_id: string; synced_to: string | null };
    const path = `/accounts/${encodeURIComponent(a.uid)}`;
    const base = a.synced_to ? `date_from=${addDays(a.synced_to, -OVERLAP)}` : "strategy=longest";
    const rows: RawRow[] = [];
    const seen = new Set<string>();
    let key: string | null | undefined;
    do {
      const page = await this.call<{ transactions: Transaction[]; continuation_key?: string | null }>("GET", `${path}/transactions?${base}${key ? `&continuation_key=${encodeURIComponent(key)}` : ""}`);
      for (const t of page.transactions) {
        const r = toRow(t);
        if (r) rows.push(r);
      }
      key = page.continuation_key;
      // Half a list would look like a complete one: better to fail and start again later.
      if (key && (seen.has(key) || seen.size > 500)) throw new BankError(502, "", "La banque renvoie sans fin la même page.");
      if (key) seen.add(key);
    } while (key);
    const { balances } = await this.call<{ balances: { balance_type: string; balance_amount: Amount; reference_date?: string | null }[] }>("GET", `${path}/balances`);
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

function explain(status: number, code: string, message: string): string {
  if (ENDED.has(code)) return "L'accès a expiré ou a été retiré : reconnecte la banque.";
  if (status === 429) return "La banque limite le nombre de lectures par jour : la suite viendra à la prochaine synchronisation.";
  if (code === "REDIRECT_URI_NOT_ALLOWED") return "L'adresse de retour n'est pas déclarée dans ton application Enable Banking.";
  if (code === "ASPSP_TIMEOUT" || status === 408) return "La banque met trop de temps à répondre.";
  return `Enable Banking a refusé la demande (${status}${code ? `, ${code}` : ""}${message ? ` : ${message.slice(0, 160)}` : ""}).`;
}

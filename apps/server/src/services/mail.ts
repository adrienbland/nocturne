import type { ConvocationParse, MailItem, MailItemStatus, MailStatus, MailSyncResult } from "@nocturne/shared";
import type Database from "better-sqlite3";
import { ImapFlow, type SearchObject } from "imapflow";
import { simpleParser } from "mailparser";
import { randomUUID } from "node:crypto";
import type { MailConfig } from "../config.js";
import { createExam, listExams } from "../routes/exams.js";
import { PLANNED } from "./exam-dates.js";
import { parseConvocation } from "./convocation.js";
import { extractPdf } from "./inbox.js";
import type { LibraryIndex } from "./library.js";

/**
 * Reads exam notices from a mailbox over IMAP (read-only: nothing is marked, moved or deleted),
 * and turns the complete ones into exams with a revision boss. Incomplete ones, cancellations
 * and reschedules wait for a confirmation in the app.
 */

export interface RawMail {
  messageId: string;
  uid: number;
  date: Date;
  from: string;
  subject: string;
  text: string;
  pdfs: Uint8Array[];
  /** The receiving server says SPF/DKIM/DMARC failed (spoofing): never auto-create from it. */
  unverified?: boolean;
  /** Newsletter / mailing list (List-Unsubscribe, Precedence: bulk). */
  bulk?: boolean;
}

export interface MailDeps {
  index: () => LibraryIndex;
  notify?: (text: string) => Promise<void>;
  now?: () => Date;
}

const FIRST_RUN_DAYS = 120;
// Cancellation / new date. Narrow on purpose: "en cas de changement de salle" in a normal notice must not match.
const CHANGE_RE = /\bannul|\breport[ée]e?s?\b|reprogramm|d[ée]plac[ée]|nouvelle date|\bcancel|reschedul|postpone/i;
const MAX_MESSAGE_BYTES = 15 * 1024 * 1024;
const RUN_TIMEOUT_MS = 3 * 60_000;
const PDF_TIMEOUT_MS = 20_000;
const STEPS = { revise: "Réviser", paper: "Faire une annale", sheet: "Fiche de synthèse" };

// ── state ───────────────────────────────────────────────────

const getState = (db: Database.Database, key: string) =>
  (db.prepare("SELECT value FROM app_state WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? null;
const setState = (db: Database.Database, key: string, value: string | null) =>
  value === null
    ? db.prepare("DELETE FROM app_state WHERE key = ?").run(key)
    : db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(key, value);

interface MailRow {
  id: string;
  received_at: string;
  from_addr: string;
  subject: string;
  excerpt: string;
  parsed_json: string;
  status: MailItemStatus;
  reason: string | null;
  exam_id: string | null;
}

export function listMailItems(db: Database.Database, where = "1 = 1", params: unknown[] = []): MailItem[] {
  return (db.prepare(`SELECT * FROM mail_items WHERE ${where} ORDER BY received_at DESC LIMIT 100`).all(...params) as MailRow[]).map((r) => ({
    id: r.id,
    receivedAt: r.received_at,
    from: r.from_addr,
    subject: r.subject,
    excerpt: r.excerpt,
    parsed: JSON.parse(r.parsed_json) as ConvocationParse,
    status: r.status,
    reason: r.reason,
    examId: r.exam_id,
  }));
}

// ── decision ────────────────────────────────────────────────

const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString();
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Forwarded mails repeat the original headers ("Envoyé : lundi 8 décembre…"): their date is not the exam's. */
export function stripHeaders(text: string) {
  return text
    .split("\n")
    .filter((l) => !/^\s*[>*]*\s*(envoy[ée]|sent|date|de|from|[àa]|to|cc|objet|subject|re[çc]u)\s*:/i.test(l))
    .filter((l) => !/^\s*(le .{0,60}\d{4}.{0,40}a [ée]crit|on .{0,80} wrote)\s*:?\s*$/i.test(l))
    .filter((l) => !/-{3,}\s*(message (transf[ée]r[ée]|d'origine)|forwarded message|original message)/i.test(l))
    .join("\n");
}

const GENERIC = new Set([
  "convocation",
  "examen",
  "epreuve",
  "voir",
  "piece",
  "pieces",
  "jointe",
  "jointes",
  "ci",
  "joint",
  "votre",
  "vos",
  "la",
  "le",
  "les",
  "de",
  "a",
  "au",
  "aux",
  "l",
  "d",
  "pour",
  "en",
  "rappel",
  "important",
  "info",
  "information",
]);
const meaningful = (s: string) =>
  norm(s)
    .split(" ")
    .filter((w) => w.length > 1 && !GENERIC.has(w)).length >= 1;
const tidyTitle = (t: string) =>
  t
    .replace(/^convocation\s*(:|-|à|au|aux|pour)?\s*(l['’]\s*)?/i, "")
    .replace(/^([ée]preuve|examen)\s*([ée]crite?|orale?)?\s*:\s*/i, "")
    .trim()
    .slice(0, 120) || t;

function cleanSubject(subject: string) {
  return subject
    .replace(/^((re|fw|fwd|tr)\s*:\s*)+/i, "")
    .replace(/^\[[^\]]*\]\s*/, "")
    .trim();
}

/** Units of the block that are already done: what the exam most likely covers. */
function finishedUnits(index: LibraryIndex, group: number | null) {
  if (group === null) return [];
  return [...index.units.values()]
    .filter((u) => u.group === group && u.number !== null && (u.hasReturn || /termin|done|fini/i.test(u.status ?? "")))
    .sort((a, b) => a.number! - b.number!);
}

/** Finds "bloc SI" / "bloc sciences fondamentales" among the library's blocks by their titles. */
function groupByName(index: LibraryIndex, text: string): number | null {
  const m = /\bbloc\s+([^\-–,:;()\n]{2,50})/i.exec(text);
  if (!m) return null;
  const want = norm(m[1]!)
    .split(" ")
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w));
  if (!want.length) return null;
  const groups = (index.overview?.groups ?? []).filter((g) => g.number !== null);
  const hit = groups.find((g) => {
    const words = new Set(norm(`${g.title} ${g.label}`).split(" "));
    return want.every((w) => words.has(w));
  });
  return hit?.number ?? null;
}

const STRONG_RE = /convoc|vous (?:[êe]tes|serez) convoqu/i;
const EXAM_SUBJECT_RE = /cctl|examen|[ée]preuve|partiel|soutenance|\boral\b|\bexams?\b/i;

/** Is this mail about an exam at all? Newsletters and adverts mentioning "examen" are not. */
export function relevance(subject: string, text: string, bulk = false): "strong" | "weak" | null {
  const strong = /convoc/i.test(subject) || STRONG_RE.test(text.slice(0, 3000));
  if (bulk && !/convoc/i.test(subject)) return null;
  if (strong) return "strong";
  return EXAM_SUBJECT_RE.test(subject) && /convoc|salle|horaire|\d{1,2}\s*h\s*\d{0,2}/i.test(text) ? "weak" : null;
}

/** Stores one mail and creates the exam when it is complete. Idempotent on Message-ID. */
export function processMail(db: Database.Database, deps: MailDeps, mail: RawMail, pdfText = ""): MailItem | null {
  if (db.prepare("SELECT 1 FROM mail_items WHERE message_id = ?").get(mail.messageId)) return null;

  const subject = cleanSubject(mail.subject);
  const rel = relevance(subject, `${stripHeaders(mail.text)}\n${pdfText}`, mail.bulk);
  if (!rel) return null; // not stored: unrelated mails stay out of the database
  const body = [subject, stripHeaders(mail.text), pdfText].filter(Boolean).join("\n");
  const parsed = parseConvocation(body, mail.date);
  // A generic subject ("Convocation examen - voir pièce jointe") says nothing: take the title from the text or the PDF.
  const fromBody = parseConvocation([stripHeaders(mail.text), pdfText].join("\n"), mail.date).title;
  parsed.title = tidyTitle((meaningful(subject) ? parsed.title : fromBody || parsed.title) || subject);
  if (parsed.group === null) {
    parsed.group = groupByName(deps.index(), `${subject}\n${mail.text.slice(0, 2000)}`);
    if (parsed.group !== null) parsed.found.push("group");
  }

  const now = deps.now?.() ?? new Date();
  let status: MailItemStatus = "pending";
  let reason: string | null = "incomplete";
  let examId: string | null = null;

  const repeat = (listMailItems(db, "status = 'pending'") as MailItem[]).find(
    (m) => norm(m.subject) === norm(subject) && m.parsed.startsAt === parsed.startsAt,
  );
  if (repeat) {
    // The same notice again (reminder, second forward): one card is enough.
    status = "duplicate";
    reason = "duplicate";
  } else if (CHANGE_RE.test(subject) || CHANGE_RE.test(stripHeaders(mail.text).slice(0, 400))) {
    reason = "change";
  } else if (mail.unverified) {
    reason = "unverified";
  } else if (rel === "strong" && parsed.startsAt && parsed.found.includes("time")) {
    // Same exam told twice: same day and same title, or same start and same room (two groups at 9:00 are two exams).
    const dup = listExams(db).find(
      (e) =>
        sameDay(e.startsAt, parsed.startsAt!) &&
        (norm(e.title) === norm(parsed.title!) || (e.startsAt === parsed.startsAt && (e.room ?? "") === (parsed.room ?? ""))),
    );
    // An exam planned from the school's dates table (same block, same day): the notice completes it.
    const planned = listExams(db).find(
      (e) => e.notes?.includes(PLANNED) && e.group !== null && e.group === parsed.group && sameDay(e.startsAt, parsed.startsAt!),
    );
    if (Date.parse(parsed.startsAt) < now.getTime()) {
      status = "past";
      reason = "past";
    } else if (planned) {
      status = "created";
      reason = null;
      examId = planned.id;
    } else if (dup) {
      status = "duplicate";
      reason = "duplicate";
      examId = dup.id;
    } else {
      status = "created";
      reason = null;
    }
  }

  const id = randomUUID();
  // Exam and mail row together: a crash between the two can neither lose the mail nor create the exam twice.
  db.transaction(() => {
    if (status === "created" && examId) {
      const e = listExams(db).find((x) => x.id === examId)!;
      const notes = [
        parsed.items?.length ? `Épreuves :\n${parsed.items.map((i) => `• ${i.replace(/\p{Co}/gu, "").trim()}`).join("\n")}` : "",
        (e.notes ?? "")
          .replace(PLANNED, "")
          .replace(/^Épreuves : .*$/m, "")
          .trim(),
        `Mail du ${mail.date.toLocaleDateString("fr-FR")} : « ${subject} »`,
      ]
        .filter(Boolean)
        .join("\n\n");
      db.prepare("UPDATE exams SET title = ?, starts_at = ?, duration_min = COALESCE(?, duration_min), room = COALESCE(?, room), notes = ? WHERE id = ?").run(
        parsed.title!,
        new Date(parsed.startsAt!).toISOString(),
        parsed.durationMin ?? null,
        parsed.room ?? null,
        notes,
        examId,
      );
      db.prepare("UPDATE boss_fights SET due_at = ?, title = ? WHERE id = (SELECT boss_id FROM exams WHERE id = ?)").run(
        new Date(parsed.startsAt!).toISOString(),
        parsed.title!,
        examId,
      );
    } else if (status === "created") {
      const units = finishedUnits(deps.index(), parsed.group);
      const exam = createExam(db, {
        title: parsed.title!,
        kind: parsed.kind,
        startsAt: parsed.startsAt!,
        durationMin: parsed.durationMin,
        room: parsed.room,
        group: parsed.group,
        unitIds: units.map((u) => u.id),
        notes: [
          parsed.items?.length ? `Épreuves :\n${parsed.items.map((i) => `• ${i.replace(/\p{Co}/gu, "").trim()}`).join("\n")}` : "",
          `Mail du ${mail.date.toLocaleDateString("fr-FR")} : « ${subject} »`,
        ]
          .filter(Boolean)
          .join("\n\n"),
        bossSteps: [...units.map((u) => `${STEPS.revise} ${u.label}`), STEPS.paper, STEPS.sheet],
      });
      examId = exam.id;
    }
    db.prepare(
      "INSERT INTO mail_items (id, message_id, received_at, from_addr, subject, excerpt, parsed_json, status, reason, exam_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).run(
      id,
      mail.messageId,
      mail.date.toISOString(),
      mail.from,
      subject,
      [stripHeaders(mail.text), pdfText].join(" ").replace(/\s+/g, " ").trim().slice(0, 1200),
      JSON.stringify(parsed),
      status,
      reason,
      examId,
    );
  })();
  return listMailItems(db, "id = ?", [id])[0]!;
}

// ── IMAP ────────────────────────────────────────────────────

function searchQuery(cfg: MailConfig, lastUid: number | null, since: Date): SearchObject {
  // Subjects for every keyword; bodies only for the notice wording ("examen" in a body is mostly adverts).
  const kw = [...cfg.keywords.map((k) => ({ subject: k })), { body: "convoqu" }, { body: "convocation" }];
  const q: SearchObject = { or: kw };
  if (lastUid !== null) q.uid = `${lastUid + 1}:*`;
  else q.since = since;
  return q;
}

interface Fetched {
  mails: RawMail[];
  validity: string;
  maxUid: number;
}

/** Reads new matching mails. Does not move the cursor: the caller saves it once they are processed. */
async function fetchMails(cfg: MailConfig, db: Database.Database, now: Date): Promise<Fetched> {
  const client = new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: true,
    auth: { user: cfg.user, pass: cfg.password },
    logger: false,
    tls: cfg.insecure ? { rejectUnauthorized: false } : undefined,
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
  });
  // A dropped connection is reported here as well as on the pending command: without a listener it would crash the server.
  client.on("error", () => undefined);
  const deadline = setTimeout(() => client.close(), RUN_TIMEOUT_MS);
  try {
    await client.connect();
    const box = await client.mailboxOpen(cfg.folder, { readOnly: true });
    const validity = String(box.uidValidity);
    const saved = getState(db, "mail.uidvalidity") === validity ? getState(db, "mail.lastuid") : null;
    const lastUid = saved !== null && /^\d+$/.test(saved) ? Number(saved) : null;

    const found = (await client.search(searchQuery(cfg, lastUid, new Date(now.getTime() - FIRST_RUN_DAYS * 86_400_000)), { uid: true })) || [];
    const uids = found.filter((u) => lastUid === null || u > lastUid);
    const mails: RawMail[] = [];
    let maxUid = lastUid ?? 0;
    if (uids.length) {
      const small: number[] = [];
      for await (const msg of client.fetch(uids, { uid: true, size: true }, { uid: true })) {
        maxUid = Math.max(maxUid, msg.uid);
        if ((msg.size ?? 0) <= MAX_MESSAGE_BYTES) small.push(msg.uid);
      }
      if (small.length)
        for await (const msg of client.fetch(small, { source: true, uid: true }, { uid: true })) {
          if (!msg.source) continue;
          const m = await simpleParser(msg.source);
          const from = m.from?.value[0]?.address?.toLowerCase() ?? "";
          if (cfg.from.length && !cfg.from.some((f) => from === f || from.endsWith(f.startsWith("@") ? f : `@${f}`))) continue;
          const auth = [m.headers.get("authentication-results")].flat().filter(Boolean).join(" ").toLowerCase();
          mails.push({
            messageId: m.messageId ?? `uid:${validity}:${msg.uid}`,
            uid: msg.uid,
            date: m.date ?? now,
            from,
            subject: m.subject ?? "",
            text: (m.text || (typeof m.html === "string" ? m.html.replace(/<(style|script)[\s\S]*?<\/\1>|<[^>]+>/gi, " ") : "")).slice(0, 20_000),
            pdfs: m.attachments
              .filter((a) => a.contentType === "application/pdf" || /\.pdf$/i.test(a.filename ?? ""))
              .slice(0, 3)
              .map((a) => new Uint8Array(a.content)),
            unverified: /(dmarc|spf)=fail/.test(auth) && !/dkim=pass/.test(auth),
            bulk: m.headers.has("list-unsubscribe") || /bulk|list|junk/i.test(String(m.headers.get("precedence") ?? "")),
          });
        }
    }
    return { mails, validity, maxUid: maxUid || box.uidNext - 1 };
  } finally {
    clearTimeout(deadline);
    await client.logout().catch(() => client.close());
  }
}

const withTimeout = <T>(p: Promise<T>, ms: number, fallback: T) => Promise.race([p, new Promise<T>((r) => setTimeout(() => r(fallback), ms).unref())]);

// ── scheduler ───────────────────────────────────────────────

export function mask(user: string) {
  const [name, domain] = user.split("@");
  if (!name || !domain) return user ? "•••" : null;
  return `${name.slice(0, 2)}${"•".repeat(Math.max(1, name.length - 2))}@${domain}`;
}

export function createMailWatcher(db: Database.Database, cfg: MailConfig, deps: MailDeps) {
  const configured = Boolean(cfg.user && cfg.password);
  let running: Promise<MailSyncResult> | null = null;
  let timer: NodeJS.Timeout | null = null;
  let first: NodeJS.Timeout | null = null;

  const sync = (): Promise<MailSyncResult> => {
    if (!configured) return Promise.resolve({ checked: 0, created: 0, pending: 0, error: "not-configured" });
    running ??= withTimeout(
      (async (): Promise<MailSyncResult> => {
        const now = deps.now?.() ?? new Date();
        try {
          const { mails, validity, maxUid } = await fetchMails(cfg, db, now);
          let created = 0;
          let pending = 0;
          let failed = 0;
          for (const m of mails) {
            let item: MailItem | null;
            try {
              const pdfText = (
                await Promise.all(
                  m.pdfs.map((b) =>
                    withTimeout(
                      extractPdf(b).then((x) => x.text),
                      PDF_TIMEOUT_MS,
                      "",
                    ).catch(() => ""),
                  ),
                )
              ).join("\n");
              item = processMail(db, deps, m, pdfText);
            } catch {
              failed++; // one bad mail does not stop the others; it is retried next time (cursor kept below it)
              continue;
            }
            if (!item) continue;
            if (item.status === "created") {
              created++;
              const e = listExams(db, "e.id = ?", [item.examId])[0];
              if (e && deps.notify) {
                const when = new Date(e.startsAt).toLocaleString("fr-FR", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  hour: "2-digit",
                  minute: "2-digit",
                });
                await deps.notify(`📜 Nouvel examen : **${e.title}**, ${when}${e.room ? `, salle ${e.room}` : ""}. Boss de révision créé.`).catch(() => {});
              }
            } else if (item.status === "pending") {
              pending++;
              if (deps.notify) await deps.notify(`📨 Convocation à vérifier dans Nocturne : « ${item.subject} »`).catch(() => {});
            }
          }
          // The cursor only moves once every mail is stored; on a failure the next run reads them again
          // (already stored ones are skipped by Message-ID).
          if (!failed) {
            setState(db, "mail.uidvalidity", validity);
            setState(db, "mail.lastuid", String(maxUid));
          }
          setState(db, "mail.lastrun", now.toISOString());
          setState(db, "mail.lasterror", failed ? `${failed} mail(s) unreadable` : null);
          return { checked: mails.length, created, pending, error: failed ? "partial" : null };
        } catch (e) {
          const msg = describeError(e);
          setState(db, "mail.lastrun", now.toISOString());
          setState(db, "mail.lasterror", msg);
          return { checked: 0, created: 0, pending: 0, error: msg };
        }
      })(),
      RUN_TIMEOUT_MS + 30_000,
      { checked: 0, created: 0, pending: 0, error: "timeout" },
    ).finally(() => {
      running = null;
    });
    return running;
  };

  return {
    sync,
    status: (notify: boolean): MailStatus => ({
      configured,
      account: configured ? mask(cfg.user) : null,
      folder: cfg.folder,
      pollMinutes: cfg.pollMinutes,
      lastRunAt: getState(db, "mail.lastrun"),
      lastError: getState(db, "mail.lasterror"),
      running: running !== null,
      pending: (db.prepare("SELECT COUNT(*) AS n FROM mail_items WHERE status = 'pending'").get() as { n: number }).n,
      notify,
    }),
    start() {
      if (!configured || timer) return;
      first = setTimeout(() => void sync(), 20_000);
      timer = setInterval(() => void sync(), cfg.pollMinutes * 60_000);
      first.unref();
      timer.unref();
    },
    stop() {
      if (first) clearTimeout(first);
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}

/** A short, safe message: never the password, never a stack. */
function describeError(e: unknown): string {
  const err = e as { authenticationFailed?: boolean; code?: string; responseText?: string; message?: string };
  if (err.authenticationFailed || /AUTHENTICATIONFAILED|Invalid credentials/i.test(err.responseText ?? err.message ?? "")) return "auth";
  if (err.code === "ENOTFOUND" || err.code === "ECONNREFUSED" || err.code === "ETIMEDOUT" || /timeout/i.test(err.message ?? "")) return "network";
  if (/Mailbox doesn't exist|NONEXISTENT|Unknown Mailbox/i.test(err.responseText ?? err.message ?? "")) return "folder";
  return (err.message ?? "error").slice(0, 160);
}

export async function discordNotify(url: string, content: string) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`discord ${res.status}`);
}

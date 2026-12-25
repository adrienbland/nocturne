import type { ExamItem, MailItem, MailStatus, MailSyncResult } from "@nocturne/shared";
import { dtf } from "../lib/intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT, type MessageKey } from "../i18n";
import { api } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { getPrefs } from "../lib/prefs";
import { useExams } from "../lib/queries";
import { Icon } from "./Icon";

export const useMailStatus = () => useQuery({ queryKey: ["mail", "status"], queryFn: () => api<MailStatus>("/api/mail/status"), refetchInterval: 60_000 });
const useMailItems = (enabled: boolean) => useQuery({ queryKey: ["mail", "items"], queryFn: () => api<MailItem[]>("/api/mail/items"), enabled });

const fmtWhen = (iso: string, withTime: boolean) =>
  dtf(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { weekday: "short", day: "numeric", month: "short", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) }).format(new Date(iso));

/** Mail pick-up status, "check now", and the notices that need a decision. */
export function MailPanel({ onCreate, onEdit }: { onCreate: (m: MailItem) => void; onEdit: (e: ExamItem) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const status = useMailStatus();
  const items = useMailItems(Boolean(status.data?.configured));
  const exams = useExams();
  // For a reschedule / cancellation: the exam it most likely talks about (same day, else closest title).
  const concerned = (m: MailItem) => {
    const list = exams.data ?? [];
    const day = m.parsed.startsAt && new Date(m.parsed.startsAt).toDateString();
    const words = (s: string) => new Set(s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 3));
    const mw = words(`${m.subject} ${m.excerpt.slice(0, 300)}`);
    return (
      list.find((e) => day && new Date(e.startsAt).toDateString() === day) ??
      list.map((e) => ({ e, n: [...words(e.title)].filter((w) => mw.has(w)).length })).sort((a, b) => b.n - a.n).find((x) => x.n > 0)?.e
    );
  };
  const [result, setResult] = useState<MailSyncResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);

  if (!status.data) return null;
  const s = status.data;

  const sync = async () => {
    setBusy(true);
    try {
      setResult(await api<MailSyncResult>("/api/mail/sync", { method: "POST" }));
      await qc.invalidateQueries();
    } catch (e) {
      setResult({ checked: 0, created: 0, pending: 0, error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const dismiss = async (id: string) => {
    await api(`/api/mail/items/${id}/dismiss`, { method: "POST" });
    await qc.invalidateQueries({ queryKey: ["mail"] });
  };

  if (!s.configured)
    return (
      <div className="mb-8 text-sm">
        <div className="flex flex-wrap items-center gap-x-4">
          <p className="text-ivory-400">{t("mail.off")}</p>
          <button className="link inline-flex min-h-10 items-center" onClick={() => setHelp((v) => !v)} aria-expanded={help}>
            {help ? t("common.close") : t("mail.how")}
          </button>
        </div>
        {help && (
          <ol className="panel mt-2 max-w-2xl list-decimal space-y-2 py-4 pl-9 pr-5 text-sm leading-relaxed text-ivory-300">
            <li>{t("mail.step1")}</li>
            <li>{t("mail.step2")}</li>
            <li>
              {t("mail.step3")}
              <code className="mt-1.5 block whitespace-pre rounded-md bg-ink-950 px-3 py-2 font-mono text-[12px] text-ivory-200">{"MAIL_IMAP_USER=…\nMAIL_IMAP_PASSWORD=…"}</code>
            </li>
            <li>{t("mail.step4")}</li>
          </ol>
        )}
      </div>
    );

  const pending = (items.data ?? []).filter((m) => m.status === "pending");
  const errorKey = s.lastError ? (["auth", "network", "folder"].includes(s.lastError) ? (`mail.err.${s.lastError}` as MessageKey) : null) : null;

  return (
    <section className="mb-10" aria-labelledby="mail-title">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-1">
        <h2 id="mail-title" className="flex items-center gap-2 text-sm text-ivory-200">
          <span className={`size-2 rounded-full ${s.lastError ? "bg-crimson-500" : "bg-sage-400"}`} aria-hidden="true" />
          {t("mail.on", { account: s.account ?? "", folder: s.folder })}
        </h2>
        <span className="text-[13px] text-ivory-400">
          {s.lastRunAt ? t("mail.last", { ago: fmtAgo(s.lastRunAt), n: s.pollMinutes }) : t("mail.never")}
        </span>
        <button className="pill-line ml-auto" onClick={() => void sync()} disabled={busy || s.running}>
          <Icon name="refresh" className={`size-4 ${busy ? "animate-spin" : ""}`} />
          {busy ? t("mail.checking") : t("mail.check")}
        </button>
      </div>

      {s.lastError && (
        <p className="mt-3 text-sm text-crimson-300" role="alert">
          {errorKey ? t(errorKey) : t("mail.err.other", { e: s.lastError })}
        </p>
      )}
      {result?.error && !s.lastError && (
        <p className="mt-3 text-sm text-crimson-300" role="alert">{t("mail.err.other", { e: result.error })}</p>
      )}
      {result && !result.error && (
        <p className="mt-3 text-sm text-ivory-400" role="status">
          {result.checked === 0 ? t("mail.none") : t("mail.result", { c: result.created, p: result.pending, n: result.checked })}
        </p>
      )}

      {pending.length > 0 && (
        <ul className="mt-4 space-y-3">
          {pending.map((m) => (
            <li key={m.id} className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
              <Icon name="exam" className="mt-0.5 hidden size-5 shrink-0 text-ivory-500 sm:block" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`chip ${m.reason === "incomplete" ? "" : "!text-ember-400"}`}>
                    {t(m.reason === "change" ? "mail.reason.change" : m.reason === "unverified" ? "mail.reason.unverified" : "mail.reason.incomplete")}
                  </span>
                  <span className="text-[13px] text-ivory-400">{t("mail.received", { d: fmtWhen(m.receivedAt, false) })}</span>
                </div>
                <p className="title mt-2 break-words text-base text-ivory-50">{m.subject}</p>
                <p className="mt-1 text-sm text-ivory-300">
                  {[
                    m.parsed.startsAt && fmtWhen(m.parsed.startsAt, m.parsed.found.includes("time")),
                    m.parsed.room,
                    m.parsed.group !== null && t("mail.block", { n: m.parsed.group }),
                  ]
                    .filter(Boolean)
                    .join(", ") || t("mail.nothing")}
                </p>
                <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ivory-500">{m.excerpt}</p>
              </div>
              <div className="flex shrink-0 gap-2">
                {m.reason === "change" && concerned(m) ? (
                  <button className="pill-red" onClick={() => onEdit(concerned(m)!)} title={concerned(m)!.title}>{t("mail.update")}</button>
                ) : (
                  <button className={`${m.reason === "change" ? "pill-line" : "pill-red"}`} onClick={() => onCreate(m)}>{t("mail.create")}</button>
                )}
                <button className="pill-ghost" onClick={() => void dismiss(m.id)}>{m.reason === "change" ? t("mail.noted") : t("mail.dismiss")}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

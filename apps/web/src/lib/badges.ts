import type { LibraryUnitSummary, MailItem } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api } from "./api";
import { useBosses, useContracts, useDeadlines, useExams, useLibrary } from "./queries";

/**
 * Small dots: what is new since the last visit (crimson), what is missing (amber), what is late (red).
 * "Seen" is remembered per area / unit in this browser (localStorage).
 */

export type Tone = "new" | "warn" | "alert";
export interface Badge {
  tone: Tone;
  count?: number;
  /** Why the dot is there (tooltip, attention list). */
  hint: string;
}

const KEY = "nocturne.seen";
type Seen = { at: Record<string, string>; exams: string[]; examsInit?: boolean };
let seen: Seen = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null") as Seen | null;
    if (s) return s;
  } catch {
    /* empty */
  }
  // First visit: everything counts as seen, so the dots only show what arrives from now on.
  const now = new Date().toISOString();
  return { at: { "*": now }, exams: [] };
})();
const listeners = new Set<() => void>();
const save = () => {
  localStorage.setItem(KEY, JSON.stringify(seen));
  listeners.forEach((l) => l());
};
export const useSeen = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => seen);
export const seenAt = (s: Seen, key: string) => s.at[key] ?? s.at["*"] ?? "";

export function markSeen(key: string) {
  const now = new Date().toISOString();
  if (seen.at[key] && Date.now() - Date.parse(seen.at[key]!) < 5000) return;
  seen = { ...seen, at: { ...seen.at, [key]: now } };
  save();
}
export function markExamsSeen(ids: string[]) {
  if (seen.examsInit && ids.every((id) => seen.exams.includes(id))) return;
  seen = { ...seen, examsInit: true, exams: [...new Set([...seen.exams, ...ids])].slice(-500) };
  save();
}

/* ── Units: what is missing ─────────────────────────────────────── */

export type Missing = "subject" | "note" | "return";
const today = () => new Date().toLocaleDateString("sv-SE");
const isDone = (u: LibraryUnitSummary) => !!u.status && /termin|done|fini|ma[iî]tris/i.test(u.status);

/** Only for units that have started (aller date passed, or something already filed). */
export function unitMissing(u: LibraryUnitSummary): Missing[] {
  if (u.number === null) return [];
  const started = (u.startsOn && u.startsOn <= today()) || u.fileCount + u.noteCount > 0 || isDone(u);
  if (!started) return [];
  const out: Missing[] = [];
  if (!u.hasSubject) out.push("subject");
  if (u.noteCount === 0) out.push("note");
  if (!u.hasReturn && ((u.endsOn && u.endsOn < today()) || isDone(u))) out.push("return");
  return out;
}

export const unitIsNew = (u: LibraryUnitSummary, s: Seen) => !!u.updatedAt && u.updatedAt > seenAt(s, `unit:${u.id}`) && u.updatedAt > seenAt(s, "courses");

/* ── Nav dots ───────────────────────────────────────────────────── */

const usePendingMail = () =>
  useQuery({ queryKey: ["mail", "items"], queryFn: () => api<MailItem[]>("/api/mail/items"), staleTime: 60_000, retry: false });

export interface Attention {
  key: string;
  tone: Tone;
  label: string;
  href: string;
}

/** Dots for the navigation, plus the list behind them (home "À voir"). */
export function useBadges(t: (k: string, v?: Record<string, string | number>) => string) {
  const s = useSeen();
  const lib = useLibrary().data;
  const examsQ = useExams();
  const exams = examsQ.data ?? [];
  const deadlines = useDeadlines().data ?? [];
  const contracts = useContracts().data ?? [];
  const bosses = useBosses().data ?? [];
  const mail = (usePendingMail().data ?? []).filter((m) => m.status === "pending");

  const items: Attention[] = [];
  const nav: Record<string, Badge | undefined> = {};

  // Courses: files to sort, new files, units missing something.
  const units = lib?.groups.flatMap((g) => g.units) ?? [];
  const newUnits = units.filter((u) => unitIsNew(u, s));
  const missing = units.map((u) => [u, unitMissing(u)] as const).filter(([, m]) => m.length);
  if (lib?.inboxCount) items.push({ key: "inbox", tone: "new", label: t("badge.inbox", { n: lib.inboxCount }), href: "/courses" });
  for (const u of newUnits.slice(0, 3)) items.push({ key: `new:${u.id}`, tone: "new", label: t("badge.unitNew", { unit: u.label }), href: `/courses/${u.id}` });
  for (const [u, m] of missing.slice(0, 4))
    items.push({ key: `miss:${u.id}`, tone: "warn", label: t("badge.unitMissing", { unit: u.label, what: m.map((x) => t(`badge.missing.${x}`)).join(", ") }), href: `/courses/${u.id}` });
  nav["/courses"] = lib?.inboxCount
    ? { tone: "new", count: lib.inboxCount, hint: t("badge.inbox", { n: lib.inboxCount }) }
    : newUnits.length
      ? { tone: "new", hint: t("badge.newFiles") }
      : missing.length
        ? { tone: "warn", count: missing.length, hint: t("badge.unitsMissing", { n: missing.length }) }
        : undefined;

  // Exams: notices waiting to be checked, new exams.
  const upcoming = exams.filter((e) => Date.parse(e.startsAt) > Date.now());
  const newExams = s.examsInit ? upcoming.filter((e) => !s.exams.includes(e.id)) : [];
  if (mail.length) items.push({ key: "mail", tone: "new", label: t("badge.mail", { n: mail.length }), href: "/exams" });
  for (const e of newExams.slice(0, 3)) items.push({ key: `exam:${e.id}`, tone: "new", label: t("badge.examNew", { title: e.title }), href: `/exams#exam-${e.id}` });
  const soon = upcoming.filter((e) => Date.parse(e.startsAt) - Date.now() < 3 * 86_400_000);
  for (const e of soon) items.push({ key: `soon:${e.id}`, tone: "alert", label: t("badge.examSoon", { title: e.title }), href: `/exams#exam-${e.id}` });
  nav["/exams"] = mail.length
    ? { tone: "new", count: mail.length, hint: t("badge.mail", { n: mail.length }) }
    : newExams.length
      ? { tone: "new", count: newExams.length, hint: t("badge.examsNew", { n: newExams.length }) }
      : soon.length
        ? { tone: "alert", hint: t("badge.examSoon", { title: soon[0]!.title }) }
        : undefined;

  // Deadlines: overdue (red), due within 2 days (amber).
  const open = deadlines.filter((d) => !d.completed);
  const late = open.filter((d) => d.urgency === "overdue");
  const critical = open.filter((d) => d.urgency === "critical");
  for (const d of late.slice(0, 3)) items.push({ key: `late:${d.id}`, tone: "alert", label: t("badge.late", { title: d.title }), href: "/deadlines" });
  nav["/deadlines"] = late.length
    ? { tone: "alert", count: late.length, hint: t("badge.lateN", { n: late.length }) }
    : critical.length
      ? { tone: "warn", count: critical.length, hint: t("badge.criticalN", { n: critical.length }) }
      : undefined;

  // Contracts carried over for 3+ days; enraged bosses.
  const stale = contracts.filter((c) => !c.completed && c.ageDays >= 3);
  nav["/contracts"] = stale.length ? { tone: "warn", count: stale.length, hint: t("badge.staleN", { n: stale.length }) } : undefined;
  const enraged = bosses.filter((b) => b.enraged && !b.defeated);
  nav["/bosses"] = enraged.length ? { tone: "alert", count: enraged.length, hint: t("badge.enragedN", { n: enraged.length }) } : undefined;

  const order: Record<Tone, number> = { alert: 0, new: 1, warn: 2 };
  items.sort((a, b) => order[a.tone] - order[b.tone]);
  return { nav, items, examIds: exams.map((e) => e.id), examsInit: !!s.examsInit, examsLoaded: examsQ.isSuccess };
}

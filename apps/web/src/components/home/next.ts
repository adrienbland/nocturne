import type { DayBlock, DeadlineItem } from "@nocturne/shared";
import { daysUntil, fmtShortDate, relativeDays, todayLocal } from "../../lib/date";
import type { Seance } from "../../lib/school";
import { splitTitle } from "../../lib/titles";

/** Something with a time, whatever it comes from. */
export interface Coming {
  key: string;
  title: string;
  where?: string;
  at: Date;
  end?: Date;
  href?: string;
}

const at = (hm: string) => new Date(`${todayLocal()}T${hm}:00`);

/** Everything ahead (or going on), soonest first: today's blocks, classes, exams, deadlines. */
export function comingUp(blocks: DayBlock[], seances: Seance[] | undefined, exams: { id: string; title: string; startsAt: string; room: string | null }[] | undefined, deadlines: DeadlineItem[], now = new Date()): Coming[] {
  const list: Coming[] = [];
  for (const b of blocks) if (!b.id.startsWith("tt:")) list.push({ key: b.id, title: b.title, where: b.place, at: at(b.start), end: at(b.end) });
  for (const s of seances ?? [])
    list.push({ key: s.code, title: s.title, where: [s.subject !== s.title ? s.subject : null, s.room].filter(Boolean).join(", ") || undefined, at: new Date(s.startsAt), end: new Date(s.endsAt), href: "/timeline?v=week" });
  for (const e of exams ?? []) list.push({ key: e.id, title: e.title, where: e.room ?? undefined, at: new Date(e.startsAt), href: `/exams#exam-${e.id}` });
  for (const d of deadlines) {
    if (d.completed) continue;
    const [title, where] = splitTitle(d.title);
    list.push({ key: d.id, title, where: where ?? undefined, at: new Date(d.dueAt), href: "/deadlines" });
  }
  return list.filter((c) => (c.end ?? c.at) > now).sort((a, b) => +a.at - +b.at);
}

export const hm = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** "20:00", "demain à 08:30", "29 janv." */
export function when(c: Coming): string {
  const days = Math.round((+new Date(todayLocal(c.at)) - +new Date(todayLocal())) / 86_400_000);
  if (days <= 0) return hm(c.at);
  if (days === 1) return `${relativeDays(1)}, ${hm(c.at)}`;
  return fmtShortDate(c.at.toISOString());
}
export const inDays = (c: Coming) => (todayLocal(c.at) === todayLocal() ? 0 : Math.max(1, daysUntil(c.at.toISOString())));

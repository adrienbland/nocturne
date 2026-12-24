import type { DailyContract, DeadlineItem, HabitItem } from "@nocturne/shared";
import { daysUntil, todayLocal } from "../../lib/date";

/** One thing to do, and how much it presses. */
export type Task =
  | { kind: "deadline"; id: string; press: number; item: DeadlineItem; days: number }
  | { kind: "contract"; id: string; press: number; item: DailyContract }
  | { kind: "habit"; id: string; press: number; item: HabitItem };

/**
 * What to do now, the most pressing first: what is late, then contracts and near deadlines by weight,
 * habits not kept once the evening has come. A contract gains weight each day it is carried over.
 */
export function pressing(contracts: DailyContract[], deadlines: DeadlineItem[], habits: HabitItem[], now = new Date()): Task[] {
  const list: Task[] = [];
  for (const d of deadlines) {
    if (d.completed) continue;
    const days = daysUntil(d.dueAt, now.getTime());
    if (days > 3) continue;
    list.push({ kind: "deadline", id: d.id, item: d, days, press: days < 0 ? 100 + Math.min(20, -days) : 92 - days * 14 });
  }
  for (const c of contracts) if (!c.completed) list.push({ kind: "contract", id: c.id, item: c, press: 98 - c.priority * 15 + Math.min(12, c.ageDays * 2) });
  if (now.getHours() >= 18) for (const h of habits) if (!h.completedDates.includes(todayLocal(now))) list.push({ kind: "habit", id: h.id, item: h, press: 30 });
  return list.sort((a, b) => b.press - a.press);
}

const KEY = "nocturne.later";
/** Put off for today, on this device. */
export function laterIds(day = todayLocal()): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as { day: string; ids: string[] } | null;
    return v?.day === day ? v.ids : [];
  } catch {
    return [];
  }
}
export function putOff(ids: string[], day = todayLocal()) {
  localStorage.setItem(KEY, JSON.stringify({ day, ids }));
}
/** "Rendre le devoir !1": the title and its priority. */
export function readLine(line: string, priority: number): { title: string; priority: number } | null {
  const m = /^(.*?)(?:\s+!([1-5]))?$/.exec(line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim());
  const title = m?.[1]?.trim();
  return title ? { title: title.slice(0, 200), priority: m?.[2] ? Number(m[2]) : priority } : null;
}

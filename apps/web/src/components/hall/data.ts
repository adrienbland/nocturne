import type { RpgChronicle, RpgEvent, RpgStat } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import type { KeyboardEvent } from "react";
import { translate } from "../../i18n";
import { api } from "../../lib/api";
import { getPrefs } from "../../lib/prefs";
import { STATS } from "../ui";

/** The essence day by day, and what the pages of the Character work out from it. */
export const useChronicle = () => useQuery({ queryKey: ["rpg", "chronicle"], queryFn: () => api<RpgChronicle>("/api/rpg/chronicle"), staleTime: 60_000 });
export const useDayEvents = (date?: string) => useQuery({ enabled: !!date, queryKey: ["rpg", "events", "day", date], queryFn: () => api<RpgEvent[]>(`/api/rpg/events?date=${date}`), staleTime: 60_000 });

export type Day = RpgChronicle["days"][number];
export const dayTotal = (d: Day, stat?: RpgStat | null) => (stat ? (d.stats[stat] ?? 0) : STATS.reduce((n, s) => n + (d.stats[s] ?? 0), 0));
const noon = (day: string) => new Date(`${day}T12:00:00`);
export const shift = (day: string, n: number) => {
  const d = noon(day);
  d.setDate(d.getDate() + n);
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};
const lang = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");
export const longDay = (day: string) => new Intl.DateTimeFormat(lang(), { weekday: "long", day: "numeric", month: "long" }).format(noon(day));
export const shortDay = (day: string) => new Intl.DateTimeFormat(lang(), { day: "numeric", month: "short" }).format(noon(day));
export const monthYear = (day: string) => new Intl.DateTimeFormat(lang(), { month: "long", year: "numeric" }).format(noon(day));
export const number = (n: number) => n.toLocaleString(lang());

/** Every day of the last `n`, the empty ones too. */
export function everyDay(days: Day[], n: number, today: string): Day[] {
  const by = new Map(days.map((d) => [d.date, d]));
  return Array.from({ length: n }, (_, i) => {
    const date = shift(today, i - n + 1);
    return by.get(date) ?? { date, stats: {} };
  });
}

/** All the essence it takes to be at a level (the server's own rule: 150 more each time). */
export const essenceAt = (level: number) => 75 * level * (level - 1);
export const RANKS = [
  { rank: "Neophyte", at: 1 },
  { rank: "Watcher", at: 5 },
  { rank: "Archivist", at: 12 },
  { rank: "Nightblade", at: 25 },
  { rank: "Sovereign", at: 50 },
] as const;

/** A day's pace over the last four weeks, days without any counted. */
export const pace = (days: Day[], today: string, stat?: RpgStat | null) => everyDay(days, 28, today).reduce((n, d) => n + dayTotal(d, stat), 0) / 28;

export function eventLabel(e: Pick<RpgEvent, "source" | "label"> & { deltaXp?: number }): string {
  switch (e.source) {
    case "contract":
    case "habit":
    case "deadline":
    case "boss_hit":
    case "boss_defeated":
    case "card":
      return translate(`event.${e.source}`, { label: e.label });
    case "focus":
      if (e.deltaXp === undefined) return translate("focus.title");
      return e.label ? translate("event.focusOn", { n: e.deltaXp, label: e.label }) : translate("event.focus", { n: e.deltaXp });
    default:
      return e.label;
  }
}
export interface Entry {
  key: string;
  stat: RpgStat;
  label: string;
  count: number;
  total: number;
}
/** The repeats of one action are one line of the page. */
export function entries(events: RpgEvent[]): Entry[] {
  const out = new Map<string, Entry>();
  for (const e of events) {
    const key = `${e.source}|${e.label}|${e.stat}|${e.source === "focus" ? e.deltaXp : ""}`;
    const g = out.get(key) ?? { key, stat: e.stat, label: eventLabel(e), count: 0, total: 0 };
    g.count += 1;
    g.total += e.deltaXp;
    out.set(key, g);
  }
  return [...out.values()].filter((g) => g.total).sort((a, b) => b.total - a.total);
}

/** Arrow keys go from one choice to the next, as in any group of radios. */
export function arrows(e: KeyboardEvent<HTMLElement>) {
  const by = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
  if (!by) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)')];
  const i = all.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  e.preventDefault();
  const to = all[(i + by + all.length) % all.length]!;
  to.focus();
  to.click();
}

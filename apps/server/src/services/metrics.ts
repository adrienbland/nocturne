import type Database from "better-sqlite3";
import type { HostHistory, Power } from "@nocturne/shared";
import { localDate, localDateMinus } from "../lib/time.js";

/** The machine over time: a line a minute for a week, then a line a day for good. */

export interface Sample {
  cpu: number | null;
  mem: number | null;
  gpu: number | null;
  cpuTemp: number | null;
  gpuTemp: number | null;
}
export type HistoryRange = "3h" | "24h" | "7d" | "90d";
const HOURS = { "3h": 3, "24h": 24, "7d": 168 } as const;
const minute = (d: Date) => Math.floor(d.getTime() / 60_000);

export function record(db: Database.Database, s: Sample, now = new Date()) {
  db.prepare("INSERT OR REPLACE INTO host_minutes (at, cpu, mem, gpu, cpu_temp, gpu_temp) VALUES (?, ?, ?, ?, ?, ?)").run(minute(now), s.cpu, s.mem, s.gpu, s.cpuTemp, s.gpuTemp);
}

/** Sums up today (called now and then: the last call of the day wins) and forgets the old minutes. */
export function closeDay(db: Database.Database, disks: { label: string; size: number; used: number }[], power: Pick<Power, "battery"> | null, now = new Date()) {
  const start = minute(new Date(`${localDate(now)}T00:00:00`));
  const a = db.prepare("SELECT AVG(cpu) cpu, AVG(mem) mem, AVG(gpu) gpu, MAX(cpu_temp) ct, MAX(gpu_temp) gt FROM host_minutes WHERE at >= ?").get(start) as Record<"cpu" | "mem" | "gpu" | "ct" | "gt", number | null>;
  db.prepare("INSERT OR REPLACE INTO host_days (date, cpu, mem, gpu, cpu_temp, gpu_temp, disks_json, battery, cycles) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
    localDate(now),
    a.cpu,
    a.mem,
    a.gpu,
    a.ct,
    a.gt,
    JSON.stringify(Object.fromEntries(disks.filter((d) => d.size).map((d) => [d.label, { size: d.size, used: d.used }]))),
    power?.battery?.health ?? null,
    power?.battery?.cycles ?? null,
  );
  db.prepare("DELETE FROM host_minutes WHERE at < ?").run(minute(now) - 7 * 1440);
}

/** Days until a disk is full at the pace of the last month; null when it does not fill up, or too little is known. */
export function fullIn(days: { date: string; size: number; used: number }[]): number | null {
  if (days.length < 5) return null;
  const x = days.map((d) => Date.parse(d.date) / 86_400_000);
  const y = days.map((d) => d.used);
  const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const [mx, my] = [mean(x), mean(y)];
  const slope = x.reduce((s, v, i) => s + (v - mx) * (y[i]! - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0);
  const last = days[days.length - 1]!;
  if (!(slope > last.size * 0.0001)) return null;
  const left = Math.round((last.size - last.used) / slope);
  return left > 730 ? null : Math.max(0, left);
}

export function history(db: Database.Database, range: HistoryRange, now = new Date()): HostHistory {
  const daily = db.prepare("SELECT * FROM host_days WHERE date >= ? ORDER BY date").all(localDateMinus(range === "90d" ? 89 : 29, now)) as {
    date: string;
    cpu: number | null;
    mem: number | null;
    gpu: number | null;
    cpu_temp: number | null;
    gpu_temp: number | null;
    disks_json: string;
    battery: number | null;
    cycles: number | null;
  }[];
  const disks = new Map<string, { date: string; size: number; used: number }[]>();
  for (const d of daily) for (const [label, v] of Object.entries(JSON.parse(d.disks_json) as Record<string, { size: number; used: number }>)) disks.set(label, [...(disks.get(label) ?? []), { date: d.date, ...v }]);
  let points: HostHistory["points"];
  if (range === "90d") points = daily.map((d) => ({ at: `${d.date}T12:00:00`, cpu: d.cpu, mem: d.mem, gpu: d.gpu, cpuTemp: d.cpu_temp, gpuTemp: d.gpu_temp }));
  else {
    // Written in the query: a bound number would be a REAL, and the division no longer whole.
    const every = Math.max(1, Math.round((HOURS[range] * 60) / 180));
    points = (
      db
        .prepare(
          `SELECT at / ${every} * ${every} AS at, AVG(cpu) cpu, AVG(mem) mem, AVG(gpu) gpu, MAX(cpu_temp) cpuTemp, MAX(gpu_temp) gpuTemp
           FROM host_minutes WHERE at >= ? GROUP BY at / ${every} ORDER BY 1`,
        )
        .all(minute(now) - HOURS[range] * 60) as (Sample & { at: number })[]
    ).map((p) => ({ ...p, at: new Date(p.at * 60_000).toISOString() }));
  }
  return {
    points,
    disks: [...disks].map(([label, days]) => ({ label, days: days.map((d) => ({ date: d.date, use: d.used / d.size })), fullIn: fullIn(days.slice(-30)) })),
    battery: daily.filter((d) => d.battery !== null).map((d) => ({ date: d.date, health: d.battery!, cycles: d.cycles })),
  };
}

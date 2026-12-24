import type { DaysLog } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { todayLocal } from "../../../lib/date";
import { phaseAt } from "./heavens";

/** Days counted from today: 0 today, 1 tomorrow. The hour is kept through the changes of clock. */
const zero = () => new Date(new Date().setHours(0, 0, 0, 0));
export function dayFrom(i: number, hours = 0) {
  const d = zero();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, hours);
}
export const dayOfMs = (ms: number) => Math.round((new Date(ms).setHours(12, 0, 0, 0) - zero().setHours(12, 0, 0, 0)) / 86_400_000);

/** What each night is drawn as: her phase at nine in the evening. */
const phases = new Map<string, number>();
export function eveningPhase(i: number) {
  const d = dayFrom(i, 21);
  const key = todayLocal(d);
  let p = phases.get(key);
  if (p === undefined) phases.set(key, (p = phaseAt(d.getTime())));
  return p;
}

export interface Done {
  contracts: number;
  focus: number;
  habits: number;
}
/** What was done each day of the last six months; `habits` counts those kept. */
export function useDone() {
  const log = useQuery({ queryKey: ["today", "days"], queryFn: () => api<DaysLog>("/api/today/days?days=182") }).data;
  if (!log) return null;
  let map = kept.get(log);
  if (!map) {
    map = new Map();
    const at = (day: string) => {
      let d = map!.get(day);
      if (!d) map!.set(day, (d = { contracts: 0, focus: 0, habits: 0 }));
      return d;
    };
    for (const [day, n] of Object.entries(log.contracts)) at(day).contracts = n;
    for (const [day, n] of Object.entries(log.focus)) at(day).focus = n;
    for (const days of Object.values(log.habits)) for (const day of days) at(day).habits++;
    kept.set(log, map);
  }
  return map;
}
const kept = new WeakMap<DaysLog, Map<string, Done>>();

import type { PlanScene } from "./sim/systems/planning";

/** From a real calendar to free hours, and from the best plan back to a calendar. No page here: it is tested alone. */
export interface Pick {
  id: string;
  name: string;
  due: string;
  hours: number;
  weight: number;
}
export interface Session {
  job: number;
  name: string;
  start: Date;
  end: Date;
  late: boolean;
}
/** Midnight of the nth day: summer time never moves an hour. */
const at = (from: Date, hour: number) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + Math.floor(hour / 24), hour % 24);

export function build(picks: Pick[], busy: { startsAt: string; endsAt: string }[], free: { week: number[]; end: number[] }, now: Date): PlanScene {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const hourOf = (d: Date) => Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - from.getTime()) / 86400_000) * 24 + d.getHours() + d.getMinutes() / 60;
  const jobs = picks.map((p) => ({ name: p.name, hours: p.hours, due: hourOf(new Date(p.due)), weight: p.weight }));
  const days = Math.max(1, Math.ceil(Math.max(...jobs.map((j) => j.due)) / 24));
  const taken = busy.map((b) => [Date.parse(b.startsAt), Date.parse(b.endsAt)] as const);
  const slots: number[] = [];
  for (let d = 0; d < days; d++) {
    const w = at(from, d * 24).getDay();
    const [a, b] = w % 6 ? free.week : free.end;
    for (let h = a!; h < b!; h++) {
      // An hour to eat at the weekend.
      if (!(w % 6) && h === 12) continue;
      const s = at(from, d * 24 + h).getTime();
      if (s > now.getTime() && !taken.some(([x, y]) => s < y && s + 3600_000 > x)) slots.push(d * 24 + h);
    }
  }
  return { jobs, slots, days, from: from.toISOString() };
}

/** Hours of the same work that follow each other make one session. */
export function sessions(s: PlanScene, best: Int16Array): Session[] {
  if (!s.from) return [];
  const from = new Date(s.from);
  const out: (Session & { to: number })[] = [];
  s.slots.forEach((h, i) => {
    const j = best[i] ?? -1;
    const job = s.jobs[j];
    if (!job) return;
    const last = out.at(-1);
    const late = h + 1 > job.due;
    if (last && last.job === j && last.to === h && last.late === late) return void ((last.to = h + 1), (last.end = at(from, h + 1)));
    out.push({ job: j, name: job.name, start: at(from, h), end: at(from, h + 1), late, to: h + 1 });
  });
  return out.map(({ to: _, ...x }) => x);
}

export function calendar(list: Session[]): string {
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
  const utc = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const events = list.flatMap((s) => ["BEGIN:VEVENT", `UID:${crypto.randomUUID()}@nocturne`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(s.start)}`, `DTEND:${utc(s.end)}`, `SUMMARY:${esc(s.name)}`, "END:VEVENT"]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nocturne//FR", ...events, "END:VCALENDAR", ""].join("\r\n");
}

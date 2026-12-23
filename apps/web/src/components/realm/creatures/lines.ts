import type { BossFight, DeadlineItem, FocusSession, RpgProfile } from "@nocturne/shared";
import type { MessageKey } from "../../../i18n";
import { moonPhase } from "../../../lib/moon";
import { hourName } from "../../../lib/sky";

/** What the bat knows when it opens its mouth. Everything it says about the user is true. */
export interface Knows {
  now: Date;
  rpg?: RpgProfile;
  deadlines?: DeadlineItem[];
  bosses?: BossFight[];
  focus?: FocusSession | null;
  /** A bad thing of the machine in the last minutes. */
  broken?: boolean;
  /** The snake is only there with a mouse. */
  snake?: boolean;
}
export interface Line {
  key: MessageKey;
  vars?: Record<string, string | number>;
}
const pad = (n: number) => String(n).padStart(2, "0");
const YEAR = ["0101", "0214", "0229", "0401", "0621", "1031", "1101", "1221", "1224", "1225", "1231"];
const DAY = 86_400_000;

/** Every line that fits now; those about today and about the user first, with their weight. */
export function fitting(k: Knows): (Line & { w: number })[] {
  const out: (Line & { w: number })[] = [];
  const add = (w: number, key: string, vars?: Line["vars"]) => out.push({ w, key: key as MessageKey, vars });
  const h = k.now.getHours();
  const at = k.now.getTime();

  if (h === 0 && k.now.getMinutes() === 0) add(40, "bat.midnight.pet");
  if (k.broken) add(12, "bat.broken");

  const left = k.focus?.status === "running" ? Math.ceil((Date.parse(k.focus.endsAt) - at) / 60_000) : 0;
  if (left > 0) return add(1, "bat.focus.1"), add(2, "bat.focus.2", { n: left }), add(1, "bat.focus.3"), out;

  const today = pad(k.now.getMonth() + 1) + pad(k.now.getDate());
  if (YEAR.includes(today)) add(5, `bat.y.${today}`);
  if (k.now.getDay() === 5 && k.now.getDate() === 13) add(5, "bat.y.fri13");
  const moon = moonPhase(k.now);
  if (Math.abs(moon - 0.5) < 0.02) add(2, "bat.moon.full");
  if (moon < 0.02 || moon > 0.98) add(2, "bat.moon.new");

  const open = k.deadlines?.filter((d) => !d.completed);
  if (open) {
    const late = open.filter((d) => Date.parse(d.dueAt) < at).length;
    const soon = open.some((d) => Date.parse(d.dueAt) >= at && new Date(d.dueAt).toDateString() === k.now.toDateString());
    if (late === 1) add(4, "bat.due.one");
    else if (late) add(4, "bat.due.many", { n: late });
    if (soon) add(4, "bat.due.today");
    if (!late && open.length) add(1, "bat.due.none");
  }
  const foe = k.bosses?.filter((b) => !b.defeated && b.dueAt).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!))[0];
  if (foe && Date.parse(foe.dueAt!) < at) add(4, "bat.boss.late", { boss: foe.title });
  else if (foe && (foe.enraged || Date.parse(foe.dueAt!) - at < 3 * DAY)) add(3, "bat.boss.rage", { boss: foe.title });

  if (k.rpg) {
    const n = k.rpg.streakDays;
    if (n === 0) add(1, "bat.streak.0");
    else if (n >= 30) add(2, "bat.streak.30", { n });
    else if (n >= 11) add(2, "bat.streak.11", { n });
    else if (n >= 3) add(2, "bat.streak.3", { n });
    add(1, `bat.rank.${k.rpg.rank}`);
  }
  const hour = hourName(h);
  if (h === 12) add(2, "bat.noon");
  if (h >= 1 && h < 5) (add(2, "bat.late.1"), add(2, "bat.late.2"));
  else for (const i of [1, 2]) add(1.5, `bat.${hour}.${i}`);
  for (let i = 1; i <= 18; i++) if (i !== 15 || k.snake) add(0.6, `bat.any.${i}`);
  return out;
}

const said: string[] = [];
export function pick(k: Knows, random = Math.random): Line {
  const all = fitting(k);
  const fresh = all.filter((l) => !said.includes(l.key));
  const from = fresh.length ? fresh : all;
  let r = random() * from.reduce((s, l) => s + l.w, 0);
  const line = from.find((l) => (r -= l.w) <= 0) ?? from[from.length - 1]!;
  said.push(line.key);
  if (said.length > 12) said.shift();
  return line;
}

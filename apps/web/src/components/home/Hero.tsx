import type { DayBlock, TodaySummary } from "@nocturne/shared";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { daysUntil, fmtDayMonth, fmtWeekday } from "../../lib/date";
import { hourName } from "../../lib/sky";
import { InRoom } from "../rooms/Room";

type T = ReturnType<typeof useT>;

/** The state of the day in one sentence. */
function stateSentence(d: TodaySummary, blocks: DayBlock[], t: T): string {
  const open = d.contracts.filter((c) => !c.completed).length;
  const due = d.deadlines.filter((x) => !x.completed).map((x) => daysUntil(x.dueAt));
  const late = due.filter((n) => n < 0).length;
  const soon = due.filter((n) => n >= 0 && n <= 3).length;
  const now = new Date().toTimeString().slice(0, 5);
  const lastClass = blocks.filter((b) => b.kind === "school" && b.end > now).at(-1);
  const parts = [
    late && t(late === 1 ? "home.s.late" : "home.s.lateMany", { n: late }),
    soon && t(soon === 1 ? "home.s.soon" : "home.s.soonMany", { n: soon }),
    open && t(open === 1 ? "home.s.open" : "home.s.openMany", { n: open }),
    lastClass && t("home.s.class", { t: lastClass.end }),
  ].filter(Boolean) as string[];
  if (!parts.length) return d.contracts.length ? t("home.s.done") : t(`home.s.clear.${hourName()}`);
  const all = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} ${t("home.s.and")} ${parts.at(-1)}` : parts[0]!;
  return `${all[0]!.toUpperCase()}${all.slice(1)}.`;
}

/** The date, standing in the sky of the balcony. */
export function Hero() {
  const now = new Date();
  return (
    <InRoom>
      <h1 aria-label={`${fmtWeekday(now)} ${fmtDayMonth(now)}`}>
        <span className="voice capitalize-first block text-[clamp(1.05rem,1.9vw,1.5rem)] leading-none text-ivory-200 md:mt-1">{fmtWeekday(now)}</span>
        <span className="hero-date display-wide mt-1.5 block whitespace-nowrap md:mt-2.5">{fmtDayMonth(now)}</span>
      </h1>
    </InRoom>
  );
}

/** Under the balcony: the state of the day, and where one is on the way up. */
export function State({ d, blocks }: { d: TodaySummary; blocks: DayBlock[] }) {
  const t = useT();
  const p = d.profile;
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-10 gap-y-2">
      <p className="voice max-w-[46ch] text-[clamp(1.15rem,2vw,1.6rem)] text-ivory-50">{stateSentence(d, blocks, t)}</p>
      <Link href="/grimoire" className="text-[13.5px] leading-relaxed text-ivory-400 hover:text-ivory-100">
        <span className="font-semibold text-ivory-200">{t("today.level", { n: p.level, r: t(`rank.${p.rank}`) })}</span>, {t("home.toNext", { n: p.nextLevelEssence - p.essence, level: p.level + 1 })}.{" "}
        <span className={p.streakDays > 0 ? "text-crimson-400" : ""}>
          {p.streakDays === 0 ? t("home.streakNone") : t(p.streakDays === 1 ? "home.streak" : "home.streakMany", { n: p.streakDays })}.
        </span>
      </Link>
    </div>
  );
}

import type { DayBlock, TodaySummary } from "@nocturne/shared";
import { useT } from "../../i18n";
import { daysUntil, fmtDayMonth, fmtWeekday } from "../../lib/date";
import { moonPhase, moonPhaseName } from "../../lib/moon";
import { usePrefs } from "../../lib/prefs";
import { hourName } from "../../lib/sky";
import { MoonRing } from "../MoonRing";
import { openNight } from "../realm/secrets/overlays";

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

/** The date, cast in ivory, passing in front of tonight's moon. */
export function Hero({ d, blocks }: { d: TodaySummary; blocks: DayBlock[] }) {
  const t = useT();
  const { bloodmoon } = usePrefs();
  const now = new Date();
  const p = d.profile;
  const month = fmtDayMonth(now).replace(/^\d+\S*\s/, "");
  return (
    <section className="hero">
      <button type="button" onClick={openNight} className="hero-moon" aria-label={t("night.open", { phase: t(`moon.${moonPhaseName(moonPhase())}`) })}>
        <MoonRing progress={p.essence / p.nextLevelEssence} className="size-full" bloodmoon={bloodmoon} label="" lines={86} />
      </button>
      <div className="pointer-events-none relative min-w-0 [&>p]:pointer-events-auto">
        <h1 aria-label={`${fmtWeekday(now)} ${fmtDayMonth(now)}`}>
          <span className="hero-weekday voice capitalize-first block">{fmtWeekday(now)}</span>
          <span className="hero-day display-wide block" data-text={now.getDate()}>
            <span>{now.getDate()}</span>
          </span>
          <span className="hero-month display-wide block" data-text={month}>
            <span>{month}</span>
          </span>
        </h1>
        <p className="voice mt-6 max-w-[30ch] text-[clamp(1.2rem,2.1vw,1.65rem)] text-ivory-100 md:mt-8">{stateSentence(d, blocks, t)}</p>
        <p className="mt-4 text-[13.5px] leading-relaxed text-ivory-400">
          <span className="font-semibold text-ivory-200">
            {t("home.level", { n: p.level })}, {t(`rank.${p.rank}`)}.
          </span>{" "}
          {t("home.toNext", { n: p.nextLevelEssence - p.essence, level: p.level + 1 })}.{" "}
          <span className={p.streakDays > 0 ? "text-crimson-400" : ""}>
            {p.streakDays === 0 ? t("home.streakNone") : t(p.streakDays === 1 ? "home.streak" : "home.streakMany", { n: p.streakDays })}.
          </span>
        </p>
      </div>
    </section>
  );
}

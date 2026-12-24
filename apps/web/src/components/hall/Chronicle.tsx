import type { RpgStat } from "@nocturne/shared";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../../i18n";
import { moonPhase } from "../../lib/moon";
import { sound } from "../../lib/sound";
import { useMinWidth } from "../../lib/ui";
import { calmMotion } from "../../lib/transition";
import { StatGlyph } from "../StatGlyph";
import { Empty, PhaseDisc, SectionTitle } from "../ui";
import { dayTotal, entries, longDay, number, useChronicle, useDayEvents, type Day } from "./data";

/** The book of what was done: a page a day, leafed through with the hand, the arrows or a finger. */
export function Chronicle({ stat, day, onDay }: { stat: RpgStat | null; day: string | null; onDay: (day: string) => void }) {
  const t = useT();
  const wide = useMinWidth(768);
  const days = (useChronicle().data?.days ?? []).filter((d) => dayTotal(d, stat) !== 0);
  const book = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState<{ dir: 1 | -1; n: number }>({ dir: 1, n: 0 });
  const touch = useRef(0);
  // The day asked, or the closest one before it that has a page.
  let at = day ? days.filter((d) => d.date <= day).length - 1 : days.length - 1;
  if (at < 0) at = 0;
  // Two pages on a computer: the later one on the right, and the last day always there.
  const step = wide ? 2 : 1;
  const right = wide ? days.length - 1 - Math.floor((days.length - 1 - at) / 2) * 2 : at;
  const go = (dir: 1 | -1) => {
    const next = right + dir * step;
    if (dir > 0 ? right >= days.length - 1 : right - step < 0) return;
    sound.play("page");
    setTurn((v) => ({ dir, n: v.n + 1 }));
    onDay(days[Math.max(0, Math.min(days.length - 1, next))]!.date);
  };
  const keys = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, select")) return;
    if (e.key === "ArrowLeft") (e.preventDefault(), go(-1));
    if (e.key === "ArrowRight") (e.preventDefault(), go(1));
  };
  useEffect(() => {
    if (location.hash === "#chronicle") book.current?.scrollIntoView({ block: "center", behavior: calmMotion() ? "auto" : "smooth" });
  }, []);
  return (
    <section id="chronicle">
      <SectionTitle
        action={
          days.length > 1 && (
            <label className="flex items-center gap-2.5 text-[13.5px] text-ivory-400">
              <span className="max-sm:sr-only">{t("hall.openAt")}</span>
              <input type="date" className="field num h-10 w-auto py-0" min={days[0]!.date} max={days.at(-1)!.date} value={days[right]?.date ?? ""} onChange={(e) => e.target.value && (sound.play("page"), onDay(e.target.value))} />
            </label>
          )
        }
      >
        {t("hall.book")}
      </SectionTitle>
      {!days.length ? (
        <Empty>{stat ? t("hall.bookNone", { stat: t(`stat.${stat}`) }) : t("grimoire.eventsEmpty")}</Empty>
      ) : (
        <div
          ref={book}
          className="tome"
          role="group"
          aria-roledescription={t("hall.book")}
          aria-label={longDay(days[right]!.date)}
          tabIndex={0}
          onKeyDown={keys}
          onTouchStart={(e) => (touch.current = e.touches[0]!.clientX)}
          onTouchEnd={(e) => {
            const d = e.changedTouches[0]!.clientX - touch.current;
            if (Math.abs(d) > 56) go(d > 0 ? -1 : 1);
          }}
        >
          <span className="tome-cover" aria-hidden="true" />
          {wide && <Page key={`l${days[right - 1]?.date}`} d={days[right - 1]} n={right} side="left" stat={stat} />}
          <Page key={`r${days[right]!.date}`} d={days[right]} n={right + 1} side="right" stat={stat} />
          {turn.n > 0 && <span key={turn.n} className="tome-leaf" data-dir={turn.dir} aria-hidden="true" />}
          <span className="tome-ribbon" aria-hidden="true" />
          <button type="button" className="tome-turn is-back" disabled={right - step < 0} onClick={() => go(-1)} aria-label={t("hall.pageBefore")}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
          </button>
          <button type="button" className="tome-turn is-next" disabled={right >= days.length - 1} onClick={() => go(1)} aria-label={t("hall.pageAfter")}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" /></svg>
          </button>
        </div>
      )}
    </section>
  );
}

function Page({ d, n, side, stat }: { d?: Day; n: number; side: "left" | "right"; stat: RpgStat | null }) {
  const t = useT();
  const { data } = useDayEvents(d?.date);
  const [all, setAll] = useState(false);
  if (!d) return <div className={`tome-page paper is-${side}`} />;
  const rows = entries((data ?? []).filter((e) => !stat || e.stat === stat));
  const shown = all ? rows : rows.slice(0, 7);
  return (
    <article className={`tome-page paper is-${side}`} aria-label={longDay(d.date)}>
      <header className="flex items-start justify-between gap-4">
        <h3 className="title text-[19px] leading-tight text-ivory-50 first-letter:uppercase">{longDay(d.date)}</h3>
        <PhaseDisc phase={moonPhase(new Date(`${d.date}T22:00:00`))} className="size-8 shrink-0 text-[#fff6dc]" />
      </header>
      <p className="mt-2 flex items-baseline gap-2">
        <span className="figure text-[3.4rem] leading-none text-ivory-50">{number(dayTotal(d, stat))}</span>
        <span className="text-[14px] text-ivory-400">{t("beast.essence")}</span>
      </p>
      <ol className="tome-lines">
        {shown.map((g) => (
          <li key={g.key}>
            <StatGlyph stat={g.stat} className="size-4 shrink-0 text-ivory-400" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {g.label}
              {g.count > 1 && <span className="num ml-1.5 text-[13px] text-ivory-400">×{g.count}</span>}
            </span>
            <span className="figure text-[1.35rem]">{g.total > 0 ? `+${g.total}` : g.total}</span>
          </li>
        ))}
      </ol>
      {rows.length > shown.length && (
        <button type="button" className="link mt-2 text-[14px]" onClick={() => setAll(true)}>
          {t("hall.moreLines", { n: rows.length - shown.length })}
        </button>
      )}
      <span className="tome-no num" aria-hidden="true">
        {n}
      </span>
    </article>
  );
}

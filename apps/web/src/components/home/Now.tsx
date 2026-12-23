import type { DayBlock } from "@nocturne/shared";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { setUi } from "../../lib/ui";
import { AttentionList } from "../Attention";
import { SectionTitle } from "../ui";
import { hm, inDays, when, type Coming } from "./next";

/** What comes next, big enough to read from across the room; the one after, small. */
export function NextUp({ list }: { list: Coming[] }) {
  const t = useT();
  const [c, then] = list;
  if (!c)
    return (
      <section>
        <SectionTitle>{t("home.next")}</SectionTitle>
        <p className="voice text-lg text-ivory-300">{t("home.nothingNext")}</p>
      </section>
    );
  const on = c.at <= new Date();
  const days = inDays(c);
  const body = (
    <>
      <span className="flex items-end gap-2.5">
        {days > 1 ? (
          <>
            <span className={`figure text-[5.25rem] ${days > 14 ? "etched" : "text-ivory-50"}`}>{days}</span>
            <span className="voice pb-1 text-lg text-ivory-300">{t("home.days")}</span>
          </>
        ) : (
          <>
            {on && c.end && <span className="voice pb-1 text-lg text-ivory-300">{t("home.until", { t: "" }).trim()}</span>}
            <span className="figure text-[5.25rem] text-ivory-50">{hm(on && c.end ? c.end : c.at)}</span>
            {days === 1 && !on && <span className="voice pb-1 text-lg text-ivory-300">{t("home.tomorrow")}</span>}
          </>
        )}
      </span>
      <span className="title mt-4 block break-words text-[19px] leading-snug text-ivory-50">{c.title}</span>
      <span className="mt-1 block text-sm text-ivory-400">
        {[days > 1 ? when(c) : !on && c.end ? t("home.until", { t: hm(c.end) }) : null, c.where].filter(Boolean).join(", ")}
      </span>
    </>
  );
  return (
    <section>
      <SectionTitle>
        <span className="flex items-center gap-2.5">
          {on ? t("home.nowOn") : t("home.next")}
          {on && <span className="size-2 rounded-full bg-crimson-500" aria-hidden="true" />}
        </span>
      </SectionTitle>
      {c.href ? (
        <Link href={c.href} className="block">
          {body}
        </Link>
      ) : (
        <button type="button" className="block w-full text-left" onClick={() => setUi({ day: true })}>
          {body}
        </button>
      )}
      {then && (
        <p className="mt-4 flex gap-2 text-sm text-ivory-400">
          <span className="shrink-0">{t("home.after")}</span>
          <span className="min-w-0 truncate text-ivory-200">{then.title}</span>
          <span className="num shrink-0">{when(then)}</span>
        </p>
      )}
    </section>
  );
}

const FROM = 7;
const pos = (time: string, from: number) => {
  const [h, m] = time.split(":").map(Number);
  return Math.min(100, Math.max(0, (((h ?? 0) + (m ?? 0) / 60 - from) / (24 - from)) * 100));
};

/** The day as a graduated rule: what is on is solid, what is ahead is hatched, what is over fades. */
/** Blocks that overlap share the height, two rows at most; the others keep it whole. */
function inRows(blocks: DayBlock[]) {
  const ends = ["", ""];
  let group: { b: DayBlock; row: number; split: boolean }[] = [];
  return [...blocks]
    .sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end))
    .map((b) => {
      if (b.start >= ends[0]! && b.start >= ends[1]!) ((group = []), (ends[0] = ends[1] = ""));
      const row = b.start >= ends[0]! ? 0 : 1;
      if (b.end > ends[row]!) ends[row] = b.end;
      const it = { b, row, split: false };
      group.push(it);
      if (row) group.forEach((g) => (g.split = true));
      else it.split = group.some((g) => g.split);
      return it;
    });
}

export function DayRule({ blocks }: { blocks: DayBlock[] }) {
  const t = useT();
  const now = new Date().toTimeString().slice(0, 5);
  const from = Math.min(FROM, ...blocks.map((b) => Number(b.start.slice(0, 2))));
  const hours = Array.from({ length: 24 - from + 1 }, (_, i) => from + i);
  const x = pos(now, from);
  const early = Number(now.slice(0, 2)) < from;
  return (
    <section aria-labelledby="h-day">
      <SectionTitle
        action={
          <button className="link -my-2 py-2" onClick={() => setUi({ day: true })}>
            {t("common.edit")}
          </button>
        }
      >
        <span id="h-day">{t("day.title")}</span>
      </SectionTitle>
      <div className="relative mt-6" role="img" aria-label={`${t("home.ribbon", { a: from })}. ${blocks.map((b) => `${b.start} ${b.title}`).join(", ")}`}>
        <div className="relative h-14 md:h-[4.5rem]">
          {inRows(blocks).map(({ b, row, split }) => {
            const left = pos(b.start, from);
            const width = Math.max(0.8, pos(b.end, from) - left);
            const on = b.start <= now && now < b.end;
            const past = b.end <= now;
            return (
              <div key={b.id} title={`${b.start} – ${b.end}  ${b.title}`} className={`absolute ${split ? `h-[19px] md:h-[27px] ${row ? "bottom-0" : "bottom-[21px] md:bottom-[29px]"}` : "bottom-0 h-10 md:h-14"} ${past ? "opacity-45" : ""}`} style={{ left: `${left}%`, width: `calc(${width}% - 2px)` }}>
                <div className={`relative h-full overflow-hidden rounded-t-[3px] ${on ? "bg-ivory-100" : "bg-ivory-100/[.06] shadow-[inset_0_2px_0_#CFC9BE]"}`}>
                  {!on && !past && <span className={`hatch absolute inset-0 ${b.kind === "focus" ? "text-crimson-500/60" : "text-ivory-100/20"}`} />}
                </div>
                <span className={`absolute hidden md:block ${split ? "inset-x-1.5 top-[3px]" : "inset-x-2.5 top-2"} ${on ? "text-ink-950" : "text-ivory-100"}`}>
                  <span className={`inline-block max-w-full truncate rounded-[2px] px-1 text-[13px] font-semibold leading-5 ${on ? "" : "bg-ink-950/85"}`}>{b.title}</span>
                  {!split && <span className={`num block w-fit rounded-[2px] px-1 text-xs ${on ? "text-ink-700" : "bg-ink-950/85 text-ivory-400"}`}>{b.start}</span>}
                </span>
              </div>
            );
          })}
          {!early && (
            <div className="absolute -top-1 bottom-0 z-[1]" style={{ left: `${x}%` }}>
              <span className="absolute -bottom-2 top-3 w-[2px] -translate-x-1/2 bg-crimson-500" />
              <span className={`num absolute -top-1.5 whitespace-nowrap text-xs font-semibold text-crimson-400 ${x > 92 ? "right-0" : x < 6 ? "left-0" : "-translate-x-1/2"}`}>{now}</span>
            </div>
          )}
        </div>
        <div className="relative h-7 border-t border-ink-600">
          {hours.map((h, i) => (
            <span key={h} className="absolute top-0" style={{ left: `${(i / (hours.length - 1)) * 100}%` }}>
              <span className={`absolute top-0 w-px ${h % 3 === 0 ? "h-2.5 bg-ivory-500" : "h-1.5 bg-ink-600"}`} />
              {h % 3 === 0 && <span className={`num absolute top-3 whitespace-nowrap text-xs text-ivory-500 ${h === 24 ? "right-0" : i === 0 ? "left-0" : "-translate-x-1/2"}`}>{h === 24 ? "0" : h} h</span>}
            </span>
          ))}
        </div>
      </div>
      {/* the plates are too narrow for words on a phone */}
      <ul className="mt-4 md:hidden">
        {blocks
          .filter((b) => b.end > now)
          .slice(0, 4)
          .map((b) => (
            <li key={b.id} className="row flex items-baseline gap-3 py-2 text-sm">
              <span className="num w-[5.75rem] shrink-0 text-ivory-400">
                {b.start} – {b.end}
              </span>
              <span className={`min-w-0 flex-1 ${b.start <= now ? "font-semibold text-ivory-50" : "text-ivory-200"}`}>{b.title}</span>
            </li>
          ))}
      </ul>
      {!blocks.length && <p className="mt-3 text-sm text-ivory-400">{t("day.empty")}</p>}
    </section>
  );
}

export function Now({ list }: { list: Coming[] }) {
  return (
    <div className="grid gap-x-14 gap-y-10 lg:grid-cols-12">
      <div className="lg:order-2 lg:col-span-5">
        <NextUp list={list} />
      </div>
      <div className="lg:col-span-7">
        <AttentionList />
      </div>
    </div>
  );
}

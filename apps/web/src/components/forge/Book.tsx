import type { ForgeJournal, ForgeJournalEntry } from "@nocturne/shared";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { fmtDayMonth, fmtWeekday, todayLocal } from "../../lib/date";
import { copyText } from "../../lib/menu";
import { moonPhase } from "../../lib/moon";
import { getPrefs } from "../../lib/prefs";
import { Bars } from "../charts";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { life } from "../realm/alive";
import { PhaseDisc } from "../ui";
import { spent, useCount } from "./common";
import "./smith/smith.css";

/** The smith's book, open at one day: its number and its hours on the left, what was done on the right. */

export const locale = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");
const evening = (day: string) => new Date(`${day}T21:00:00`);
export const monthName = (month: string) => new Date(`${month}-15T12:00:00`).toLocaleDateString(locale(), { month: "long", year: "numeric" });

/** Days as plain text, to paste in a report or a message. */
export function useAsText() {
  const count = useCount();
  return (list: ForgeJournalEntry[]) =>
    [...list]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) =>
        [
          evening(e.date).toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
          ...e.projects.map((p) => {
            const facts = [p.commits.length > 0 && count("forge.journal.commits", p.commits.length), Boolean(p.focus) && spent(p.focus!)].filter(Boolean).join(", ");
            return [`${p.title}${facts ? ` (${facts})` : ""}`, ...(p.summary ? [p.summary] : p.commits.map((c) => `- ${c.subject}`)), ...(p.tasks ?? []).map((x) => `- ${x}`)].join("\n");
          }),
        ].join("\n\n"),
      )
      .join("\n\n\n");
}

export interface Act {
  onRead: (key: string) => void;
  onWrite: (key: string) => void;
}

export function Book({ journal: d, onRead, onWrite }: { journal: ForgeJournal } & Act) {
  const t = useT();
  const text = useAsText();
  const today = todayLocal();
  const by = useMemo(() => new Map(d.entries.map((e) => [e.date, e])), [d.entries]);
  // Today has its page even before it is written.
  const days = useMemo(() => [...new Set([today, ...d.entries.map((e) => e.date)])].sort((a, b) => b.localeCompare(a)), [d.entries, today]);
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked && days.includes(picked) ? picked : (d.entries[0]?.date ?? today);
  const at = days.indexOf(day);
  const e = by.get(day);
  const spread = useRef<HTMLDivElement>(null);
  const was = useRef(at);
  const turn = (to: number) => days[to] && setPicked(days[to]!);
  const latest = useRef(turn);
  latest.current = turn;
  const place = useRef(at);
  place.current = at;
  useEffect(() => {
    const key = (x: KeyboardEvent) => {
      if (x.defaultPrevented || x.altKey || x.ctrlKey || x.metaKey || (x.target as HTMLElement).closest("input,textarea,select,[role=tablist],[role=radiogroup],[role=dialog],[role=menu],[data-walk]") || document.querySelector("[role=dialog]")) return;
      if (x.key === "ArrowLeft") latest.current(place.current + 1);
      else if (x.key === "ArrowRight") latest.current(place.current - 1);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  // The leaf turns around the spine, towards the older days or back.
  useLayoutEffect(() => {
    const older = at > was.current;
    if (at === was.current) return;
    was.current = at;
    const el = spread.current;
    if (!el || !life()) return;
    const [left, right] = el.querySelectorAll<HTMLElement>(".smith-leaf");
    const leaf = older ? left : right;
    const other = older ? right : left;
    leaf?.animate([{ transform: `perspective(1600px) rotateY(${older ? 82 : -82}deg)`, filter: "brightness(.55)" }, { transform: "none", filter: "none" }], { duration: 460, easing: "cubic-bezier(.2,.75,.25,1)" });
    other?.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
    el.parentElement?.querySelector(`[data-day="${day}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [at, day]);

  const months = new Map<string, string[]>();
  for (const x of days) months.set(x.slice(0, 7), [...(months.get(x.slice(0, 7)) ?? []), x]);
  const date = evening(day);
  const hours = Array.from({ length: 24 }, (_, h) => e?.projects.flatMap((p) => p.commits).filter((c) => new Date(c.date).getHours() === h).length ?? 0);
  return (
    <div className="smith-reading">
      <div className="smith-cover arrive">
        <div ref={spread} className="paper smith-spread">
          <section className="smith-leaf smith-left" aria-label={fmtDayMonth(date)}>
            <div className="flex items-start justify-between gap-4">
              <time dateTime={day} className={`figure block text-[clamp(6rem,13vw,10.5rem)] leading-[.82] ${day === today ? "text-crimson-500" : "text-ivory-50"}`}>
                {date.getDate()}
              </time>
              <span className="shrink-0 rounded-full bg-[#17171a] p-1" style={{ color: "#f2ede3" }}>
                <PhaseDisc phase={moonPhase(date)} className="size-10" />
              </span>
            </div>
            <p className="title mt-4 text-xl text-ivory-50 first-letter:uppercase">{fmtWeekday(date)}</p>
            <p className="text-[15px] text-ivory-400">{monthName(day.slice(0, 7))}</p>
            {e && e.commits > 0 && (
              <div className="mt-7">
                <p className="mb-1 text-[13px] text-ivory-400">{t("smith.book.hours")}</p>
                <Bars bare height={64} label={t("smith.book.hours")} say={(n) => t(n === 1 ? "smith.commit" : "smith.commits", { n })} points={hours.map((v, h) => ({ at: `${h} h`, v }))} />
                <p className="mt-1 flex justify-between text-xs text-ivory-400" aria-hidden="true">
                  <span>0 h</span>
                  <span>12 h</span>
                  <span>24 h</span>
                </p>
              </div>
            )}
            {e?.edited && (
              <span className="chip mt-5" title={t("forge.journal.editedHint")}>
                {t("forge.journal.edited")}
              </span>
            )}
          </section>
          <section className="smith-leaf smith-right" aria-live="polite">
            {e ? (
              <>
                <div className="space-y-7">
                  {e.projects.map((p) => (
                    <Work key={p.name} project={p} />
                  ))}
                </div>
                <div className="mt-8 flex flex-wrap items-center gap-1.5">
                  <button className="pill-line" onClick={() => onRead(day)}>
                    {t("forge.journal.read")}
                  </button>
                  <button className="pill-line" disabled={!d.agent} onClick={() => onWrite(day)}>
                    {t("forge.journal.again")}
                  </button>
                  <button className="pill-line" onClick={() => void copyText(text([e]), t("smith.book.copied"))}>
                    {t("smith.book.copy")}
                  </button>
                </div>
              </>
            ) : (
              <div className="smith-blank">
                <h2 className="title text-2xl text-ivory-50">{t(d.entries.length ? "smith.book.blank" : "forge.journal.empty")}</h2>
                <p className="mt-2 max-w-[44ch] text-[15.5px] leading-relaxed text-ivory-300">{t(d.entries.length ? "smith.book.blankLead" : "forge.journal.emptyLead")}</p>
                <button className="pill-red mt-6" disabled={!d.agent} onClick={() => onWrite(day)}>
                  {t(d.writing ? "forge.journal.writing" : "smith.book.write")}
                </button>
              </div>
            )}
          </section>
        </div>
        <div className="flex items-center justify-between gap-3 px-1 pt-2">
          <button className="pill-ghost" disabled={!days[at + 1]} onClick={() => turn(at + 1)}>
            <Icon name="next" className="size-4 rotate-180" /> {days[at + 1] ? fmtDayMonth(evening(days[at + 1]!)) : t("smith.book.first")}
          </button>
          <button className="pill-ghost" disabled={at < 1} onClick={() => turn(at - 1)}>
            {at > 0 ? fmtDayMonth(evening(days[at - 1]!)) : t("smith.book.last")} <Icon name="next" className="size-4" />
          </button>
        </div>
      </div>
      <nav className="smith-marks scrollbar-thin" aria-label={t("smith.book.index")}>
        {[...months].map(([month, list]) => (
          <div key={month} className="smith-marks-month">
            <h2 className="text-[13px] text-ivory-400 first-letter:uppercase">{monthName(month)}</h2>
            <ul>
              {list.map((x) => {
                const n = by.get(x)?.commits ?? 0;
                return (
                  <li key={x}>
                    <button data-day={x} className="smith-mark" aria-current={x === day ? "date" : undefined} data-blank={by.has(x) ? undefined : ""} onClick={() => setPicked(x)}>
                      <span className="num">{Number(x.slice(8))}</span>
                      <span className="max-lg:hidden">{fmtWeekday(evening(x))}</span>
                      <i style={{ width: `${n ? Math.min(100, 14 + Math.sqrt(n) * 9) : 0}%` }} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}

/** What one project got that day. */
export function Work({ project: p }: { project: ForgeJournalEntry["projects"][number] }) {
  const count = useCount();
  return (
    <article>
      <h3 className="flex flex-wrap items-center gap-x-3">
        <Logo kind="project" name={p.name} size={28} />
        <Link href={`/projects/${p.name}`} className="title text-lg text-ivory-50 hover:underline">
          {p.title}
        </Link>
        <span className="text-[13px] text-ivory-400">{[p.commits.length > 0 && count("forge.journal.commits", p.commits.length), Boolean(p.focus) && spent(p.focus!)].filter(Boolean).join(", ")}</span>
      </h3>
      {p.summary && <p className="mt-2 max-w-[66ch] text-[15.5px] leading-relaxed text-ivory-200">{p.summary}</p>}
      <CommitLines commits={p.commits} folded={Boolean(p.summary)} />
      {p.tasks?.map((x, i) => (
        <p key={i} className="mt-1.5 flex gap-3 text-sm text-ivory-200">
          <Icon name="check" className="mt-0.5 size-4 w-10 shrink-0 text-ivory-500" />
          <span className="min-w-0 break-words">{x}</span>
        </p>
      ))}
    </article>
  );
}

function CommitLines({ commits, folded }: { commits: ForgeJournalEntry["projects"][number]["commits"]; folded: boolean }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const shown = all ? commits : commits.slice(0, folded ? 3 : 6);
  return (
    <>
      <ul className="mt-2.5 space-y-1.5 text-sm text-ivory-300">
        {shown.map((c) => (
          <li key={c.hash} className="flex gap-3">
            <time className="num w-10 shrink-0 text-ivory-500">{new Date(c.date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</time>
            <span className="min-w-0 break-words">{c.subject}</span>
          </li>
        ))}
      </ul>
      {commits.length > shown.length && (
        <button className="link mt-1 min-h-10" onClick={() => setAll(true)}>
          {t("forge.journal.more", { n: commits.length - shown.length })}
        </button>
      )}
    </>
  );
}

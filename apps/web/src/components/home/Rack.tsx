import type { DailyContract, DaysLog } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtDayMonth, fmtWeekday, todayLocal } from "../../lib/date";
import { usePrefs } from "../../lib/prefs";
import { actions, useAction } from "../../lib/queries";
import { useMenu } from "../ContextMenu";
import { useItemMenus } from "../ItemMenus";
import { StatGlyph } from "../StatGlyph";
import { WaxSeal } from "../WaxSeal";
import "./today.css";

/** Where the rolls lie in a niche: three, then two between them, then one. */
const LIE = [[-13, 0], [13, 0], [0, 0], [-6.5, -11.5], [6.5, -11.5], [0, -23]] as const;
const spots = (n: number) => (n === 1 ? [LIE[2]] : n === 2 ? [[-6.5, 0], [6.5, 0]] : n === 3 ? [[-6.5, 0], [6.5, 0], [0, -11.5]] : LIE.slice(0, Math.min(n, 6)));

/** Five weeks of kept contracts as a rack of rolls: a niche a day, a roll for each one sealed. */
export function Rack({ log, day, onPick }: { log: DaysLog | undefined; day: string; onPick: (day: string) => void }) {
  const t = useT();
  const loc = usePrefs().lang === "fr" ? "fr-FR" : "en-GB";
  const box = useRef<HTMLDivElement>(null);
  const today = new Date();
  const days = Array.from({ length: 35 }, (_, i) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7) - 28 + i, 12));
  const now = todayLocal();
  return (
    <div
      ref={box}
      className="rack night"
      onKeyDown={(e) => {
        const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[e.key];
        const all = [...box.current!.querySelectorAll<HTMLButtonElement>("button")];
        const next = by && all[all.indexOf(document.activeElement as HTMLButtonElement) + by];
        if (!next || next.disabled) return;
        e.preventDefault();
        next.focus();
        next.click();
      }}
    >
      {days.slice(0, 7).map((d) => (
        <span key={d.getDay()} className="rack-week" aria-hidden="true">
          {d.toLocaleDateString(loc, { weekday: "short" }).slice(0, 2)}
        </span>
      ))}
      {days.map((d) => {
        const key = todayLocal(d);
        const n = log?.contracts[key] ?? 0;
        const say = d.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" });
        return (
          <button
            key={key}
            type="button"
            className="niche"
            disabled={key > now}
            aria-pressed={key === day}
            aria-current={key === now ? "date" : undefined}
            aria-label={`${say}, ${n ? t("today.keptN", { n }) : t("today.none")}`}
            onClick={() => onPick(key)}
          >
            <svg viewBox="-26 -46 52 52" aria-hidden="true">
              {spots(n).map(([x, y], i) =>
                n ? (
                  <g key={i} transform={`translate(${x} ${y - 6.5})`} className="niche-roll" style={{ transitionDelay: `${i * 18}ms` }}>
                    <circle r="6.300" fill="#e2d4b2" stroke="#120d08" strokeWidth="1.100" />
                    <path d="M3.800 0a3.800 3.800 0 1 1 -3.400 -3.700a2.400 2.400 0 1 1 -1.200 4.200" fill="none" stroke="#6b5531" strokeWidth="1.100" />
                    {(i + d.getDate()) % 3 === 0 && <circle cy="4.800" r="2.300" fill="#c02038" />}
                  </g>
                ) : null,
              )}
            </svg>
            <span className="num">
              {d.getDate()}
              {n > 6 && <b>+{n - 6}</b>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The day taken out of the rack, unrolled. */
export function Unrolled({ day }: { day: string }) {
  const t = useT();
  const q = useQuery({ queryKey: ["contracts", "history", day], queryFn: () => api<DailyContract[]>(`/api/contracts/history?limit=100&day=${day}`), placeholderData: (old) => old });
  const d = new Date(`${day}T12:00`);
  const list = q.data ?? [];
  return (
    <div className="unrolled">
      <span className="unrolled-rod" aria-hidden="true" />
      <div key={day} className="paper unrolled-sheet">
        <h3 className="title text-[1.35rem] leading-tight">
          <span className="capitalize-first inline-block">{fmtWeekday(d)}</span> {fmtDayMonth(d)}
        </h3>
        {list.length ? (
          <ol className={`mt-3 ${q.isPlaceholderData ? "opacity-40" : ""}`}>
            {[...list].reverse().map((c) => (
              <Line key={c.id} c={c} />
            ))}
          </ol>
        ) : (
          !q.isLoading && <p className="mt-3 pb-3 text-[15.5px] text-ivory-300">{t(day === todayLocal() ? "sky.rackToday" : "sky.rackNone")}</p>
        )}
      </div>
      <span className="unrolled-rod" aria-hidden="true" />
    </div>
  );
}

function Line({ c }: { c: DailyContract }) {
  const t = useT();
  const menus = useItemMenus();
  const menu = useMenu(() => menus.contract(c), c.title);
  const toggle = useAction(actions.toggleContract);
  return (
    <li className="flex min-h-[2.9rem] items-center gap-3 py-1 text-[15.5px]" {...menu}>
      <WaxSeal checked onToggle={() => toggle.mutate(c.id)} disabled={toggle.isPending} label={t("contracts.reopen", { title: c.title })} />
      <span className="min-w-0 flex-1 text-ivory-100 [overflow-wrap:anywhere]">{c.title}</span>
      <StatGlyph stat={c.stat} className="size-3.5 shrink-0 text-ivory-400" />
      <span className="num text-[13.5px] text-ivory-300">{c.completedAt ? new Date(c.completedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
    </li>
  );
}

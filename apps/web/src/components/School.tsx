import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { localDay, useActivity, useTimetable, type Activity, type Seance } from "../lib/school";
import { setUi, useUi } from "../lib/ui";
import { Icon, type IconName } from "./Icon";
import { Drawer } from "./Overlay";
import { Empty } from "./ui";
import { plain } from "../lib/titles";

const hm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
/** "Mardi 15 décembre": only the first letter up (CSS capitalize would do every word). */
const dayLabel = (day: string) => {
  const s = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Monday of the week holding `d`, at midnight. */
const mondayOf = (d: Date) => {
  const m = new Date(d);
  m.setHours(0, 0, 0, 0);
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
};

type Block = Seance & { parts: number };
/** The same course before and after lunch is one block ("Projet 07:30–16:30"). */
function merge(list: Seance[]): Block[] {
  const out: Block[] = [];
  for (const s of [...list].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const last = out.at(-1);
    if (last && last.title === s.title && last.room === s.room && new Date(s.startsAt).getTime() - new Date(last.endsAt).getTime() <= 2 * 3600_000)
      out[out.length - 1] = { ...last, endsAt: s.endsAt, parts: last.parts + 1 };
    else out.push({ ...s, parts: 1 });
  }
  return out;
}

/** What a session is, for its colour: an exam, a prosit (aller or retour), group work, a class. */
function sessionKind(s: Seance): "exam" | "prosit" | "group" | "class" {
  const t = `${s.title} ${s.subject ?? ""}`.toLowerCase();
  if (/examen|contr[oô]le|cctl|partiel|soutenance/.test(t)) return "exam";
  if (/prosit/.test(t)) return "prosit";
  if (/travail de groupe|projet|aercr|autonomie/.test(t)) return "group";
  return "class";
}
const KIND_STYLE = {
  exam: "bg-crimson-500/20 before:bg-crimson-500",
  prosit: "bg-ember-500/[.11] before:bg-ember-400",
  group: "bg-ivory-100/[.035] before:hatch before:text-ivory-400",
  class: "bg-ivory-100/[.07] before:bg-ivory-200",
} as const;

/** The school week, Monday to Friday: one column a day, a day without classes is a company day. */
export function WeekTimetable() {
  const t = useT();
  const [offset, setOffset] = useState(0);
  const monday = mondayOf(new Date(Date.now() + offset * 7 * 86400_000));
  const end = new Date(monday.getTime() + 7 * 86400_000);
  const { data } = useTimetable(offset === 0 ? undefined : { from: monday.toISOString(), to: end.toISOString() });
  if (!data?.available) return null;
  const all = [...Array(7)].map((_, i) => localDay(new Date(monday.getTime() + i * 86400_000 + 12 * 3600_000).toISOString()));
  const byDay = new Map<string, Seance[]>();
  for (const s of data.seances) {
    const d = localDay(s.startsAt);
    if (all.includes(d)) byDay.set(d, [...(byDay.get(d) ?? []), s]);
  }
  // Weekdays always; Saturday and Sunday only with classes.
  const days = all.filter((d, i) => i < 5 || byDay.has(d));
  const today = localDay(new Date().toISOString());
  const now = Date.now();
  const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, o);
  const school = days.filter((d) => byDay.has(d)).length;
  return (
    <section aria-labelledby="h-week" className="mb-12">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 id="h-week" className="title text-[19px] text-ivory-50">
          {offset === 0 ? t("tt.thisWeek") : offset === 1 ? t("tt.nextWeek") : t("tt.title")}
        </h2>
        <span className="text-sm text-ivory-400">
          {t("tt.range", { from: fmt(days[0]!, { day: "numeric" }), to: fmt(days.at(-1)!, { day: "numeric", month: "long" }) })},{" "}
          {school ? t("tt.schoolDays", { n: school }) : t("tt.companyWeek")}
        </span>
        <div className="ml-auto flex items-center gap-1">
          {offset !== 0 && (
            <button className="pill-ghost" onClick={() => setOffset(0)}>
              {t("tt.now")}
            </button>
          )}
          <button className="pill-ghost size-10 px-0" onClick={() => setOffset((o) => o - 1)} aria-label={t("tt.prev")}>
            <Icon name="next" className="size-4 rotate-180" />
          </button>
          <button className="pill-ghost size-10 px-0" onClick={() => setOffset((o) => o + 1)} aria-label={t("tt.next")}>
            <Icon name="next" className="size-4" />
          </button>
        </div>
      </div>
      <div className="grid sm:grid-cols-5" style={days.length > 5 ? { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` } : undefined}>
        {days.map((d) => {
          const blocks = merge(byDay.get(d) ?? []);
          const isToday = d === today;
          return (
            <div key={d} className={`relative flex flex-col gap-2 border-t-2 py-3 max-sm:grid max-sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:min-h-36 sm:px-2 sm:pb-1 ${isToday ? "border-crimson-500" : "border-ivory-100/[.12]"}`}>
              <p className={`flex items-baseline gap-1.5 max-sm:flex-col max-sm:gap-1 ${isToday ? "text-ivory-50" : d < today ? "text-ivory-500" : "text-ivory-300"}`}>
                <span className="figure text-[1.6rem]">{fmt(d, { day: "numeric" })}</span>
                <span className="text-[13px] capitalize">{fmt(d, { weekday: "long" })}</span>
              </p>
              {!blocks.length ? (
                <p className="text-[13px] text-ivory-500 max-sm:self-center">{t("tt.companyDay")}</p>
              ) : (
                <ol className="space-y-1.5">
                  {blocks.map((s) => {
                    const k = sessionKind(s);
                    const live = new Date(s.startsAt).getTime() <= now && now < new Date(s.endsAt).getTime();
                    const past = new Date(s.endsAt).getTime() < now;
                    const look = `relative block overflow-hidden rounded-md py-2 pl-3.5 pr-2 before:absolute before:inset-y-0 before:left-0 before:w-[4px] before:content-[''] ${KIND_STYLE[k]}`;
                    const body = (
                      <>
                        <span className={`num block text-xs ${live ? "font-semibold text-crimson-300" : "text-ivory-400"}`}>
                          {hm(s.startsAt)}–{hm(s.endsAt)}
                          {live && `, ${t("tt.live")}`}
                        </span>
                        <span className={`mt-0.5 block break-words text-[14px] font-semibold leading-snug ${past ? "text-ivory-400" : "text-ivory-50"}`}>{s.title}</span>
                        {(s.room || s.teacher) && <span className="mt-0.5 block break-words text-xs leading-snug text-ivory-400">{[s.room, s.teacher].filter(Boolean).join(", ")}</span>}
                      </>
                    );
                    return (
                      <li key={s.code}>
                        {s.unitId ? (
                          <Link href={`/courses/${s.unitId}`} className={`${look} hover:brightness-125`}>
                            {body}
                          </Link>
                        ) : (
                          <div className={look}>{body}</div>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-ivory-500">
        {data.lastError ? (
          <span className="text-crimson-300">{t("tt.error")}</span>
        ) : data.lastRun ? (
          t("tt.updated", { ago: fmtAgo(data.lastRun) })
        ) : (
          t("tt.never")
        )}
      </p>
    </section>
  );
}

const KIND_ICON: Record<Activity["kind"], IconName> = {
  file: "file",
  "file-updated": "refresh",
  prosit: "courses",
  "prosit-tab": "courses",
  deadline: "deadlines",
  "deadline-moved": "deadlines",
  timetable: "calendar",
  exam: "exam",
  grade: "exam",
  revision: "grimoire",
  "sync-error": "refresh",
};

export function useUnread() {
  const { data } = useActivity();
  return data?.filter((a) => !a.read).length ?? 0;
}

/** Everything that arrived by itself, newest first; opening it marks all read. */
export function NotificationsDrawer() {
  const t = useT();
  const ui = useUi();
  const qc = useQueryClient();
  const { data } = useActivity();
  const [, go] = useLocation();
  const [unreadAtOpen, setUnreadAtOpen] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!ui.notifs || !data) return;
    setUnreadAtOpen(new Set(data.filter((a) => !a.read).map((a) => a.id)));
    if (data.some((a) => !a.read)) void api("/api/activity/read", { method: "POST" }).then(() => qc.invalidateQueries({ queryKey: ["activity"] }));
    // Only when opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.notifs]);
  if (!ui.notifs) return null;
  const close = () => setUi({ notifs: false });
  const groups = new Map<string, Activity[]>();
  for (const a of data ?? []) groups.set(localDay(a.at), [...(groups.get(localDay(a.at)) ?? []), a]);
  return (
    <Drawer title={t("notifs.title")} onClose={close}>
      {!data?.length ? (
        <Empty>{t("notifs.empty")}</Empty>
      ) : (
        <div className="space-y-8">
          {[...groups].map(([day, items]) => (
            <section key={day}>
              <h3 className="title mb-1 text-[15px] text-ivory-50">{dayLabel(day)}</h3>
              <ul>
                {items.map((a) => {
                  const fresh = unreadAtOpen.has(a.id);
                  const inner = (
                    <>
                      <span className={`mt-0.5 grid size-5 shrink-0 place-items-center ${fresh ? "text-crimson-400" : "text-ivory-500"}`}>
                        <Icon name={KIND_ICON[a.kind] ?? "note"} className="size-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[14.5px] leading-snug ${fresh ? "font-semibold text-ivory-50" : "text-ivory-200"}`}>{plain(a.title)}</span>
                        {a.detail && (
                          <span className="mt-0.5 block text-[13px] leading-snug text-ivory-400">
                            {a.kind.startsWith("deadline") && /^\d{4}-/.test(a.detail)
                              ? new Date(a.detail).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
                              : plain(a.detail)}
                          </span>
                        )}
                      </span>
                      <span className="num shrink-0 pt-0.5 text-xs text-ivory-500">{hm(a.at)}</span>
                    </>
                  );
                  return (
                    <li key={a.id} className="row -mx-2 rounded-lg hover:bg-ivory-100/[.04]">
                      {a.link ? (
                        <Link href={a.link} onClick={close} className="flex gap-3 px-2 py-3">
                          {inner}
                        </Link>
                      ) : (
                        <div className="flex gap-3 px-2 py-3">{inner}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <button className="pill-line" onClick={() => (close(), go("/settings#moodle"))}>
            {t("notifs.settings")}
          </button>
        </div>
      )}
    </Drawer>
  );
}

/** Topbar bell with the unread count. */
export function NotifBell() {
  const t = useT();
  const n = useUnread();
  return (
    <button className="pill-ghost relative size-11 px-0 md:size-10" onClick={() => setUi({ notifs: true })} aria-label={n ? t("notifs.unread", { n }) : t("notifs.title")}>
      <svg
        viewBox="0 0 24 24"
        className="size-[18px]"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </svg>
      {n > 0 && (
        <span className="num absolute right-0 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-crimson-400 px-1 text-[11px] font-bold text-ink-950 ring-2 ring-ink-950">
          {n > 99 ? "99+" : n}
        </span>
      )}
    </button>
  );
}

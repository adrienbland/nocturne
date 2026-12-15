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

const hm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
/** "Mardi 15 décembre": only the first letter up (CSS capitalize would do every word). */
const dayLabel = (day: string) => {
  const s = new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** The next school days from the portal timetable, a column per day on wide screens. */
export function WeekTimetable() {
  const t = useT();
  const { data } = useTimetable();
  const [offset, setOffset] = useState(0);
  if (!data?.available) return null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() + offset * 7);
  const days = [...Array(7)].map((_, i) => localDay(new Date(start.getTime() + i * 86400_000).toISOString()));
  const byDay = new Map<string, Seance[]>();
  for (const s of data.seances) {
    const d = localDay(s.startsAt);
    if (days.includes(d)) byDay.set(d, [...(byDay.get(d) ?? []), s]);
  }
  const shown = days.filter((d) => byDay.has(d));
  const today = localDay(new Date().toISOString());
  return (
    <section aria-labelledby="h-week" className="mb-10">
      <div className="mb-3 flex items-baseline gap-3">
        <h2 id="h-week" className="title text-lg">
          {t("tt.title")}
        </h2>
        <span className="text-xs text-ivory-500">
          {data.lastError ? (
            <span className="text-crimson-300">{t("tt.error")}</span>
          ) : data.lastRun ? (
            t("tt.updated", { ago: fmtAgo(data.lastRun) })
          ) : (
            t("tt.never")
          )}
        </span>
        <div className="ml-auto flex gap-1">
          <button className="pill-ghost size-8 px-0" onClick={() => setOffset((o) => o - 1)} aria-label={t("tt.prev")}>
            ‹
          </button>
          {offset !== 0 && (
            <button className="pill-ghost h-8 px-2 text-xs" onClick={() => setOffset(0)}>
              {t("tt.now")}
            </button>
          )}
          <button className="pill-ghost size-8 px-0" onClick={() => setOffset((o) => o + 1)} aria-label={t("tt.next")}>
            ›
          </button>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-ivory-500">{t("tt.company")}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {shown.map((d) => (
            <div key={d} className={`rounded-xl border p-3 ${d === today ? "border-crimson-500/50 bg-crimson-500/5" : "border-ink-700 bg-ink-900/60"}`}>
              <p className="mb-2 text-xs font-medium text-ivory-400">{dayLabel(d)}</p>
              <ol className="space-y-2">
                {byDay.get(d)!.map((s) => (
                  <li key={s.code} className="text-sm leading-snug">
                    <span className="num block text-[11px] text-ivory-500">
                      {hm(s.startsAt)}–{hm(s.endsAt)}
                      {s.room && ` · ${s.room}`}
                    </span>
                    <span className="text-ivory-100">{s.title}</span>
                    {s.subject && s.subject !== s.title && <span className="block text-xs text-ivory-500">{s.subject}</span>}
                    {s.teacher && <span className="block text-xs text-ivory-600">{s.teacher}</span>}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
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
        <div className="space-y-6">
          {[...groups].map(([day, items]) => (
            <section key={day}>
              <h3 className="mb-2 text-xs font-medium text-ivory-500">{dayLabel(day)}</h3>
              <ul className="divide-y divide-ink-800 overflow-hidden rounded-xl border border-ink-700">
                {items.map((a) => {
                  const inner = (
                    <>
                      <span className="relative mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-ink-800 text-ivory-300">
                        <Icon name={KIND_ICON[a.kind] ?? "note"} className="size-4" />
                        {unreadAtOpen.has(a.id) && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-crimson-500" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-ivory-100">{a.title}</span>
                        {a.detail && (
                          <span className="block truncate text-xs text-ivory-500">
                            {a.kind.startsWith("deadline") && /^\d{4}-/.test(a.detail)
                              ? new Date(a.detail).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
                              : a.detail}
                          </span>
                        )}
                      </span>
                      <span className="num shrink-0 text-[11px] text-ivory-600">{hm(a.at)}</span>
                    </>
                  );
                  return (
                    <li key={a.id}>
                      {a.link ? (
                        <Link href={a.link} onClick={close} className="flex gap-3 p-3 hover:bg-ink-850">
                          {inner}
                        </Link>
                      ) : (
                        <div className="flex gap-3 p-3">{inner}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <button className="text-sm text-ivory-400 underline-offset-4 hover:underline" onClick={() => (close(), go("/settings"))}>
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
    <button className="pill-ghost relative size-9 px-0" onClick={() => setUi({ notifs: true })} aria-label={n ? t("notifs.unread", { n }) : t("notifs.title")}>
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
        <span className="num absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-crimson-500 px-1 text-[10px] font-semibold text-white">
          {n > 99 ? "99+" : n}
        </span>
      )}
    </button>
  );
}

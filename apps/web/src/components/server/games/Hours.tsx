import type { GameSchedule, GameServer, GameTask } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { usePrefs } from "../../../lib/prefs";
import { api } from "../../../lib/api";
import { Dialog, Empty, Field, LoadError, SectionTitle, Skeleton, Switch, SwitchRow } from "../../ui";
import { useAdmin } from "../admin";
import { dayClock, useSend } from "../kit";
import { url } from "./shared";

const TASKS: [GameTask, MessageKey][] = [
  ["restart", "gm.h.restart"],
  ["stop", "gm.h.stop"],
  ["start", "gm.h.start"],
  ["backup", "gm.h.backup"],
  ["command", "gm.h.command"],
];
/** Two letters a day, Monday first, in the language of the page. */
export const dayNames = (lang: string, long = false) => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(lang, { weekday: long ? "long" : "short" }).replace(".", ""));

/** What happens by the clock, kept and run by the panel: it works even when Nocturne is off. */
export function Hours({ s }: { s: GameServer }) {
  const t = useT();
  const { lang } = usePrefs();
  const admin = useAdmin();
  const [adding, setAdding] = useState(false);
  const q = useQuery({ queryKey: ["game-hours", s.id], queryFn: () => api<GameSchedule[]>(url(s.id, "/schedules")), retry: false });
  const flip = useSend(({ id, active }: { id: number; active: boolean }) => api(url(s.id, `/schedules/${id}`), { method: "PUT", body: { active } }), ["game-hours"]);
  const drop = useSend((id: number) => api(url(s.id, `/schedules/${id}`), { method: "DELETE" }), ["game-hours"]);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-40" />;
  const names = dayNames(lang);
  const what = (h: GameSchedule) =>
    h.tasks
      .map((x) => (x.action === "backup" ? t("gm.h.backup") : x.action === "command" ? x.payload : x.action === "power" ? t(TASKS.find(([k]) => k === x.payload)?.[1] ?? "games.kill") : x.action))
      .join(t("gm.h.then"));
  const add = (
    <button className={q.data.length ? "pill-line" : "pill-red"} disabled={!admin.open} onClick={() => setAdding(true)}>
      {t("gm.h.add")}
    </button>
  );
  return (
    <section className="max-w-3xl">
      {q.data.length ? (
        <>
          <SectionTitle action={add}>{t("gm.tab.hours")}</SectionTitle>
          <ul>
            {q.data.map((h) => (
              <li key={h.id} className="row flex min-h-16 flex-wrap items-center gap-x-5 gap-y-1 py-2.5">
                <span className={`figure w-20 shrink-0 text-[1.7rem] ${h.active ? "text-ivory-50" : "text-ivory-500"}`}>{h.at ?? "–"}</span>
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block truncate text-[15px] text-ivory-100">{h.name}</span>
                  <span className="block truncate text-[13px] text-ivory-400">
                    {what(h) || t("gm.h.nothing")}, {h.at ? (h.days === "1234567" ? t("gm.h.everyDay") : [...h.days].map((d) => names[Number(d) - 1]).join(" ")) : h.cron}
                    {h.active && h.next && !h.at && `, ${dayClock(h.next)}`}
                  </span>
                </span>
                <button className="pill-ghost" disabled={!admin.open || drop.isPending} onClick={() => drop.mutate(h.id)}>
                  {t("gm.h.remove")}
                </button>
                <Switch label={h.name} checked={h.active} disabled={!admin.open || flip.isPending} onChange={(active) => flip.mutate({ id: h.id, active })} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Empty title={t("gm.h.none")} action={add}>
          {t("gm.h.noneLead")}
        </Empty>
      )}
      {adding && <Add s={s} onClose={() => setAdding(false)} />}
    </section>
  );
}

function Add({ s, onClose }: { s: GameServer; onClose: () => void }) {
  const t = useT();
  const { lang } = usePrefs();
  const [d, setD] = useState({ name: "", at: "05:00", days: "1234567", task: "restart" as GameTask, command: "", copy: true });
  const send = useSend(() => api(url(s.id, "/schedules"), { body: { name: d.name.trim() || t(TASKS.find(([k]) => k === d.task)![1]), at: d.at, days: d.days, task: d.task, ...(d.task === "command" ? { command: d.command.trim() } : {}), ...(d.task === "restart" || d.task === "stop" ? { copy: d.copy } : {}) } }), ["game-hours"], onClose);
  const long = dayNames(lang, true);
  return (
    <Dialog
      title={t("gm.h.add")}
      onClose={onClose}
      footer={
        <button className="pill-red" disabled={!d.at || !d.days || send.isPending || (d.task === "command" && !d.command.trim())} onClick={() => send.mutate()}>
          {t("gm.h.save")}
        </button>
      }
    >
      <div className="space-y-5">
        <Field label={t("gm.h.what")}>
          <select className="field pr-8" value={d.task} onChange={(e) => setD({ ...d, task: e.target.value as GameTask })}>
            {TASKS.map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </select>
        </Field>
        {d.task === "command" && (
          <Field label={t("games.command")}>
            <input className="field font-mono" autoCapitalize="none" spellCheck={false} maxLength={500} value={d.command} onChange={(e) => setD({ ...d, command: e.target.value })} />
          </Field>
        )}
        <Field label={t("gm.h.at")}>
          <input type="time" className="field w-auto" value={d.at} onChange={(e) => setD({ ...d, at: e.target.value })} />
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ivory-200">{t("gm.h.days")}</legend>
          <div className="grid grid-cols-7 gap-1.5">
            {dayNames(lang).map((n, i) => {
              const k = String(i + 1);
              const on = d.days.includes(k);
              return (
                <button key={k} type="button" aria-pressed={on} aria-label={long[i]} onClick={() => setD({ ...d, days: on ? d.days.replace(k, "") : [...d.days, k].sort().join("") })} className={`h-10 rounded-md text-[13px] transition-colors ${on ? "bg-ivory-100 font-semibold text-ink-950" : "bg-ivory-100/[.06] text-ivory-300 hover:bg-ivory-100/[.12]"}`}>
                  {n}
                </button>
              );
            })}
          </div>
        </fieldset>
        {(d.task === "restart" || d.task === "stop") && <SwitchRow label={t("gm.h.copy")} hint={t("gm.h.copyHint")} checked={d.copy} onChange={(copy) => setD({ ...d, copy })} />}
        <Field label={t("gm.h.name")} hint={t("gm.h.optional")}>
          <input className="field" maxLength={100} value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </Field>
      </div>
    </Dialog>
  );
}

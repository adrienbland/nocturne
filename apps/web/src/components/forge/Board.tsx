import type { ForgeMilestone, ForgePriority, ForgeProjectDetail, ForgeTask, ForgeTaskState, ForgeTaskToggle } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtShortDate, relativeDays, todayLocal } from "../../lib/date";
import { toast, type MenuEntry } from "../../lib/menu";
import { actions, qk, useAction } from "../../lib/queries";
import { emitXp } from "../../lib/xp";
import { MenuButton } from "../ContextMenu";
import { Icon } from "../Icon";
import { sparks } from "../realm/air/touch";
import { life } from "../realm/alive";
import { Dialog, Field, FlipList, SectionTitle, Segmented } from "../ui";
import { fk, sayError, useForge, useStint } from "./common";

/** The tasks of a project: three columns, by drag or with the arrow keys, dates and milestones. */

const HOT = ["#fff3d6", "#ffc078", "#ef6a2e"];
const STEAM = ["#f2ede3", "#c4d3d8", "#8fa6ae"];
const COLUMNS = ["todo", "doing", "done"] as const;
type Layout = Record<ForgeTaskState, string[]>;
/** Finished tasks shown before "Tout voir". */
const DONE_SHOWN = 8;

const daysTo = (day: string) => Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${todayLocal()}T12:00:00Z`)) / 86_400_000);
/** "demain", "il y a 3 jours", "12 févr.". */
export const dueWord = (day: string) => (Math.abs(daysTo(day)) < 7 ? relativeDays(daysTo(day)) : fmtShortDate(`${day}T12:00:00`));
export function Due({ day, done }: { day: string; done?: boolean }) {
  const d = daysTo(day);
  return (
    <time dateTime={day} className={done ? "text-ivory-500" : d < 0 ? "text-crimson-400" : d <= 2 ? "text-ember-400" : "text-ivory-400"}>
      {dueWord(day)}
    </time>
  );
}

/** Moves a task to a column; finishing pays its XP. */
export function useMoveTask(name: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; state: ForgeTaskState; ids?: string[] }) => api<ForgeTaskToggle>(`/api/forge/tasks/${id}/move`, { body }),
    onSuccess: (r) => {
      emitXp(r.rpg);
      qc.setQueryData<ForgeProjectDetail>(fk.project(name), (d) => d && { ...d, tasks: d.tasks.map((x) => (x.id === r.task.id ? r.task : x)) });
      if (r.rpg) (void qc.invalidateQueries({ queryKey: qk.rpg }), void qc.invalidateQueries({ queryKey: qk.today }));
    },
    onError: sayError,
    onSettled: () => qc.invalidateQueries({ queryKey: fk.all }),
  });
}

export function Tick({ task, onClick, disabled }: { task: ForgeTask; onClick: () => void; disabled?: boolean }) {
  const t = useT();
  return (
    <button className="group/tick grid size-10 shrink-0 place-items-center" aria-label={t(task.done ? "forge.taskUndo" : "forge.taskDone", { name: task.title })} disabled={disabled} onClick={(e) => (!task.done && e.detail && life() === 2 && sparks(e.clientX, e.clientY, HOT, 18), onClick())}>
      {task.done ? (
        <span className="size-5 rounded-full bg-crimson-500 shadow-[inset_0_0_0_5px_#D7263D,inset_0_0_0_9px_#fff]" />
      ) : (
        <span className="grid size-5 place-items-center rounded-full ring-1 ring-ivory-500 transition-colors group-hover/tick:bg-crimson-500 group-hover/tick:ring-crimson-500">
          <span className="size-1.5 rounded-full bg-white opacity-0 group-hover/tick:opacity-100" />
        </span>
      )}
    </button>
  );
}

export function Board({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const name = d.project.name;
  const [title, setTitle] = useState("");
  const [milestone, setMilestone] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [over, setOver] = useState<Layout | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const refocus = useRef<string | null>(null);
  // The server's answer is back: the local layout has done its job.
  useEffect(() => setOver(null), [d.tasks]);
  // A card that changed column was made anew: the keyboard goes on from it.
  useLayoutEffect(() => {
    if (!refocus.current) return;
    box.current?.querySelector<HTMLElement>(`[data-grip="${refocus.current}"]`)?.focus();
    refocus.current = null;
  });

  const by = new Map(d.tasks.map((x) => [x.id, x]));
  const shown = d.tasks.filter((x) => !milestone || x.milestone === milestone);
  const inColumn = (c: ForgeTaskState) => shown.filter((x) => x.state === c).map((x) => x.id);
  const layout: Layout = over ?? { todo: inColumn("todo"), doing: inColumn("doing"), done: inColumn("done") };
  const move = useMoveTask(name);
  const add = useForge((text: string) => api(`/api/forge/projects/${name}/tasks`, { body: { title: text, ...(milestone ? { milestone } : {}) } }));
  const edit = useForge(({ id, ...body }: { id: string; priority?: ForgePriority; due?: string | null }) => api(`/api/forge/tasks/${id}`, { method: "PATCH", body }));
  const remove = useForge((id: string) => api(`/api/forge/tasks/${id}`, { method: "DELETE" }));

  // Twenty-five minutes on one task: it goes to the fire by itself.
  const [worked, setWorked] = useState<string | null>(null);
  const stint = useStint(name, () => worked && by.get(worked)?.state === "todo" && put(worked, "doing", 0));
  const contract = useAction(async (x: ForgeTask) => {
    await actions.createContract({ title: x.title, stat: "forge", priority: x.priority === 1 ? 1 : 3 });
    toast(t("smith.task.todayDone"));
    return null;
  });

  // The field is free at once: the next task can be typed while this one is saved.
  const submit = () => {
    const text = title.trim();
    if (!text) return;
    add.mutate(text, { onError: () => setTitle((now) => now || text) });
    setTitle("");
  };
  const columnOf = (id: string) => COLUMNS.find((c) => layout[c].includes(id))!;
  const placed = (id: string, to: ForgeTaskState, at: number): Layout => {
    const next = { todo: [...layout.todo], doing: [...layout.doing], done: [...layout.done] };
    for (const c of COLUMNS) next[c] = next[c].filter((x) => x !== id);
    next[to].splice(Math.max(0, at), 0, id);
    return next;
  };
  const send = (id: string, l: Layout) => {
    const state = COLUMNS.find((c) => l[c].includes(id))!;
    move.mutate({ id, state, ids: state === "done" ? undefined : l[state] }, { onError: () => setOver(null) });
  };
  const put = (id: string, to: ForgeTaskState, at: number) => {
    const next = placed(id, to, at);
    setOver(next);
    send(id, next);
    setStatus(t("forge.board.placed", { column: t(`forge.board.${to}`), at: Math.max(0, at) + 1, n: next[to].length }));
  };
  const keys = (e: KeyboardEvent, id: string) => {
    const c = columnOf(id);
    const at = layout[c].indexOf(id);
    const side = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!side && !step) return;
    e.preventDefault();
    const to = COLUMNS[COLUMNS.indexOf(c) + side];
    if (!to || (step && (at + step < 0 || at + step >= layout[c].length || c === "done"))) return;
    refocus.current = id;
    put(id, to, step ? at + step : Math.min(at, layout[to].length));
  };

  const drag = (e: PointerEvent) => {
    if (!held || !box.current) return;
    // Near the edge of the screen, the page follows.
    if (e.clientY < 90) window.scrollBy(0, -14);
    else if (e.clientY > innerHeight - 90) window.scrollBy(0, 14);
    const cols = [...box.current.querySelectorAll<HTMLElement>("[data-column]")];
    const away = (r: DOMRect) => Math.max(0, r.left - e.clientX, e.clientX - r.right) + Math.max(0, r.top - e.clientY, e.clientY - r.bottom);
    const col = cols.reduce((a, b) => (away(b.getBoundingClientRect()) < away(a.getBoundingClientRect()) ? b : a));
    const to = col.dataset.column as ForgeTaskState;
    const cards = [...col.querySelectorAll<HTMLElement>("[data-card]")].filter((x) => x.dataset.card !== held);
    const at = cards.findIndex((x) => e.clientY < x.getBoundingClientRect().top + x.offsetHeight / 2);
    const i = at < 0 ? cards.length : at;
    if (layout[to][i] !== held) setOver(placed(held, to, i));
  };
  const drop = (e: PointerEvent) => {
    if (held && over) {
      const to = COLUMNS.find((c) => over[c].includes(held));
      // Into the fire it sparks, into the water it hisses.
      if (life() === 2 && to !== by.get(held)?.state && to !== "todo") sparks(e.clientX, e.clientY, to === "doing" ? HOT : STEAM, 30);
      send(held, over);
    }
    setHeld(null);
  };
  // On the window: a card that changes place in the page loses its pointer capture.
  const live = useRef({ drag, drop });
  live.current = { drag, drop };
  useEffect(() => {
    if (!held) return;
    const onMove = (e: PointerEvent) => live.current.drag(e);
    const up = (e: PointerEvent) => live.current.drop(e);
    const cancel = () => (setHeld(null), setOver(null));
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [held]);

  const menu = (x: ForgeTask): (MenuEntry | false)[] => [
    { label: t("common.edit"), icon: "note", run: () => setOpen(x.id) },
    !x.done && { label: t("smith.task.stint"), icon: "bolt", run: () => (setWorked(x.id), stint.mutate(25)) },
    !x.done && { label: t("smith.task.today"), icon: "check", run: () => contract.mutate(x) },
    "sep",
    ...COLUMNS.map((c) => ({ label: t(`forge.board.${c}`), checked: x.state === c, run: () => x.state !== c && put(x.id, c, 0) })),
    "sep",
    ...([1, 2, 3] as const).map((p) => ({ label: t(`forge.priority.${p}`), checked: x.priority === p, run: () => edit.mutate({ id: x.id, priority: p }) })),
    "sep",
    { label: t("common.delete"), icon: "trash", danger: true, run: () => remove.mutate(x.id) },
  ];
  const opened = open ? by.get(open) : undefined;

  return (
    <div className="space-y-12">
      <section aria-labelledby="forge-tasks">
        <h2 id="forge-tasks" className="sr-only">
          {t("forge.taskTitle")}
        </h2>
        <form className="mb-6 flex max-w-2xl gap-2" onSubmit={(e) => (e.preventDefault(), submit())}>
          <input
            className="field"
            aria-label={t("forge.taskNew")}
            placeholder={milestone ? t("forge.taskNewIn", { name: d.milestones.find((m) => m.id === milestone)?.title ?? "" }) : t("forge.taskNew")}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <button className="pill-red h-10" disabled={!title.trim()}>
            {t("common.add")}
          </button>
        </form>
        <div ref={box} className="grid gap-5 lg:grid-cols-3">
          {COLUMNS.map((c) => {
            const ids = c === "done" && !all ? layout.done.slice(0, DONE_SHOWN) : layout[c];
            return (
              <div key={c} data-column={c} className="smith-well night" data-held={held ? "" : undefined}>
                <h3 className="relative flex min-h-12 items-center gap-2 px-4">
                  <span className="title text-[15px] text-ivory-50">{t(`forge.board.${c}`)}</span>
                  <span className="num text-[13px] text-ivory-300">{layout[c].length}</span>
                </h3>
                <FlipList className="relative min-h-24 space-y-2 px-3 pb-3">
                  {ids.map((id) => {
                    const x = by.get(id);
                    if (!x) return null;
                    const of = !milestone && d.milestones.find((m) => m.id === x.milestone);
                    return (
                      <li key={id} data-card={id} className="smith-piece" data-held={held === id || undefined}>
                        <button
                          data-grip={id}
                          className={`grid h-10 w-7 shrink-0 cursor-grab touch-none place-items-center rounded ${held === id ? "cursor-grabbing" : ""}`}
                          aria-label={t("forge.board.move", { name: x.title })}
                          title={t(`forge.priority.${x.priority}`)}
                          onKeyDown={(e) => keys(e, id)}
                          onPointerDown={(e) => e.button === 0 && setHeld(id)}
                        >
                          {/* The grip carries the priority: full, plain or faint. */}
                          <span className={`h-5 w-1.5 rounded-[2px] ${x.done ? "bg-ink-600" : x.priority === 1 ? "bg-crimson-500" : x.priority === 2 ? "bg-ivory-500" : "hatch text-ivory-600"}`} />
                        </button>
                        <Tick task={x} disabled={move.isPending} onClick={() => put(id, x.done ? "todo" : "done", 0)} />
                        <button className="min-h-10 min-w-0 flex-1 py-2 text-left" onClick={() => setOpen(id)}>
                          <span className={`block break-words text-[15px] leading-snug ${x.done ? "text-ivory-300 line-through decoration-ivory-500" : "text-ivory-50"}`}>
                            {x.title}
                            {x.priority === 1 && <span className="sr-only">, {t("forge.priority.1")}</span>}
                          </span>
                          {(x.due || of || x.notes) && !x.done && (
                            <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px]">
                              {x.due && <Due day={x.due} />}
                              {of && <span className="min-w-0 truncate text-ivory-400">{of.title}</span>}
                              {x.notes && <Icon name="note" className="size-3.5 text-ivory-500" />}
                            </span>
                          )}
                        </button>
                        <MenuButton build={() => menu(x)} label={t("forge.taskMenu", { name: x.title })} />
                      </li>
                    );
                  })}
                  {!layout[c].length && <li className="px-1 py-3 text-sm text-ivory-300">{t(`forge.board.${c}None`)}</li>}
                </FlipList>
                {c === "done" && layout.done.length > ids.length && (
                  <button className="link relative mx-4 mb-2 min-h-10" onClick={() => setAll(true)}>
                    {t("forge.board.allDone", { n: layout.done.length })}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-[13px] text-ivory-500 max-lg:hidden">{t("forge.board.hint")}</p>
        <p className="sr-only" role="status">
          {status}
        </p>
      </section>
      <Milestones name={name} list={d.milestones} chosen={milestone} onChoose={setMilestone} />
      {opened && <TaskDialog key={opened.id} task={opened} milestones={d.milestones} onClose={() => setOpen(null)} onState={(s) => s !== opened.state && put(opened.id, s, 0)} />}
    </div>
  );
}

function TaskDialog({ task: x, milestones, onClose, onState }: { task: ForgeTask; milestones: ForgeMilestone[]; onClose: () => void; onState: (s: ForgeTaskState) => void }) {
  const t = useT();
  const [v, setV] = useState({ title: x.title, priority: x.priority, due: x.due ?? "", notes: x.notes, milestone: x.milestone ?? "" });
  const [state, setState] = useState(x.state);
  const save = useForge(
    () => api(`/api/forge/tasks/${x.id}`, { method: "PATCH", body: { title: v.title, priority: v.priority, notes: v.notes, due: v.due || null, milestone: v.milestone || null } }),
    () => (onState(state), onClose()),
  );
  return (
    <Dialog
      title={t("forge.task.edit")}
      onClose={onClose}
      footer={
        <button form="forge-task" className="pill-red" disabled={!v.title.trim() || save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="forge-task" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        <Field label={t("common.title")}>
          <input className="field" required maxLength={200} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
        </Field>
        <Segmented className="flex [&>button]:px-2" label={t("forge.status")} value={state} onChange={setState} options={COLUMNS.map((c) => [c, t(`forge.board.${c}`)] as const)} />
        <Segmented className="flex [&>button]:px-2" label={t("forge.task.priority")} value={v.priority} onChange={(priority) => setV({ ...v, priority })} options={([1, 2, 3] as const).map((p) => [p, t(`forge.task.p${p}`)] as const)} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("forge.task.due")}>
            <input className="field num" type="date" value={v.due} onChange={(e) => setV({ ...v, due: e.target.value })} />
          </Field>
          {milestones.length > 0 && (
            <Field label={t("forge.milestone")}>
              <select className="field" value={v.milestone} onChange={(e) => setV({ ...v, milestone: e.target.value })}>
                <option value="">{t("forge.milestone.none")}</option>
                {milestones.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>
        <Field label={t("forge.task.notes")}>
          <textarea className="field h-auto min-h-28 resize-y py-2.5" maxLength={5000} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
        </Field>
      </form>
    </Dialog>
  );
}

function Milestones({ name, list, chosen, onChoose }: { name: string; list: ForgeMilestone[]; chosen: string | null; onChoose: (id: string | null) => void }) {
  const t = useT();
  const [editing, setEditing] = useState<ForgeMilestone | "new" | null>(null);
  const patch = useForge(({ id, ...body }: { id: string; done?: boolean }) => api(`/api/forge/milestones/${id}`, { method: "PATCH", body }));
  const remove = useForge((id: string) => (id === chosen && onChoose(null), api(`/api/forge/milestones/${id}`, { method: "DELETE" })));
  return (
    <section aria-labelledby="forge-milestones">
      <SectionTitle
        action={
          <button className="pill-line" onClick={() => setEditing("new")}>
            {t("forge.milestone.add")}
          </button>
        }
      >
        <span id="forge-milestones">{t("forge.milestone.title")}</span>
      </SectionTitle>
      {!list.length && <p className="max-w-[56ch] text-sm text-ivory-400">{t("forge.milestone.lead")}</p>}
      <ul className="space-y-2">
        {list.map((m) => (
          <li key={m.id} className="smith-line arrive grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 py-3 pl-5 pr-3 sm:grid-cols-[minmax(0,1fr)_minmax(12rem,1.1fr)_auto]" data-tone={m.doneAt ? "ok" : chosen === m.id ? "running" : undefined}>
            <button className="min-h-10 min-w-0 text-left" aria-pressed={chosen === m.id} onClick={() => onChoose(chosen === m.id ? null : m.id)}>
              <span className={`block break-words text-[15px] font-medium ${m.doneAt ? "text-ivory-500" : chosen === m.id ? "text-crimson-400" : "text-ivory-50"}`}>{m.title}</span>
              <span className="mt-0.5 block text-[13px] text-ivory-400">
                {m.doneAt ? t("forge.milestone.reached", { date: fmtShortDate(m.doneAt) }) : m.due ? <Due day={m.due} /> : t("forge.milestone.noDate")}
                {chosen === m.id && <span className="text-ivory-500">, {t("forge.milestone.only")}</span>}
              </span>
            </button>
            <div className="max-sm:order-3 max-sm:col-span-2">
              <span className="smith-forging" role="img" aria-label={t("forge.milestone.progress", { done: m.tasksDone, n: m.tasks })} data-done={m.doneAt ? "" : undefined}>
                <span style={{ width: `${(m.tasks ? m.tasksDone / m.tasks : m.doneAt ? 1 : 0) * 100}%` }} />
              </span>
              <p className="num mt-1 text-[13px] text-ivory-500">{t("forge.milestone.progress", { done: m.tasksDone, n: m.tasks })}</p>
            </div>
            <MenuButton
              label={t("forge.taskMenu", { name: m.title })}
              build={() => [
                { label: t(m.doneAt ? "forge.milestone.reopen" : "forge.milestone.finish"), icon: "check", run: () => patch.mutate({ id: m.id, done: !m.doneAt }) },
                { label: t("common.edit"), icon: "note", run: () => setEditing(m) },
                "sep",
                { label: t("common.delete"), icon: "trash", danger: true, run: () => remove.mutate(m.id) },
              ]}
            />
          </li>
        ))}
      </ul>
      {editing && <MilestoneDialog name={name} milestone={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function MilestoneDialog({ name, milestone: m, onClose }: { name: string; milestone: ForgeMilestone | null; onClose: () => void }) {
  const t = useT();
  const [title, setTitle] = useState(m?.title ?? "");
  const [due, setDue] = useState(m?.due ?? "");
  const save = useForge(() => api(m ? `/api/forge/milestones/${m.id}` : `/api/forge/projects/${name}/milestones`, { method: m ? "PATCH" : "POST", body: { title, due: due || null } }), onClose);
  return (
    <Dialog
      title={t(m ? "forge.milestone.edit" : "forge.milestone.add")}
      onClose={onClose}
      footer={
        <button form="forge-milestone" className="pill-red" disabled={!title.trim() || save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="forge-milestone" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        <Field label={t("common.title")}>
          <input className="field" autoFocus required maxLength={200} value={title} placeholder={t("forge.milestone.example")} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("forge.task.due")} hint={t("common.optional")}>
          <input className="field num" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}

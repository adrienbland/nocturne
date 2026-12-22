import type { ForgePriority, ForgeProjectDetail, ForgeTask, ForgeTaskToggle } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { askText, type MenuEntry } from "../../lib/menu";
import { qk } from "../../lib/queries";
import { emitXp } from "../../lib/xp";
import { MenuButton } from "../ContextMenu";
import { FlipList, SectionTitle } from "../ui";
import { fk, sayError } from "./common";

/** The project's tasks: add, tick (forge XP), drag or arrow keys to reorder. */
export function Tasks({ name, tasks }: { name: string; tasks: ForgeTask[] }) {
  const t = useT();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const open = tasks.filter((x) => !x.done);
  const done = tasks.filter((x) => x.done);
  const [order, setOrder] = useState<string[] | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const list = useRef<HTMLDivElement>(null);
  // The server's order is back: the local one has done its job.
  useEffect(() => setOrder(null), [tasks]);
  const shown = order ? order.flatMap((id) => open.find((x) => x.id === id) ?? []) : open;

  const refresh = () => qc.invalidateQueries({ queryKey: fk.all });
  const opts = { onError: sayError, onSettled: refresh };
  const add = useMutation({ mutationFn: (text: string) => api(`/api/forge/projects/${name}/tasks`, { body: { title: text } }), ...opts, onError: (e, text) => (setTitle((now) => now || text), sayError(e)) });
  // The field is free at once: the next task can be typed while this one is saved.
  const submit = () => {
    if (!title.trim()) return;
    add.mutate(title.trim());
    setTitle("");
  };
  const edit = useMutation({ mutationFn: ({ id, ...body }: { id: string; title?: string; priority?: ForgePriority }) => api(`/api/forge/tasks/${id}`, { method: "PATCH", body }), ...opts });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/forge/tasks/${id}`, { method: "DELETE" }), ...opts });
  const toggle = useMutation({
    mutationFn: (id: string) => api<ForgeTaskToggle>(`/api/forge/tasks/${id}/toggle`, { method: "POST" }),
    ...opts,
    onSuccess: (r) => {
      emitXp(r.rpg);
      qc.setQueryData<ForgeProjectDetail>(fk.project(name), (d) => d && { ...d, tasks: d.tasks.map((x) => (x.id === r.task.id ? r.task : x)) });
      void qc.invalidateQueries({ queryKey: qk.rpg });
      void qc.invalidateQueries({ queryKey: qk.today });
    },
  });
  const save = useMutation({ mutationFn: (ids: string[]) => api(`/api/forge/projects/${name}/tasks/order`, { method: "PUT", body: { ids } }), ...opts });

  const moved = (id: string, to: number) => {
    const ids = shown.map((x) => x.id);
    const from = ids.indexOf(id);
    if (to < 0 || to >= ids.length || to === from) return null;
    ids.splice(to, 0, ...ids.splice(from, 1));
    return ids;
  };
  const step = (task: ForgeTask, d: number) => {
    const at = shown.indexOf(task) + d;
    const ids = moved(task.id, at);
    if (!ids) return;
    setOrder(ids);
    setStatus(`${at + 1} / ${ids.length}`);
    save.mutate(ids);
  };
  const drag = (e: PointerEvent) => {
    if (!held || !list.current) return;
    const rows = [...list.current.children] as HTMLElement[];
    const y = e.clientY - list.current.getBoundingClientRect().top;
    const over = rows.findIndex((r) => y < r.offsetTop + r.offsetHeight);
    const ids = moved(held, over < 0 ? rows.length - 1 : over);
    if (ids) setOrder(ids);
  };
  const drop = () => {
    if (held && order) save.mutate(order);
    setHeld(null);
  };
  // On the window: a row that changes place in the page loses its pointer capture.
  const live = useRef({ drag, drop });
  live.current = { drag, drop };
  useEffect(() => {
    if (!held) return;
    const move = (e: PointerEvent) => live.current.drag(e);
    const up = () => live.current.drop();
    const cancel = () => (setHeld(null), setOrder(null));
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, [held]);
  const keys = (e: KeyboardEvent, task: ForgeTask) => {
    const d = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (d) (e.preventDefault(), step(task, d));
  };
  const menu = (x: ForgeTask): MenuEntry[] => [
    {
      label: t("forge.rename"),
      icon: "note",
      run: () => void askText({ title: t("forge.rename"), value: x.title }).then((v) => v?.trim() && edit.mutate({ id: x.id, title: v.trim() })),
    },
    { label: t("forge.moveUp"), disabled: shown[0] === x, run: () => step(x, -1) },
    { label: t("forge.moveDown"), disabled: shown[shown.length - 1] === x, run: () => step(x, 1) },
    "sep",
    ...([1, 2, 3] as const).map((p) => ({ label: t(`forge.priority.${p}`), checked: x.priority === p, run: () => edit.mutate({ id: x.id, priority: p }) })),
    "sep",
    { label: t("common.delete"), icon: "trash", danger: true, run: () => remove.mutate(x.id) },
  ];

  return (
    <section aria-labelledby="forge-tasks">
      <SectionTitle>
        <span id="forge-tasks">{t("forge.taskTitle")}</span>
      </SectionTitle>
      <form className="mb-2 flex gap-2" onSubmit={(e) => (e.preventDefault(), submit())}>
        <input className="field" aria-label={t("forge.taskNew")} placeholder={t("forge.taskNew")} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="pill-line h-10" disabled={!title.trim()}>
          {t("common.add")}
        </button>
      </form>
      <div ref={(el) => void (list.current = el?.firstElementChild as HTMLDivElement | null)}>
        <FlipList as="div" role="list" className="relative">
          {shown.map((x) => (
            <div key={x.id} role="listitem" className={`row flex min-h-12 items-center gap-1 ${held === x.id ? "rounded-lg bg-ivory-100/[.06]" : ""}`}>
              <button
                className={`grid size-10 shrink-0 cursor-grab touch-none place-items-center rounded ${held === x.id ? "cursor-grabbing" : ""}`}
                aria-label={t("forge.taskMove", { name: x.title })}
                title={t(`forge.priority.${x.priority}`)}
                onKeyDown={(e) => keys(e, x)}
                onPointerDown={(e) => e.button === 0 && setHeld(x.id)}
              >
                {/* The grip carries the priority: full, plain or faint. */}
                <span className={`h-5 w-1.5 rounded-[2px] ${x.priority === 1 ? "bg-crimson-500" : x.priority === 2 ? "bg-ivory-500" : "hatch text-ivory-600"}`} />
              </button>
              <button className="group/tick grid size-10 shrink-0 place-items-center" aria-label={t("forge.taskDone", { name: x.title })} disabled={toggle.isPending} onClick={() => toggle.mutate(x.id)}>
                <span className="grid size-5 place-items-center rounded-full ring-1 ring-ivory-500 transition-colors group-hover/tick:bg-crimson-500 group-hover/tick:ring-crimson-500">
                  <span className="size-1.5 rounded-full bg-white opacity-0 group-hover/tick:opacity-100" />
                </span>
              </button>
              <span className="min-w-0 flex-1 break-words py-2.5 text-[15px] leading-snug text-ivory-100">
                {x.title}
                {x.priority === 1 && <span className="sr-only">, {t("forge.priority.1")}</span>}
              </span>
              <MenuButton build={() => menu(x)} label={t("forge.taskMenu", { name: x.title })} />
            </div>
          ))}
        </FlipList>
      </div>
      <p className="sr-only" role="status">
        {status}
      </p>
      {!open.length && <p className="py-3 text-sm text-ivory-400">{t("forge.taskEmpty")}</p>}
      {done.length > 0 && (
        <details className="mt-3">
          <summary className="link inline-flex min-h-10 cursor-pointer items-center">{t("forge.taskFinished", { n: done.length })}</summary>
          <ul>
            {done.slice(0, 30).map((x) => (
              <li key={x.id} className="row flex min-h-11 items-center gap-1">
                <button className="grid size-10 shrink-0 place-items-center" aria-label={t("forge.taskUndo", { name: x.title })} onClick={() => toggle.mutate(x.id)}>
                  <span className="size-5 rounded-full bg-crimson-500 shadow-[inset_0_0_0_5px_#D7263D,inset_0_0_0_9px_#fff]" />
                </button>
                <span className="min-w-0 flex-1 break-words text-sm text-ivory-500 line-through decoration-ivory-600">{x.title}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

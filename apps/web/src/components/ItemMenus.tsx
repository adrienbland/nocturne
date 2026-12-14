import type { BossFight, DailyContract, DeadlineItem, HabitItem, RpgStat } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";
import { askText, copyText, toast, type MenuEntry } from "../lib/menu";
import { actions } from "../lib/queries";
import { setUi } from "../lib/ui";
import { emitXp } from "../lib/xp";
import { STATS } from "./ui";

type Rpg = { rpg?: import("@nocturne/shared").XpChange | null } | unknown;
const CATEGORIES: DeadlineItem["category"][] = ["academic", "project", "renewal", "personal"];

/** Runs an action, refreshes everything, shows XP, says what happened (with "Annuler" when possible). */
export function useRun() {
  const qc = useQueryClient();
  const t = useT();
  return async <T extends Rpg>(fn: () => Promise<T>, done?: string, undo?: () => Promise<unknown>) => {
    try {
      const res = await fn();
      emitXp((res as { rpg?: import("@nocturne/shared").XpChange | null } | null)?.rpg ?? null);
      await qc.invalidateQueries();
      if (done)
        toast(done, undo ? { action: { label: t("ops.undo"), run: () => void undo().then(() => qc.invalidateQueries(), () => toast(t("common.error"), { tone: "err" })) } } : {});
      return res;
    } catch (e) {
      toast(e instanceof ApiError && e.status !== 0 ? e.message : t("common.error"), { tone: "err" });
      return null;
    }
  };
}

/** Local date + n days, same time of day. */
const shift = (iso: string, days: number) => {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return d.toISOString();
};

export function useItemMenus() {
  const t = useT();
  const run = useRun();

  const contract = (c: DailyContract): MenuEntry[] => [
    { label: c.completed ? t("menu.reopen") : t("menu.complete"), icon: "contracts", hint: "Espace", run: () => void run(() => actions.toggleContract(c.id)) },
    !c.completed && { label: t("contracts.focus"), icon: "deadlines", hint: "F", run: () => setUi({ focus: true, focusContractId: c.id }) },
    "sep",
    {
      label: t("menu.priority"),
      children: ([1, 2, 3, 4, 5] as const).map((p) => ({ label: `P${p}`, hint: String(p), checked: c.priority === p, run: () => void run(() => actions.updateContract(c.id, { priority: p })) })),
    },
    { label: t("menu.stat"), children: STATS.map((s) => ({ label: t(`stat.${s}`), checked: c.stat === s, run: () => void run(() => actions.updateContract(c.id, { stat: s })) })) },
    {
      label: t("ops.rename"),
      icon: "note",
      hint: "F2",
      run: async () => {
        const title = await askText({ title: t("ops.rename"), value: c.title });
        if (title && title !== c.title) void run(() => actions.updateContract(c.id, { title }));
      },
    },
    { label: t("menu.duplicate"), run: () => void run(() => actions.createContract({ title: c.title, priority: c.priority, stat: c.stat }), t("menu.duplicated")) },
    { label: t("ops.copyName"), run: () => void copyText(c.title, t("ops.copied")) },
    "sep",
    {
      label: t("common.delete"),
      icon: "trash",
      hint: "Suppr",
      danger: true,
      run: () => void run(() => actions.deleteContract(c.id), t("menu.deleted", { title: c.title }), () => actions.createContract({ title: c.title, priority: c.priority, stat: c.stat })),
    },
  ];

  const deadline = (d: DeadlineItem): MenuEntry[] => {
    const patch = (b: Record<string, unknown>) => api<DeadlineItem>(`/api/deadlines/${d.id}`, { method: "PATCH", body: b });
    const postpone = (days: number, label: string): MenuEntry => ({
      label,
      run: () => void run(() => patch({ dueAt: shift(d.dueAt, days) }), t("menu.postponed"), () => patch({ dueAt: d.dueAt })),
    });
    return [
      { label: d.completed ? t("deadlines.markOpen") : t("deadlines.markDone"), icon: "contracts", run: () => void run(() => actions.toggleDeadline(d.id)) },
      d.url && { label: t("menu.openLink"), icon: "external", run: () => window.open(d.url!, "_blank", "noopener") },
      d.unitId && { label: t("menu.openUnit"), icon: "courses", run: () => (location.href = `/courses/${d.unitId}`) },
      "sep",
      {
        label: t("menu.postpone"),
        icon: "calendar",
        children: [postpone(1, t("menu.plus1d")), postpone(2, t("menu.plus2d")), postpone(7, t("menu.plus1w")), postpone(-1, t("menu.minus1d"))],
      },
      { label: t("menu.category"), children: CATEGORIES.map((k) => ({ label: t(`deadlines.cat.${k}`), checked: d.category === k, run: () => void run(() => patch({ category: k })) })) },
      {
        label: t("ops.rename"),
        icon: "note",
        run: async () => {
          const title = await askText({ title: t("ops.rename"), value: d.title });
          if (title && title !== d.title) void run(() => patch({ title }));
        },
      },
      {
        label: t("menu.toContract"),
        icon: "contracts",
        run: () => void run(() => actions.createContract({ title: d.title, priority: d.urgency === "critical" || d.urgency === "overdue" ? 1 : 2 }), t("menu.contractAdded")),
      },
      { label: t("ops.copyName"), run: () => void copyText(d.title, t("ops.copied")) },
      "sep",
      {
        label: t("common.delete"),
        icon: "trash",
        danger: true,
        run: () =>
          void run(() => actions.deleteDeadline(d.id), t("menu.deleted", { title: d.title }), () =>
            api("/api/deadlines", { body: { title: d.title, category: d.category, dueAt: d.dueAt, ...(d.url ? { url: d.url } : {}), ...(d.unitId ? { unitId: d.unitId } : {}) } })
          ),
      },
    ];
  };

  const habit = (h: HabitItem): MenuEntry[] => [
    { label: t("menu.logToday"), icon: "habits", run: () => void run(() => actions.logHabit(h.id, new Date().toLocaleDateString("sv-SE"))) },
    { label: t("menu.stat"), children: STATS.map((s: RpgStat) => ({ label: t(`stat.${s}`), checked: h.stat === s, run: () => void run(() => api(`/api/habits/${h.id}`, { method: "PATCH", body: { stat: s } })) })) },
    {
      label: t("ops.rename"),
      icon: "note",
      run: async () => {
        const name = await askText({ title: t("ops.rename"), value: h.name });
        if (name && name !== h.name) void run(() => api(`/api/habits/${h.id}`, { method: "PATCH", body: { name } }));
      },
    },
    "sep",
    { label: t("habits.archive"), icon: "trash", danger: true, run: () => void run(() => actions.archiveHabit(h.id), t("menu.archived", { title: h.name })) },
  ];

  const boss = (b: BossFight): MenuEntry[] => {
    const next = b.subtasks.find((s) => !s.done);
    return [
      next && { label: t("menu.hit", { step: next.title }), icon: "bosses", run: () => void run(() => actions.toggleSubtask(b.id, next.id)) },
      {
        label: t("bosses.addStep"),
        icon: "contracts",
        run: async () => {
          const title = await askText({ title: t("bosses.addStep"), value: "" });
          if (title) void run(() => actions.addSubtask(b.id, { title }));
        },
      },
      next && { label: t("menu.stepToContract"), run: () => void run(() => actions.createContract({ title: `${b.title} : ${next.title}`, priority: b.enraged ? 1 : 2, stat: b.stat }), t("menu.contractAdded")) },
      { label: t("ops.copyName"), run: () => void copyText(b.title, t("ops.copied")) },
      "sep",
      { label: t("bosses.delete"), icon: "trash", danger: true, run: () => void run(() => actions.deleteBoss(b.id), t("menu.deleted", { title: b.title })) },
    ];
  };

  return { contract, deadline, habit, boss, run };
}

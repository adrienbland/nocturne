import type { ForgeCommand, ForgeProjectDetail, ForgeRun } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { Icon } from "../Icon";
import { useAdmin } from "../server/admin";
import { StateDot } from "../server/kit";
import { Dialog, Field, FlipList } from "../ui";
import { fk, LogDialog, useForge } from "./common";

/** The scripts of package.json and the project's own commands, run on the server with their log. */

type Ask = { dir?: string; script?: string; install?: boolean; command?: string };
/** The ones used every day come first, whatever the order in the file. */
const USUAL = ["dev", "start", "test", "build", "lint", "typecheck"];
const rank = (s: string) => (USUAL.includes(s) ? USUAL.indexOf(s) : USUAL.length);
const FEW = 6;
const HOOKS = "grid gap-2 sm:grid-cols-2";
interface Tool {
  id: string;
  label: string;
  cmd: string;
  dir: string;
  ask: Ask;
}
const STATE: Record<ForgeRun["state"], [MessageKey, "on" | "off" | "bad" | "wait"]> = {
  running: ["forge.run.running", "wait"],
  done: ["forge.run.done", "on"],
  failed: ["forge.run.failed", "bad"],
  stopped: ["forge.run.stopped", "off"],
};
const took = (r: ForgeRun) => {
  const s = Math.round((Date.parse(r.endedAt ?? new Date().toISOString()) - Date.parse(r.startedAt)) / 1000);
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
};

export function Commands({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const admin = useAdmin();
  const name = d.project.name;
  const runs = useQuery({
    queryKey: fk.runs(name),
    queryFn: () => api<ForgeRun[]>(`/api/forge/projects/${name}/runs`),
    refetchInterval: (x) => (x.state.data?.some((r) => r.state === "running") ? 2000 : 20_000),
    retry: false,
  });
  const [log, setLog] = useState<string | null>(null);
  const [all, setAll] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const run = useForge((b: Ask) => api<ForgeRun>(`/api/forge/projects/${name}/runs`, { body: b }), (r) => setLog(r.id));
  const stop = useForge((id: string) => api(`/api/forge/runs/${id}/stop`, { method: "POST" }));
  const list = runs.data ?? [];
  const logged = list.find((r) => r.id === log);
  // The tools always at hand, chosen on this device.
  const key = `nocturne.forge.tools.${name}`;
  const [kept, setKept] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const keep = (id: string) => {
    const next = kept.includes(id) ? kept.filter((x) => x !== id) : [...kept, id];
    setKept(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  const [words, setWords] = useState("");
  const asked = words.trim().toLowerCase();
  const line = (x: Tool, where = false) => {
    const now = list.find((l) => l.state === "running" && (l.label === x.label || l.label.endsWith(` ${x.label}`)));
    return (
      <li key={x.id} className="smith-hook" data-on={now ? "" : undefined}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ivory-50">
            {x.label}
            {where && x.dir && <span className="ml-2 text-xs font-normal text-ivory-400">{x.dir}</span>}
          </span>
          <span className="block min-w-0 truncate font-mono text-xs text-ivory-400" title={x.cmd}>
            {x.cmd}
          </span>
        </span>
        <button className="smith-tool" aria-pressed={kept.includes(x.id)} aria-label={t(kept.includes(x.id) ? "smith.tools.drop" : "smith.tools.keep", { name: x.label })} title={t(kept.includes(x.id) ? "smith.tools.drop" : "smith.tools.keep", { name: x.label })} onClick={() => keep(x.id)}>
          <svg viewBox="0 0 16 16" className="size-4" fill={kept.includes(x.id) ? "#ffb870" : "none"} stroke={kept.includes(x.id) ? "#ffb870" : "currentColor"} strokeWidth="1.400" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 1.800l1.900 4 4.300.500-3.200 3 .9 4.300L8 11.400l-3.900 2.200.9-4.300-3.200-3 4.300-.5z" />
          </svg>
        </button>
        <button className="smith-tool" aria-label={t("forge.run.start", { name: x.label })} title={t("forge.run.start", { name: x.label })} disabled={!admin.open || run.isPending} onClick={() => run.mutate(x.ask)}>
          <Icon name="play" className="size-4" />
        </button>
      </li>
    );
  };
  const packages = d.insight?.packages ?? [];
  const own: Tool[] = d.commands.map((c) => ({ id: `/${c.label}`, label: c.label, cmd: c.argv.join(" "), dir: c.dir === "." ? "" : c.dir, ask: { command: c.label } }));
  const of = (p: (typeof packages)[number]): Tool[] => [...p.scripts].sort((a, b) => rank(a.name) - rank(b.name)).map((x) => ({ id: `${p.dir}/${x.name}`, label: x.name, cmd: x.cmd, dir: p.dir === "." ? "" : p.dir, ask: { dir: p.dir, script: x.name } }));
  const every = [...own, ...packages.flatMap(of)];
  const hand = kept.map((id) => every.find((x) => x.id === id)).filter((x) => x !== undefined);
  const matches = asked ? every.filter((x) => `${x.label} ${x.dir} ${x.cmd}`.toLowerCase().includes(asked)) : [];
  return (
    <section aria-labelledby="forge-commands" className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 id="forge-commands" className="title text-[19px] text-ivory-50">
          {t("forge.run.title")}
        </h2>
        <button className="link min-h-10" onClick={() => setEditing(true)}>
          {t("forge.run.edit")}
        </button>
      </div>
      {!packages.length && !d.commands.length && <p className="max-w-[52ch] text-sm text-ivory-400">{t("forge.run.none")}</p>}
      {every.length > 0 && (
        <div className="smith-pegs night">
          {every.length > 8 && <input className="field mb-3" type="search" aria-label={t("smith.tools.find")} placeholder={t("smith.tools.find")} value={words} onChange={(e) => setWords(e.target.value)} />}
          {asked ? (
            matches.length ? <ul className={HOOKS}>{matches.map((x) => line(x, true))}</ul> : <p className="py-3 text-sm text-ivory-300">{t("smith.tools.nothing")}</p>
          ) : (
            <>
              {hand.length > 0 && (
                <>
                  <h3 className="mb-2 text-[13px] text-ivory-300">{t("smith.tools.hand")}</h3>
                  <FlipList className={`${HOOKS} mb-4`}>{hand.map((x) => line(x, true))}</FlipList>
                </>
              )}
              {own.length > 0 && <ul className={HOOKS}>{own.map((x) => line(x))}</ul>}
              {packages.map((p) => {
                const scripts = of(p);
                const shown = all === p.dir ? scripts : scripts.slice(0, FEW);
                return (
                  <div key={p.dir} className="mt-3">
                    <h3 className="flex min-h-10 items-center justify-between gap-3 text-[13px] text-ivory-300">
                      <span className="min-w-0 truncate">{p.dir === "." ? p.name : p.dir}</span>
                      <button className="link shrink-0" disabled={!admin.open || run.isPending} onClick={() => run.mutate({ dir: p.dir, install: true })}>
                        {p.manager} install
                      </button>
                    </h3>
                    <ul className={HOOKS}>{shown.map((x) => line(x))}</ul>
                    {scripts.length > shown.length && (
                      <button className="link min-h-10" onClick={() => setAll(p.dir)}>
                        {t("forge.run.more", { n: scripts.length - shown.length })}
                      </button>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}
      {list.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-1 text-[13px] text-ivory-500">{t("forge.run.last")}</h3>
          <ul className="space-y-2">
            {list.slice(0, 6).map((r) => (
              <li key={r.id} className="smith-line arrive flex items-center gap-2 pl-4 pr-2" data-tone={{ running: "running", done: "ok", failed: "failed", stopped: "" }[r.state]}>
                <button className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-1.5 text-left" disabled={!admin.open} onClick={() => setLog(r.id)}>
                  <StateDot tone={STATE[r.state][1]} />
                  <span className="min-w-0 flex-1 truncate text-[15px] text-ivory-100">{r.label}</span>
                  <span className={`shrink-0 text-[13px] ${r.state === "failed" ? "text-crimson-400" : "text-ivory-400"}`}>
                    {t(STATE[r.state][0])}, <span className="num">{took(r)}</span>
                    {r.endedAt && <span className="text-ivory-500 max-sm:hidden">, {fmtAgo(r.endedAt)}</span>}
                  </span>
                </button>
                {r.state === "running" && (
                  <button className="pill-ghost" disabled={!admin.open} onClick={() => stop.mutate(r.id)}>
                    {t("forge.previewStop")}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Outdated detail={d} />
      {log && <LogDialog url={`/api/forge/runs/${log}/log`} busy={!logged || logged.state === "running"} title={logged?.label ?? t("forge.run.title")} onClose={() => setLog(null)} />}
      {editing && <EditCommands name={name} commands={d.commands} onClose={() => setEditing(false)} />}
    </section>
  );
}

function Outdated({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const admin = useAdmin();
  const check = useForge(() => api(`/api/forge/projects/${d.project.name}/outdated`, { method: "POST" }));
  const o = d.outdated;
  if (!d.insight?.packages.some((p) => p.dir === ".")) return null;
  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button className="pill-line" disabled={!admin.open || check.isPending} onClick={() => check.mutate()}>
          {t(check.isPending ? "forge.outdated.busy" : "forge.outdated.check")}
        </button>
        {o && <span className="text-[13px] text-ivory-400">{t(o.items.length ? "forge.outdated.some" : "forge.outdated.none", { n: o.items.length, ago: fmtAgo(o.at) })}</span>}
      </div>
      {Boolean(o?.items.length) && (
        <details className="mt-1">
          <summary className="link inline-flex min-h-10 cursor-pointer items-center">{t("forge.outdated.list")}</summary>
          <ul className="scrollbar-thin max-h-80 overflow-y-auto">
            {o!.items.map((i) => (
              <li key={i.name} className="row flex flex-wrap items-baseline gap-x-3 py-2 text-sm">
                <span className="min-w-0 flex-1 break-words text-ivory-100">{i.name}</span>
                <span className="num text-[13px] text-ivory-400">{t("forge.outdated.line", { current: i.current ?? "?", latest: i.latest })}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** "npm run dev -- --host": split on spaces, quotes kept together. */
export const splitCommand = (s: string) => [...s.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]!);
const joinCommand = (argv: string[]) => argv.map((a) => (/[\s"']/.test(a) || !a ? `"${a.replaceAll('"', "'")}"` : a)).join(" ");

function EditCommands({ name, commands, onClose }: { name: string; commands: ForgeCommand[]; onClose: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const [list, setList] = useState(() => [...commands.map((c) => ({ label: c.label, dir: c.dir, line: joinCommand(c.argv) })), ...(commands.length ? [] : [{ label: "", dir: ".", line: "" }])]);
  const save = useForge(
    () =>
      api(`/api/forge/projects/${name}/commands`, {
        method: "PUT",
        body: { commands: list.filter((c) => c.line.trim()).map((c) => ({ label: c.label.trim() || c.line.trim().slice(0, 60), dir: c.dir.trim() || ".", argv: splitCommand(c.line) })) },
      }),
    onClose,
  );
  const set = (i: number, patch: Partial<(typeof list)[number]>) => setList(list.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <Dialog
      title={t("forge.run.edit")}
      onClose={onClose}
      footer={
        <button form="forge-cmds" className="pill-red" disabled={!admin.open || save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="forge-cmds" className="space-y-6" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        <p className="text-sm leading-relaxed text-ivory-400">{t("forge.run.editLead")}</p>
        {list.map((c, i) => (
          <fieldset key={i} className="space-y-2">
            <div className="flex gap-2">
              <input className="field min-w-0 flex-1" aria-label={t("forge.run.label")} placeholder={t("forge.run.label")} maxLength={60} value={c.label} onChange={(e) => set(i, { label: e.target.value })} />
              <button type="button" className="pill-ghost size-10 shrink-0 px-0" aria-label={t("common.delete")} onClick={() => setList(list.filter((_, j) => j !== i))}>
                <Icon name="trash" className="size-4" />
              </button>
            </div>
            <input className="field font-mono text-[13px]" aria-label={t("forge.run.line")} placeholder="python3 -m pytest -q" value={c.line} onChange={(e) => set(i, { line: e.target.value })} />
            <Field label={t("forge.run.dir")}>
              <input className="field font-mono text-[13px]" value={c.dir} placeholder="." onChange={(e) => set(i, { dir: e.target.value })} />
            </Field>
          </fieldset>
        ))}
        {list.length < 20 && (
          <button type="button" className="pill-line" onClick={() => setList([...list, { label: "", dir: ".", line: "" }])}>
            {t("forge.run.add")}
          </button>
        )}
        {!admin.open && <p className="text-[13px] text-ivory-400">{t("forge.needAdmin")}</p>}
      </form>
    </Dialog>
  );
}

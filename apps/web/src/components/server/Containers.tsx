import { useQuery } from "@tanstack/react-query";
import type { Container, ContainerStats } from "@nocturne/shared";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { useMinWidth } from "../../lib/ui";
import { Logo } from "../Logo";
import { LoadError, Segmented, Skeleton, Stat } from "../ui";
import { bytes, useAdmin } from "./admin";
import { Bulk } from "./docker/Bulk";
import { GAME, Tick, tone, useContainers } from "./docker/common";
import { ContainerSheet } from "./docker/Sheet";
import { Jobs, StateDot, useAgo } from "./kit";

export function ContainersView() {
  const t = useT();
  const q = useContainers();
  const stats = useQuery({ queryKey: ["container-stats"], queryFn: () => api<ContainerStats>("/api/server/containers/stats"), refetchInterval: 6000, retry: false }).data;
  const search = new URLSearchParams(useSearch());
  const asked = search.get("c");
  const only = search.get("g");
  const [, go] = useLocation();
  const [find, setFind] = useState("");
  const [show, setShow] = useState<"all" | "on" | "off">("all");
  const [open, setOpen] = useState<string | null>(asked);
  useEffect(() => setOpen(asked), [asked]);
  const admin = useAdmin();
  /** null: not choosing. */
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const pick = (names: string[], on: boolean) => {
    const next = new Set(picked);
    for (const n of names) if (on) next.add(n); else next.delete(n);
    setPicked(next);
  };

  const showGroup = (g: string | null) => go(g ? `/server/containers?g=${encodeURIComponent(g)}` : "/server/containers", { replace: true });
  const groupName = (k: string) => (k === "games" ? t("server.c.games") : k === "alone" ? t("server.c.alone") : k);

  const groups = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    const list = (q.data ?? []).filter(
      (c) => (show === "all" || (c.state === "running" || c.state === "paused") === (show === "on")) && words.every((w) => `${c.name} ${c.image} ${c.project ?? ""}`.toLowerCase().includes(w)),
    );
    const m = new Map<string, Container[]>();
    for (const c of list) {
      const k = groupOf(c);
      if (only && plainKey(k) !== only) continue;
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    const bad = (l: Container[]) => (l.some((c) => tone(c) === "bad") ? 0 : 1);
    return [...m.entries()].sort(([a, x], [b, y]) => bad(x) - bad(y) || Number(a < " ") - Number(b < " ") || a.localeCompare(b));
  }, [q.data, find, show, only]);

  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const mine = q.data.filter((c) => c.owner !== "game");
  const on = mine.filter((c) => c.state === "running").length;
  const mem = stats ? Object.values(stats).reduce((a, s) => a + s.mem, 0) : null;
  const cpu = stats ? Object.values(stats).reduce((a, s) => a + s.cpu, 0) : null;
  const top = stats ? Math.max(...Object.values(stats).map((s) => s.mem), 1) : 1;
  const sel = q.data.find((c) => c.name === open);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end gap-x-7 gap-y-5 sm:gap-x-10">
        <Stat size="lg" value={on} unit={`/ ${mine.length}`} label={t("server.c.running")} />
        <Stat value={mem === null ? "–" : bytes(mem)} label={t("server.c.mem")} />
        <Stat value={cpu === null ? "–" : (cpu * 1).toLocaleString(undefined, { maximumFractionDigits: 1 })} label={t("server.c.cpu")} />
      </div>
      {stats && <Wall all={q.data} stats={stats} only={only} onPick={showGroup} name={groupName} />}
      <Jobs onDone={() => void q.refetch()} />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <input className="field flex-1 basis-60 md:max-w-xs" type="search" placeholder={t("server.c.find")} aria-label={t("server.c.find")} value={find} onChange={(e) => setFind(e.target.value)} />
        <Segmented
          label={t("server.c.show")}
          value={show}
          options={[
            ["all", t("server.c.all")],
            ["on", t("server.c.on")],
            ["off", t("server.c.off")],
          ]}
          onChange={setShow}
        />
        {only && (
          <button className="pill-ivory" onClick={() => showGroup(null)} title={t("tower.everything")}>
            {t("tower.group", { name: groupName(only) })}
            <span aria-hidden="true">×</span>
          </button>
        )}
        <button className={picked ? "pill-ivory" : "pill-line"} aria-pressed={!!picked} onClick={() => setPicked(picked ? null : new Set())}>
          {t(picked ? "dk.bulk.end" : "dk.bulk.start")}
        </button>
      </div>
      <div className="gap-x-10 lg:columns-2">
        {groups.map(([name, list]) => (
          <section key={name} className="mb-7 break-inside-avoid">
            <h3 className="mb-1 flex min-h-6 items-center gap-1 text-sm font-medium text-ivory-400">
              {picked && list.length > 1 && <Tick checked={list.every((c) => picked.has(c.name))} onChange={(on) => pick(list.map((c) => c.name), on)} label={t("dk.bulk.group")} />}
              {groupName(plainKey(name))}
            </h3>
            <ul>
              {list.map((c) => (
                <Row key={c.name} c={c} s={stats?.[c.name]} top={top} picked={picked ? picked.has(c.name) : null} onPick={(on) => pick([c.name], on)} onOpen={() => setOpen(c.name)} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {!groups.length && <p className="py-8 text-ivory-400">{t("server.c.none")}</p>}
      <Bulk names={picked && [...picked]} all={q.data} admin={admin.open} />
      {sel && <ContainerSheet key={sel.name} c={sel} s={stats?.[sel.name]} onClose={() => setOpen(null)} />}
    </>
  );
}

const groupOf = (c: Container) => (c.owner === "game" || GAME.test(c.name) ? "\u0001games" : (c.project ?? "\u0002alone"));
const plainKey = (k: string) => (k < " " ? k.slice(1) : k);

/** The memory as a wall: one stone a group, as wide as what it takes. The small ones share the last stone. */
function Wall({ all, stats, only, onPick, name }: { all: Container[]; stats: ContainerStats; only: string | null; onPick: (g: string | null) => void; name: (k: string) => string }) {
  const t = useT();
  const wide = useMinWidth(768);
  const by = new Map<string, { mem: number; bad: boolean; n: number }>();
  for (const c of all) {
    const k = plainKey(groupOf(c));
    const g = by.get(k) ?? { mem: 0, bad: false, n: 0 };
    by.set(k, { mem: g.mem + (stats[c.name]?.mem ?? 0), bad: g.bad || tone(c) === "bad", n: g.n + 1 });
  }
  const total = [...by.values()].reduce((a, g) => a + g.mem, 0);
  const stones = [...by].filter(([, g]) => g.mem > 0 || g.bad).sort((a, b) => b[1].mem - a[1].mem);
  if (!total || stones.length < 2) return null;
  const shown = stones.slice(0, wide ? 16 : 11);
  const rest = stones.slice(shown.length);
  // Courses of the same weight, so that the area of a stone is what it takes.
  const courses: (typeof stones)[] = [[]];
  const each = total / (wide ? 2.6 : 4.6);
  let sum = 0;
  for (const s of shown) {
    if (sum >= each) (courses.push([]), (sum = 0));
    courses.at(-1)!.push(s);
    sum += s[1].mem;
  }
  return (
    <section className="stone-wall mb-9" aria-label={t("tower.wall")} title={t("tower.wallHint")}>
      {courses.map((course, i) => (
        <div key={i}>
          {course.map(([k, g]) => (
            <button
              key={k}
              type="button"
              className="stone-block"
              data-bad={g.bad || undefined}
              aria-pressed={only === k}
              style={{ flexGrow: Math.max(1, g.mem / 1e6) }}
              onClick={() => onPick(only === k ? null : k)}
              aria-label={`${name(k)}: ${bytes(g.mem)}, ${t("tower.count", { n: g.n })}`}
              title={`${name(k)}: ${bytes(g.mem)}`}
            >
              <span className="block truncate text-[13px] font-semibold">{name(k)}</span>
              <span className="num block truncate text-[12px] opacity-75">{bytes(g.mem)}</span>
            </button>
          ))}
          {i === courses.length - 1 && rest.length > 0 && (
            <span className="stone-block stone-rest" style={{ flexGrow: Math.max(1, rest.reduce((a, [, g]) => a + g.mem, 0) / 1e6) }}>
              <span className="block truncate text-[13px]">{t("tower.others", { n: rest.length })}</span>
              <span className="num block truncate text-[12px]">{bytes(rest.reduce((a, [, g]) => a + g.mem, 0))}</span>
            </span>
          )}
        </div>
      ))}
    </section>
  );
}

function Row({ c, s, top, picked, onPick, onOpen }: { c: Container; s?: ContainerStats[string]; top: number; picked: boolean | null; onPick: (on: boolean) => void; onOpen: () => void }) {
  const t = useT();
  const ago = useAgo();
  return (
    <li className="row flex items-center gap-1">
      {picked !== null && <Tick checked={picked} onChange={onPick} label={c.name} />}
      <button className="group flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 text-left" onClick={picked === null ? onOpen : () => onPick(!picked)}>
        <StateDot tone={tone(c)} />
        <Logo kind="app" name={c.name} hint={`${c.image} ${c.project ?? ""}`} size={28} />
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[15px] ${c.state === "running" ? "text-ivory-100" : "text-ivory-400"} group-hover:text-ivory-50`}>{GAME.test(c.name) ? t("server.c.game", { id: c.name.slice(0, 8) }) : c.name}</span>
          <span className="block truncate text-[13px] text-ivory-500">
            {c.state === "running" ? t("server.c.since", { t: ago(c.startedAt) }) : c.state === "paused" ? t("server.c.paused") : c.finishedAt && c.state === "exited" ? t("server.c.stopped", { t: ago(c.finishedAt) }) : c.state}
            {c.health === "unhealthy" && <span className="text-crimson-400">, {t("server.c.sick")}</span>}
          </span>
        </span>
        {s && (
          <span className="w-24 shrink-0 text-right">
            <span className="num block text-[13px] text-ivory-300">{bytes(s.mem)}</span>
            <span className="mt-1.5 ml-auto block h-[3px] rounded-full bg-ivory-300/80" style={{ width: `${Math.max(2, (s.mem / top) * 100)}%` }} aria-hidden="true" />
          </span>
        )}
      </button>
    </li>
  );
}

import { useQuery } from "@tanstack/react-query";
import type { Container, ContainerStats } from "@nocturne/shared";
import { useEffect, useMemo, useState } from "react";
import { useSearch } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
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
  const asked = new URLSearchParams(useSearch()).get("c");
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

  const groups = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    const list = (q.data ?? []).filter(
      (c) => (show === "all" || (c.state === "running" || c.state === "paused") === (show === "on")) && words.every((w) => `${c.name} ${c.image} ${c.project ?? ""}`.toLowerCase().includes(w)),
    );
    const m = new Map<string, Container[]>();
    for (const c of list) {
      const k = c.owner === "game" ? "\u0001games" : c.project ?? "\u0002alone";
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    const bad = (l: Container[]) => (l.some((c) => tone(c) === "bad") ? 0 : 1);
    return [...m.entries()].sort(([a, x], [b, y]) => bad(x) - bad(y) || Number(a < " ") - Number(b < " ") || a.localeCompare(b));
  }, [q.data, find, show]);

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
      <div className="mb-8 flex flex-wrap items-end gap-x-10 gap-y-5">
        <Stat size="lg" value={on} unit={`/ ${mine.length}`} label={t("server.c.running")} />
        <Stat value={mem === null ? "–" : bytes(mem)} label={t("server.c.mem")} />
        <Stat value={cpu === null ? "–" : (cpu * 1).toLocaleString(undefined, { maximumFractionDigits: 1 })} label={t("server.c.cpu")} />
      </div>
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
        <button className={picked ? "pill-ivory" : "pill-line"} aria-pressed={!!picked} onClick={() => setPicked(picked ? null : new Set())}>
          {t(picked ? "dk.bulk.end" : "dk.bulk.start")}
        </button>
      </div>
      <div className="gap-x-10 lg:columns-2">
        {groups.map(([name, list]) => (
          <section key={name} className="mb-7 break-inside-avoid">
            <h3 className="mb-1 flex min-h-6 items-center gap-1 text-sm font-medium text-ivory-400">
              {picked && list.length > 1 && <Tick checked={list.every((c) => picked.has(c.name))} onChange={(on) => pick(list.map((c) => c.name), on)} label={t("dk.bulk.group")} />}
              {name === "\u0001games" ? t("server.c.games") : name === "\u0002alone" ? t("server.c.alone") : name}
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

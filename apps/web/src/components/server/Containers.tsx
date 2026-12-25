import { useQuery } from "@tanstack/react-query";
import type { Container, ContainerStats } from "@nocturne/shared";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { copyText, type MenuEntry } from "../../lib/menu";
import { LoadError, Segmented, Skeleton, Stat } from "../ui";
import { bytes, useAdmin } from "./admin";
import { actionsOf, useActs, type Action } from "./docker/acts";
import { Bulk } from "./docker/Bulk";
import { GAME, tone, useContainers, useLinks } from "./docker/common";
import { ContainerSheet, type Tab } from "./docker/Sheet";
import { type Bay, Hall } from "./engine/Hall";
import { Heeds } from "./engine/Heeds";
import { Ledger } from "./engine/Ledger";
import { useGameNames, useSick } from "./engine/watch";
import { Jobs } from "./kit";
import { lng } from "./engine/lng";
import { eased } from "./engine/present";

const LOOK = "nocturne.server.hall";
const ICON: Partial<Record<Action, "play" | "refresh" | "stop" | "bolt">> = { start: "play", unpause: "play", restart: "refresh", stop: "stop", crash: "bolt" };

/** The containers: a hall of lanterns, or a book that sorts itself. Each opens its sheet, or answers from its menu. */
export function ContainersView() {
  const t = useT();
  const q = useContainers();
  const stats = useQuery({ queryKey: ["container-stats"], queryFn: () => api<ContainerStats>("/api/server/containers/stats"), refetchInterval: eased(15_000), retry: false }).data;
  const links = useLinks();
  const game = useGameNames();
  const sick = useSick();
  const search = new URLSearchParams(useSearch());
  const asked = search.get("c");
  const only = search.get("g");
  const [, go] = useLocation();
  const [find, setFind] = useState("");
  const [show, setShow] = useState<"all" | "on" | "off">("all");
  const [look, setLook] = useState<"hall" | "book">(() => (localStorage.getItem(LOOK) === "book" ? "book" : "hall"));
  const [open, setOpen] = useState<{ name: string; tab?: Tab } | null>(null);
  const tab = search.get("v") as Tab | null;
  useEffect(() => setOpen(asked ? { name: asked, tab: tab ?? undefined } : null), [asked, tab]);
  const admin = useAdmin();
  const acts = useActs();
  /** null: not choosing. */
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const pick = (names: string[], on: boolean) => {
    const next = new Set(picked);
    for (const n of names) if (on) next.add(n); else next.delete(n);
    setPicked(next);
  };
  const names = useCallback((c: Container) => (GAME.test(c.name) ? (game(c.name)?.name ?? t("server.c.game", { id: c.name.slice(0, 8) })) : c.name), [game, t]);
  const showGroup = (g: string | null) => go(g ? `/server/containers?g=${encodeURIComponent(g)}` : "/server/containers", { replace: true });
  const groupName = (k: string) => (k === "games" ? t("server.c.games") : k === "alone" ? t("server.c.alone") : k);

  const bays = useMemo((): Bay[] => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    const list = (q.data ?? []).filter(
      (c) => (show === "all" || (c.state === "running" || c.state === "paused") === (show === "on")) && words.every((w) => `${c.name} ${names(c)} ${c.image} ${c.project ?? ""}`.toLowerCase().includes(w)),
    );
    const m = new Map<string, Container[]>();
    for (const c of list) {
      const k = groupOf(c);
      if (only && plainKey(k) !== only) continue;
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    const ill = (c: Container) => (tone(c) === "bad" ? 0 : 1);
    const bad = (l: Container[]) => Math.min(...l.map(ill));
    return [...m.entries()]
      .sort(([a, x], [b, y]) => bad(x) - bad(y) || Number(a < " ") - Number(b < " ") || y.length - x.length || a.localeCompare(b))
      .map(([k, l]) => ({ key: plainKey(k), name: groupName(plainKey(k)), list: l.sort((a, b) => ill(a) - ill(b)) }));
  }, [q.data, find, show, only, names]); // eslint-disable-line react-hooks/exhaustive-deps

  const menu = (c: Container): MenuEntry[] => [
    { label: t("eng.menu.open"), icon: "box", run: () => setOpen({ name: c.name }) },
    { label: t("eng.heed.logs"), icon: "file", run: () => setOpen({ name: c.name, tab: "logs" }) },
    c.state === "running" && { label: t("eng.menu.term"), icon: "terminal", run: () => setOpen({ name: c.name, tab: "term" }) },
    "sep",
    ...actionsOf(c).map((a) => ({ label: t(`server.do.${a as Exclude<Action, "remove">}`), icon: ICON[a], danger: a === "stop" || a === "crash", disabled: !admin.open || acts.busy, run: () => acts.press(c, a) })),
    "sep",
    { label: t("eng.menu.copy"), icon: "link", run: () => void copyText(c.name, t("eng.menu.copied")) },
  ];

  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const mine = q.data.filter((c) => c.owner !== "game");
  const on = mine.filter((c) => c.state === "running").length;
  const mem = stats ? Object.values(stats).reduce((a, s) => a + s.mem, 0) : null;
  const cpu = stats ? Object.values(stats).reduce((a, s) => a + s.cpu, 0) : null;
  const ill = sick(q.data);
  const sel = q.data.find((c) => c.name === open?.name);
  const shared = { stats, names, picked, onPick: pick, onOpen: (c: Container) => setOpen({ name: c.name }), menu };
  return (
    <>
      <div className="mb-9 grid gap-x-14 gap-y-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:items-start">
        <div className="flex flex-wrap items-end gap-x-7 gap-y-5 sm:gap-x-10">
          <Stat size="lg" value={on} unit={`/ ${mine.length}`} label={t("server.c.running")} />
          <Stat value={mem === null ? "–" : bytes(mem)} label={t("server.c.mem")} />
          <Stat value={cpu === null ? "–" : (cpu * 1).toLocaleString(lng(), { maximumFractionDigits: 1 })} label={t("server.c.cpu")} />
          <p className="w-full max-w-[58ch] text-[13.5px] leading-relaxed text-ivory-400">{t(matchMedia("(hover: hover)").matches ? "eng.hall.how" : "eng.hall.touch")}</p>
        </div>
        {ill.length > 0 && (
          <section className="paper px-5 pb-2 pt-4 sm:px-6" aria-label={t("eng.heeds")}>
            <Heeds list={ill} />
          </section>
        )}
      </div>
      <Jobs onDone={() => void q.refetch()} />
      <div className="mb-8 flex flex-wrap items-center gap-3">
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
        <Segmented
          label={t("eng.hall.look")}
          value={look}
          options={[
            ["hall", t("eng.hall.hall")],
            ["book", t("eng.hall.book")],
          ]}
          onChange={(v) => (setLook(v), localStorage.setItem(LOOK, v))}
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
      {!bays.length ? (
        <p className="py-8 text-ivory-400">{t("server.c.none")}</p>
      ) : look === "hall" ? (
        <Hall bays={bays} links={links} only={only} onGroup={showGroup} {...shared} />
      ) : (
        <Ledger list={bays.flatMap((b) => b.list)} {...shared} />
      )}
      <Bulk names={picked && [...picked]} all={q.data} admin={admin.open} />
      {acts.dialog}
      {sel && <ContainerSheet key={`${sel.name}${open?.tab ?? ""}`} c={sel} s={stats?.[sel.name]} first={open?.tab} onOpen={(name) => setOpen({ name })} onClose={() => (setOpen(null), asked && go("/server/containers", { replace: true }))} />}
    </>
  );
}

const groupOf = (c: Container) => (c.owner === "game" || GAME.test(c.name) ? "\u0001games" : (c.project ?? "\u0002alone"));
const plainKey = (k: string) => (k < " " ? k.slice(1) : k);

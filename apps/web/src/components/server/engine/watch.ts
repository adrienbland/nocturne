import type { BackupsState, Container, GamesState, HostHistory, ImageUpdates, Power, Traffic } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { GAME, tone, useContainers } from "../docker/common";
import { useMarks } from "./marks";

/** Everything the server has to say to somebody who only has a second: one list, the worst first. */

export interface Heed {
  id: string;
  level: "bad" | "soon" | "note";
  text: string;
  hint?: string;
  to: string;
  /** What the link does. */
  go: string;
  /** A container that can be put back on its feet from here. */
  mend?: { name: string; action: "start" | "restart" };
}

/** What was put aside until tomorrow. */
export function useHush() {
  const { marks, set } = useMarks();
  const list = marks?.hush ?? {};
  return {
    is: (id: string) => (list[id] ?? 0) > Date.now(),
    set: (id: string, on: boolean) => {
      const next = { ...list };
      if (on) next[id] = Date.now() + 86_400_000;
      else delete next[id];
      set({ hush: next });
    },
  };
}

const SLOW = { retry: false as const, staleTime: 300_000, refetchInterval: 600_000 };
interface Portal {
  id: string;
  name: string;
  online: boolean | null;
}

/** A container that is not well: what to say of it, and what would mend it. */
export function useSick() {
  const t = useT();
  return (all: Container[]): Heed[] =>
    all
      .filter((c) => tone(c) === "bad" && !GAME.test(c.name))
      .map((c) => ({
        id: `c:${c.name}`,
        level: "bad",
        text: t(c.state === "restarting" ? "eng.heed.looping" : c.state === "running" ? "eng.heed.sick" : c.exitCode ? "eng.heed.fell" : "eng.heed.fellNo", { name: c.name, code: c.exitCode ?? 0 }),
        to: `/server/containers?c=${encodeURIComponent(c.name)}&v=logs`,
        go: t("eng.heed.logs"),
        ...(c.self ? {} : { mend: { name: c.name, action: c.state === "exited" ? ("start" as const) : ("restart" as const) } }),
      }));
}

export function useHeeds(): { list: Heed[]; ready: boolean } {
  const t = useT();
  const sick = useSick();
  const boxes = useContainers();
  const historyQ = useQuery({ queryKey: ["host-history", "3h"], queryFn: () => api<HostHistory>("/api/server/history?range=3h"), staleTime: 600_000, retry: false });
  const history = historyQ.data;
  const backupsQ = useQuery({ queryKey: ["backups"], queryFn: () => api<BackupsState>("/api/server/backups"), ...SLOW });
  const backups = backupsQ.data;
  const appsQ = useQuery({ queryKey: ["portals"], queryFn: () => api<Portal[]>("/api/portals"), ...SLOW, staleTime: 60_000, refetchInterval: 120_000 });
  const apps = appsQ.data;
  const updatesQ = useQuery({ queryKey: ["docker-updates"], queryFn: () => api<ImageUpdates>("/api/server/docker/updates"), ...SLOW });
  const updates = updatesQ.data;
  const netQ = useQuery({ queryKey: ["net-traffic"], queryFn: () => api<{ traffic: Traffic | null }>("/api/server/network/traffic"), ...SLOW, staleTime: 60_000 });
  const net = netQ.data?.traffic;
  const ecoQ = useQuery({ queryKey: ["eco"], queryFn: () => api<{ power: Power | null; state: { why: string | null; paused: string[] } }>("/api/server/eco"), ...SLOW, staleTime: 60_000, refetchInterval: 120_000 });
  const eco = ecoQ.data;

  const list: Heed[] = sick(boxes.data ?? []);
  for (const d of history?.disks ?? []) {
    const use = d.days.at(-1)?.use ?? 0;
    if (use < 0.93 && (d.fullIn === null || d.fullIn > 45)) continue;
    const near = use >= 0.96 || (d.fullIn !== null && d.fullIn <= 7);
    list.push({ id: `d:${d.label}`, level: near ? "bad" : "soon", text: t(d.fullIn === null ? "eng.heed.disk" : d.fullIn === 0 ? "eng.heed.diskToday" : "eng.heed.diskIn", { name: d.label, p: Math.round(use * 100), n: d.fullIn ?? 0 }), to: "/server/containers?t=images", go: t("eng.heed.room") });
  }
  if (backups?.ready && backups.settings.on) {
    const old = backups.last ? (Date.now() - Date.parse(backups.last.at)) / 3_600_000 : Infinity;
    if (backups.last && !backups.last.ok) list.push({ id: "b:bad", level: "bad", text: t("eng.heed.backupBad"), to: "/server/services?t=backups", go: t("eng.heed.see") });
    else if (old > 36) list.push({ id: "b:old", level: "soon", text: backups.last ? t("eng.heed.backupOld", { n: Math.floor(old / 24) }) : t("eng.heed.backupNever"), to: "/server/services?t=backups", go: t("eng.heed.see") });
  }
  const down = (apps ?? []).filter((p) => p.online === false);
  if (down.length) list.push({ id: `a:${down.map((p) => p.id).join()}`, level: "bad", text: t(down.length > 1 ? "eng.heed.appsDown" : "eng.heed.appDown", { names: down.slice(0, 3).map((p) => p.name).join(", ") }), to: "/server/services", go: t("eng.heed.see") });
  const serious = (net?.alerts ?? []).filter((a) => a.severity === 1);
  if (serious.length) list.push({ id: `n:${serious[0]!.title}`, level: "soon", text: t("eng.heed.net"), hint: serious[0]!.title, to: "/server/network", go: t("eng.heed.see") });
  if (eco?.power?.onMains === false) list.push({ id: "p:mains", level: "bad", text: t("eng.heed.mains", { n: eco.power.battery?.level ?? "?" }), to: "/server?t=energy", go: t("eng.heed.see") });
  if (eco?.state.why) list.push({ id: "p:calm", level: "note", text: t("eng.heed.calm", { n: eco.state.paused.length }), to: "/server?t=energy", go: t("eng.heed.see") });
  const fresh = (updates?.items ?? []).filter((i) => i.state === "new").length;
  if (fresh) list.push({ id: `u:${fresh}`, level: "note", text: t(fresh > 1 ? "eng.heed.updates" : "eng.heed.update", { n: fresh }), to: "/server/containers?t=updates", go: t("eng.heed.see") });
  // What could not be read is said: silence would pass for good news.
  const blind = ([[boxes, "blind.boxes"], [historyQ, "blind.disks"], [backupsQ, "blind.backups"], [appsQ, "blind.apps"], [netQ, "blind.net"], [ecoQ, "blind.power"]] as const).filter(([q]) => q.isError).map(([, k]) => t(`eng.${k}`));
  if (blind.length) list.push({ id: `x:${blind.length}`, level: "soon", text: t("eng.blind", { what: blind.join(", ") }), to: "/server/access", go: t("eng.blind.go") });
  const rank = { bad: 0, soon: 1, note: 2 };
  return { list: list.sort((a, b) => rank[a.level] - rank[b.level]), ready: !!boxes.data || boxes.isError };
}

/** The panel names the containers of the games by number: here is their real name, asked once in a while. */
export function useGameNames() {
  const list = useQuery({ queryKey: ["games"], queryFn: () => api<GamesState>("/api/server/games"), staleTime: 300_000, retry: false }).data?.servers;
  return (container: string) => (GAME.test(container) ? list?.find((s) => container.startsWith(s.id)) : undefined);
}

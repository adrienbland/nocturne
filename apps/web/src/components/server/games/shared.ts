import type { GameKind, GameServer, GamesState } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";

/** What the pages of the game servers share. */

export const GAME: Record<GameKind, string> = { minecraft: "Minecraft", palworld: "Palworld", ark: "ARK", valheim: "Valheim", terraria: "Terraria", rust: "Rust", satisfactory: "Satisfactory", other: "" };
export const STATE: Record<string, MessageKey> = { running: "games.state.running", offline: "games.state.offline", starting: "games.state.starting", stopping: "games.state.stopping" };
export const tone = (s: Pick<GameServer, "state" | "busy">) => (s.busy ? "wait" : s.state === "running" ? "on" : s.state === "starting" || s.state === "stopping" ? "wait" : "off") as "on" | "off" | "wait";
export const moving = (s: GameServer) => s.state === "starting" || s.state === "stopping" || !!s.busy;
export const url = (id: string, rest = "") => `/api/server/games/${id}${rest}`;

export const useGames = () =>
  useQuery({
    queryKey: ["games"],
    queryFn: () => api<GamesState>("/api/server/games"),
    // Quicker while something is on its way.
    refetchInterval: (q) => (q.state.data?.servers.some(moving) ? 2500 : 10_000),
    retry: false,
  });

export interface Live {
  at: number;
  cpu: number;
  memory: number;
}
/** Numbered: a line keeps its place on the page when the oldest ones leave. */
export interface Said {
  n: number;
  text: string;
}
const LINES = 1000;

/** The panel's console, open while `on`: lines, state and use second by second. Drawn at most once a frame. */
export function useConsole(id: string, on: boolean) {
  const [v, setV] = useState<{ lines: Said[]; live: Live[]; ready: boolean; closed: boolean }>({ lines: [], live: [], ready: false, closed: false });
  const box = useRef(v);
  const count = useRef(0);
  useEffect(() => {
    if (!on) return;
    let ws: WebSocket | null = null;
    let frame = 0;
    let again: ReturnType<typeof setTimeout>;
    let gone = false;
    const put = (x: Partial<typeof v>) => {
      box.current = { ...box.current, ...x };
      frame ||= requestAnimationFrame(() => ((frame = 0), setV(box.current)));
    };
    const open = () => {
      put({ lines: [], ready: false, closed: false });
      ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/ptero/${id}/console`);
      ws.onmessage = (e) => {
        const m = JSON.parse(String(e.data)) as { line?: string; ready?: boolean; stats?: { cpu_absolute: number; memory_bytes: number } };
        if (m.line !== undefined) put({ lines: [...box.current.lines.slice(1 - LINES), ...m.line.split("\n").map((text) => ({ n: count.current++, text }))] });
        if (m.ready) put({ ready: true });
        if (m.stats) put({ live: [...box.current.live.slice(-179), { at: Date.now(), cpu: m.stats.cpu_absolute, memory: m.stats.memory_bytes }] });
      };
      ws.onclose = () => {
        if (gone) return;
        put({ closed: true });
        again = setTimeout(open, 5000);
      };
    };
    // Nothing runs behind a hidden page.
    const look = () => {
      if (document.hidden) (gone = true, clearTimeout(again), ws?.close());
      else if (gone) (gone = false, open());
    };
    open();
    document.addEventListener("visibilitychange", look);
    return () => {
      gone = true;
      clearTimeout(again);
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", look);
      ws?.close();
      box.current = { lines: [], live: [], ready: false, closed: false };
    };
  }, [id, on]);
  return v;
}

const COLOUR: Record<string, string> = { 30: "text-ivory-500", 31: "text-crimson-400", 32: "text-sage-400", 33: "text-ember-400", 34: "text-ivory-200", 35: "text-ivory-200", 36: "text-ivory-200", 90: "text-ivory-500", 91: "text-crimson-400", 92: "text-sage-400", 93: "text-ember-400" };
/** A line of the console: its colour codes turned into ours, everything else of a terminal left out. */
export function paint(line: string): { text: string; cls: string }[] {
  const out: { text: string; cls: string }[] = [];
  let cls = "";
  // eslint-disable-next-line no-control-regex
  for (const part of line.replace(/\x1b\[[0-9;?]*[A-Zac-ln-z]|\r/g, "").split(/(\x1b\[[0-9;]*m)/)) {
    // eslint-disable-next-line no-control-regex
    const code = /^\x1b\[([0-9;]*)m$/.exec(part);
    if (code) cls = code[1]!.split(";").reduce((c, n) => (n === "" || n === "0" || n === "39" ? "" : (COLOUR[n] ?? c)), cls);
    else if (part) out.push({ text: part, cls });
  }
  return out;
}
/** Whether a line says something went wrong. */
export const grave = (line: string) => (/\b(ERROR|FATAL|SEVERE|Exception)\b/.test(line) ? "error" : /\bWARN(ING)?\b/.test(line) ? "warn" : null);

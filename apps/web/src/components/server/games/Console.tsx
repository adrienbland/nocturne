import type { GameKind } from "@nocturne/shared";
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { say } from "../kit";
import { grave, paint, type useConsole } from "./shared";

/** Ready-made commands; one that ends with a space waits for its last word. */
const QUICK: Partial<Record<GameKind, [MessageKey, string][]>> = {
  minecraft: [
    ["gm.q.who", "list"],
    ["gm.q.save", "save-all"],
    ["gm.q.say", "say "],
    ["gm.q.day", "time set day"],
    ["gm.q.sun", "weather clear"],
    ["gm.q.keep", "gamerule keepInventory true"],
  ],
  palworld: [
    ["gm.q.who", "ShowPlayers"],
    ["gm.q.save", "Save"],
    ["gm.q.say", "Broadcast "],
  ],
  ark: [
    ["gm.q.who", "ListPlayers"],
    ["gm.q.save", "SaveWorld"],
    ["gm.q.say", "Broadcast "],
  ],
  valheim: [["gm.q.save", "save"]],
  terraria: [
    ["gm.q.who", "playing"],
    ["gm.q.save", "save"],
    ["gm.q.say", "say "],
  ],
};

const Line = memo(function Line({ line }: { line: string }) {
  const g = grave(line);
  return (
    <div className={`px-4 ${g === "error" ? "bg-crimson-500/[.09]" : ""}`}>
      {paint(line).map((p, i) => (
        <span key={i} className={p.cls || (g === "error" ? "text-crimson-400" : g === "warn" ? "text-ember-400" : "")}>
          {p.text}
        </span>
      ))}
      {!line && "\u00a0"}
    </div>
  );
});

const HISTORY = "nocturne.games.commands";
const past = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(HISTORY) ?? "[]") as string[];
  } catch {
    return [];
  }
};

export function Console({ id, kind, on, c }: { id: string; kind: GameKind; on: boolean; c: ReturnType<typeof useConsole> }) {
  const t = useT();
  const [cmd, setCmd] = useState("");
  const [find, setFind] = useState("");
  const [bad, setBad] = useState(false);
  const [stuck, setStuck] = useState(true);
  const back = useRef(-1);
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => {
    const f = find.trim().toLowerCase();
    return c.lines.filter((l) => (!f || l.text.toLowerCase().includes(f)) && (!bad || grave(l.text)));
  }, [c.lines, find, bad]);
  // Follows the end, unless someone went up to read.
  useLayoutEffect(() => {
    if (stuck) box.current?.scrollTo(0, box.current.scrollHeight);
  }, [shown, stuck]);
  const send = async (command: string) => {
    if (!command.trim()) return;
    try {
      await api(`/api/ptero/${id}/command`, { body: { command } });
      localStorage.setItem(HISTORY, JSON.stringify([command, ...past().filter((x) => x !== command)].slice(0, 40)));
      back.current = -1;
      setCmd("");
      setStuck(true);
    } catch (e) {
      say(e);
    }
  };
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input className="field h-10 min-w-0 flex-1 sm:max-w-xs" type="search" placeholder={t("gm.c.find")} aria-label={t("gm.c.find")} value={find} onChange={(e) => setFind(e.target.value)} />
        <button className={bad ? "pill-ivory" : "pill-line"} aria-pressed={bad} onClick={() => setBad(!bad)}>
          {t("gm.c.bad")}
        </button>
      </div>
      <div className="relative">
        <div
          ref={box}
          tabIndex={0}
          role="log"
          aria-label={t("games.console")}
          className="panel-quiet scrollbar-thin h-[min(58dvh,36rem)] overflow-auto overscroll-contain whitespace-pre-wrap break-words py-3 font-mono text-[12.5px] leading-[1.65] text-ivory-300"
          onScroll={(e) => {
            const el = e.currentTarget;
            setStuck(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
          }}
        >
          {shown.length ? shown.map((l) => <Line key={l.n} line={l.text} />) : <p className="px-4 font-sans text-sm text-ivory-400">{t(!on ? "gm.c.off" : c.ready ? "gm.c.none" : "games.connecting")}</p>}
        </div>
        {!stuck && (
          <button className="pill-ivory absolute bottom-3 right-4 shadow-lift" onClick={() => setStuck(true)}>
            {t("gm.c.end")}
          </button>
        )}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e) => (e.preventDefault(), void send(cmd))}>
        <input
          ref={field}
          className="field min-w-0 flex-1 font-mono"
          placeholder={t("games.command")}
          aria-label={t("games.command")}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          disabled={!on}
          value={cmd}
          onChange={(e) => setCmd(e.target.value)}
          onKeyDown={(e) => {
            const d = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
            if (!d) return;
            e.preventDefault();
            const h = past();
            back.current = Math.min(h.length - 1, Math.max(-1, back.current + d));
            setCmd(h[back.current] ?? "");
          }}
        />
        <button className="pill-red" disabled={!on || !cmd.trim()}>
          {t("games.send")}
        </button>
      </form>
      {QUICK[kind] && (
        <div className="mt-3 flex flex-wrap gap-2">
          {QUICK[kind]!.map(([label, command]) => (
            <button
              key={command}
              className="pill-line"
              disabled={!on}
              title={command}
              onClick={() => (command.endsWith(" ") ? (setCmd(command), field.current?.focus()) : void send(command))}
            >
              {t(label)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

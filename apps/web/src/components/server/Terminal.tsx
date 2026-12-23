import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal as XTerm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { AdminGate } from "./admin";

/** A real terminal on the server (through the agent), in tabs, with macros and the AI co-pilot. */

const MACROS: [string, string][] = [
  ["docker ps", "docker ps --format 'table {{.Names}}\\t{{.Status}}'"],
  ["nvidia-smi", "nvidia-smi"],
  ["df -h", "df -h / /mnt/*"],
  ["htop", "htop"],
  ["git status", "git -C ~/dev/nocturne status -sb"],
];

export function TerminalView() {
  const t = useT();
  const [tabs, setTabs] = useState<number[]>([1]);
  const [active, setActive] = useState(1);
  const next = useRef(2);
  return (
    <AdminGate>
      <div className="mb-2 flex flex-wrap items-center gap-1">
        {tabs.map((id, i) => (
          <span
            key={id}
            className={`flex items-center gap-1 rounded-t-md px-3 py-1.5 text-sm ${active === id ? "bg-[#09080c] text-ivory-50" : "text-ivory-400 hover:text-ivory-200"}`}
          >
            <button onClick={() => setActive(id)}>{t("term.tab", { n: i + 1 })}</button>
            {tabs.length > 1 && (
              <button
                aria-label={t("common.close")}
                className="text-ivory-500 hover:text-ivory-100"
                onClick={() => {
                  const rest = tabs.filter((x) => x !== id);
                  setTabs(rest);
                  if (active === id) setActive(rest[rest.length - 1]!);
                }}
              >
                ×
              </button>
            )}
          </span>
        ))}
        <button
          className="px-2 text-ivory-400 hover:text-ivory-100"
          aria-label={t("term.new")}
          onClick={() => {
            const id = next.current++;
            setTabs((x) => [...x, id]);
            setActive(id);
          }}
        >
          +
        </button>
      </div>
      {tabs.map((id) => (
        <Session key={id} hidden={id !== active} />
      ))}
    </AdminGate>
  );
}

/** `path`: the machine's shell by default, or a container's. */
export function Session({ hidden, path = "/api/term", macros = MACROS, tall = "h-[62vh] min-h-[320px]" }: { hidden: boolean; path?: string; macros?: [string, string][]; tall?: string }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const ws = useRef<WebSocket | null>(null);
  const term = useRef<XTerm | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const [closed, setClosed] = useState(false);
  const [help, setHelp] = useState<{ text: string; command?: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [gen, setGen] = useState(0);

  useEffect(() => {
    const x = new XTerm({
      fontFamily: "'JetBrains Mono Variable', ui-monospace, monospace",
      fontSize: 13.5,
      lineHeight: 1.25,
      cursorBlink: true,
      scrollback: 5000,
      theme: {
        background: "#09080c",
        foreground: "#efe9dc",
        cursor: "#e5484d",
        selectionBackground: "#d7263d55",
        black: "#17171a",
        red: "#f0707f",
        green: "#7ccba8",
        yellow: "#ee8a3a",
        blue: "#8fb3d9",
        magenta: "#d79ad0",
        cyan: "#7cc6cb",
        white: "#e6dfd1",
        brightBlack: "#6b6760",
      },
    });
    const f = new FitAddon();
    x.loadAddon(f);
    x.loadAddon(new WebLinksAddon());
    x.open(host.current!);
    f.fit();
    term.current = x;
    fit.current = f;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const sock = new WebSocket(`${proto}://${location.host}${path}?cols=${x.cols}&rows=${x.rows}`);
    ws.current = sock;
    setClosed(false);
    sock.onmessage = (e) => x.write(typeof e.data === "string" ? e.data : "");
    sock.onclose = () => (setClosed(true), x.write("\r\n\x1b[90m— session fermée —\x1b[0m\r\n"));
    const sub = x.onData((d) => sock.readyState === 1 && sock.send(d));
    const ro = new ResizeObserver(() => {
      if (!host.current?.offsetParent) return;
      f.fit();
      if (sock.readyState === 1) sock.send("\u0000" + JSON.stringify({ resize: { cols: x.cols, rows: x.rows } }));
    });
    ro.observe(host.current!);
    return () => {
      // A replaced session closes late: it must not mark the new one as closed.
      sock.onclose = sock.onmessage = null;
      ro.disconnect();
      sub.dispose();
      sock.close();
      x.dispose();
    };
  }, [gen, path]);

  useEffect(() => {
    if (!hidden) setTimeout(() => (fit.current?.fit(), term.current?.focus()), 0);
  }, [hidden]);

  const send = (cmd: string) => {
    if (ws.current?.readyState === 1) ws.current.send(cmd + "\r");
    term.current?.focus();
  };

  /** The last screenful goes to the AI, which explains it and may suggest one command (never run by itself). */
  const explain = async () => {
    const x = term.current;
    if (!x) return;
    const buf = x.buffer.active;
    const lines: string[] = [];
    for (let i = Math.max(0, buf.length - 80); i < buf.length; i++) lines.push(buf.getLine(i)?.translateToString(true) ?? "");
    setAsking(true);
    setHelp(null);
    try {
      setHelp(await api<{ text: string; command?: string }>("/api/ai/terminal", { body: { output: lines.join("\n").trim().slice(-8000) } }));
    } catch (e) {
      setHelp({ text: e instanceof ApiError ? e.message : String(e) });
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className={hidden ? "hidden" : ""}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {macros.map(([label, cmd]) => (
          <button key={label} className="pill-ghost num h-8 px-2.5 text-xs" onClick={() => send(cmd)} disabled={closed}>
            {label}
          </button>
        ))}
        <button className="pill-line ml-auto h-8 px-3 text-xs" onClick={() => void explain()} disabled={asking}>
          {asking ? t("term.thinking") : t("term.explain")}
        </button>
        {closed && (
          <button className="pill-red h-8 px-3 text-xs" onClick={() => setGen((g) => g + 1)}>
            {t("term.reconnect")}
          </button>
        )}
      </div>
      <div ref={host} className={`${tall} overflow-hidden rounded-xl border border-ink-700 bg-[#09080c] p-2`} />
      {help && (
        <div className="mt-3 rounded-xl border border-ink-700 bg-ink-900/60 p-4 text-sm">
          <p className="whitespace-pre-wrap text-ivory-200">{help.text}</p>
          {help.command && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="num rounded bg-ink-950 px-2 py-1 text-ivory-100">{help.command}</code>
              <button
                className="pill-line h-8 px-3 text-xs"
                onClick={() => {
                  // Typed in, not run: Enter stays yours.
                  if (ws.current?.readyState === 1) ws.current.send(help.command!);
                  term.current?.focus();
                }}
              >
                {t("term.typeIt")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal as XTerm } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { askText } from "../../lib/menu";
import { useMenu } from "../ContextMenu";
import { AdminGate } from "./admin";
import { Cabinet } from "./engine/Cabinet";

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
      <div className="e-cab-tabs" role="group" aria-label={t("srv.tab.term")}>
        {tabs.map((id, i) => (
          <span key={id} className="e-cab-tab" data-on={active === id || undefined}>
            <button className="min-h-10 px-3" aria-pressed={active === id} onClick={() => setActive(id)}>
              {t("term.tab", { n: i + 1 })}
            </button>
            {tabs.length > 1 && (
              <button
                aria-label={`${t("common.close")} ${t("term.tab", { n: i + 1 })}`}
                className="grid size-9 place-items-center"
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
          className="grid size-10 place-items-center text-xl text-ivory-200 hover:text-ivory-50"
          aria-label={t("term.new")}
          title={t("term.new")}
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
        <Session key={id} hidden={id !== active} own />
      ))}
    </AdminGate>
  );
}

/** `path`: the machine's shell by default, or a container's. */
export function Session({ hidden, path = "/api/term", macros = MACROS, tall = "h-[58vh] min-h-[320px]", own }: { hidden: boolean; path?: string; macros?: [string, string][]; tall?: string; own?: boolean }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const ws = useRef<WebSocket | null>(null);
  const term = useRef<XTerm | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const [closed, setClosed] = useState(false);
  const [help, setHelp] = useState<{ text: string; command?: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [gen, setGen] = useState(0);
  const say = useRef(t);
  say.current = t;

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
    // The caret beats while one is there; left alone for a moment, it stays lit and nothing moves.
    let calm: ReturnType<typeof setTimeout>;
    const stir = () => {
      clearTimeout(calm);
      if (!x.options.cursorBlink) x.options.cursorBlink = true;
      calm = setTimeout(() => (x.options.cursorBlink = false), 9000);
    };
    stir();
    sock.onclose = () => (setClosed(true), clearTimeout(calm), (x.options.cursorBlink = false), x.write(`\r\n\x1b[90m— ${say.current("eng.term.closed")} —\x1b[0m\r\n`));
    const sub = x.onData((d) => (stir(), sock.readyState === 1 && sock.send(d)));
    const ro = new ResizeObserver(() => {
      if (!host.current?.offsetParent) return;
      f.fit();
      if (sock.readyState === 1) sock.send("\u0000" + JSON.stringify({ resize: { cols: x.cols, rows: x.rows } }));
    });
    ro.observe(host.current!);
    return () => {
      // A replaced session closes late: it must not mark the new one as closed.
      clearTimeout(calm);
      sock.onclose = sock.onmessage = null;
      ro.disconnect();
      sub.dispose();
      sock.close();
      x.dispose();
    };
  }, [gen, path]);

  useEffect(() => {
    if (hidden) return;
    const id = setTimeout(() => (fit.current?.fit(), term.current?.focus()), 0);
    return () => clearTimeout(id);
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
      <Cabinet
        keys
        state={closed ? "bad" : "on"}
        title={
          <span className="flex min-w-0 flex-wrap items-center gap-2">
            {macros.map(([label, cmd]) => (
              <button key={label} className="e-key-cap" onClick={() => send(cmd)} disabled={closed} title={cmd}>
                {label}
              </button>
            ))}
            {own && <OwnKeys closed={closed} onSend={send} />}
          </span>
        }
        end={
          <>
            <button className="pill-line" onClick={() => void explain()} disabled={asking}>
              {asking ? t("term.thinking") : t("term.explain")}
            </button>
            {closed && (
              <button className="pill-red" onClick={() => setGen((g) => g + 1)}>
                {t("term.reconnect")}
              </button>
            )}
          </>
        }
      >
        <div ref={host} className={`${tall} overflow-hidden bg-[#09080c] p-2`} />
      </Cabinet>
      {help && (
        <div className="panel mt-4 p-5 text-[15px] leading-relaxed">
          <p className="whitespace-pre-wrap text-ivory-200">{help.text}</p>
          {help.command && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <code className="num rounded bg-ink-950 px-2 py-1 text-ivory-100">{help.command}</code>
              <button
                className="pill-line"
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

const KEPT = "nocturne.term-keys";
const readKeys = (): [string, string][] => {
  try {
    return (JSON.parse(localStorage.getItem(KEPT) ?? "[]") as [string, string][]).filter((x) => Array.isArray(x) && x.length === 2);
  } catch {
    return [];
  }
};
/** One's own commands, a press away. They stay on this device; a long press or a right click takes one out. */
function OwnKeys({ closed, onSend }: { closed: boolean; onSend: (cmd: string) => void }) {
  const t = useT();
  const [keys, setKeys] = useState(readKeys);
  const keep = (k: [string, string][]) => {
    localStorage.setItem(KEPT, JSON.stringify(k));
    setKeys(k);
  };
  return (
    <>
      {keys.map(([label, cmd], i) => (
        <OwnKey key={`${label}${i}`} label={label} cmd={cmd} closed={closed} onSend={onSend} onDrop={() => keep(keys.filter((_, j) => j !== i))} />
      ))}
      <button
        className="e-key-cap"
        data-add
        onClick={async () => {
          const cmd = (await askText({ title: t("eng.term.cmd"), value: "" }))?.trim();
          if (!cmd) return;
          const label = (await askText({ title: t("eng.term.name"), value: cmd.slice(0, 18) }))?.trim();
          if (label) keep([...readKeys(), [label.slice(0, 24), cmd]]);
        }}
      >
        {t("eng.term.add")}
      </button>
    </>
  );
}
function OwnKey({ label, cmd, closed, onSend, onDrop }: { label: string; cmd: string; closed: boolean; onSend: (cmd: string) => void; onDrop: () => void }) {
  const t = useT();
  const menu = useMenu(
    () => [
      { label: t("eng.term.run"), icon: "play", run: () => onSend(cmd) },
      { label: t("server.remove"), icon: "trash", danger: true, run: onDrop },
    ],
    cmd,
  );
  return (
    <button className="e-key-cap" title={cmd} disabled={closed} onClick={() => onSend(cmd)} {...menu}>
      {label}
    </button>
  );
}

import { useQuery } from "@tanstack/react-query";
import * as G from "guacamole-common-js";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { Empty, Skeleton } from "../ui";
import { AdminGate, useAdmin } from "./admin";

/** The server's desktop, drawn in the page: Guacamole's client, through Nocturne's relay. */

// The package's runtime is a default export; its types are named ones.
const Guac = ((G as unknown as { default?: typeof G }).default ?? G) as typeof G;

interface Desk {
  available: boolean;
  connections: { id: string; name: string; protocol: string; active: number }[];
  error?: string;
}
type Phase = "idle" | "connecting" | "login" | "on" | "off";

export function DesktopView() {
  return (
    <AdminGate>
      <Desktop />
    </AdminGate>
  );
}

function Desktop() {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["desktop", admin.open], queryFn: () => api<Desk>("/api/desktop") });
  const [pick, setPick] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const id = pick ?? q.data?.connections[0]?.id ?? null;

  if (q.isLoading) return <Skeleton className="h-64" />;
  if (!q.data || q.data.error)
    return (
      <Empty
        title={t("tower.desk.silent")}
        action={
          <button className="pill-ivory" disabled={q.isFetching} onClick={() => void q.refetch()}>
            {t("common.retry")}
          </button>
        }
      >
        {t("tower.desk.why")}
        {q.data?.error && <span className="mt-2 block font-mono text-[12.5px] text-ivory-500">{q.data.error}</span>}
      </Empty>
    );
  if (!q.data.available) return <Empty title={t("desk.notSetUp")} />;
  if (!id) return <Empty title={t("desk.none")} />;
  return (
    <div className="space-y-3">
      {q.data.connections.length > 1 && (
        <select className="field w-auto" value={id} onChange={(e) => setPick(e.target.value)}>
          {q.data.connections.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      {run === 0 ? (
        <div className="grid min-h-[320px] place-items-center rounded-xl border border-ink-700 bg-ink-950 p-8 text-center">
          <div>
            <p className="title text-lg text-ivory-100">{q.data.connections.find((c) => c.id === id)?.name}</p>
            <p className="mt-1 max-w-[52ch] text-sm text-ivory-400">{t("desk.lead")}</p>
            <button className="pill-ivory mt-4" onClick={() => setRun(1)}>
              {t("desk.connect")}
            </button>
          </div>
        </div>
      ) : (
        <Screen key={`${id}:${run}`} id={id} again={() => setRun((r) => r + 1)} stop={() => setRun(0)} />
      )}
    </div>
  );
}

function Screen({ id, again, stop }: { id: string; again: () => void; stop: () => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const client = useRef<G.Client | null>(null);
  const [phase, setPhase] = useState<Phase>("connecting");
  const [error, setError] = useState("");
  const [need, setNeed] = useState<string[]>([]);
  const [clip, setClip] = useState("");
  // While the login form is up, keys go to the form, not to the remote screen.
  const typing = useRef(false);
  const state = useRef(0);
  typing.current = phase === "login";

  const sendText = (name: string, value: string, stream: G.OutputStream) => {
    const w = new Guac.StringWriter(stream);
    w.sendText(value);
    w.sendEnd();
    return name;
  };
  useEffect(() => {
    const el = host.current!;
    const area = box.current!;
    const wsUrl = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/desktop/tunnel`;
    const c = new Guac.Client(new Guac.WebSocketTunnel(wsUrl));
    client.current = c;
    const display = c.getDisplay();
    const view = display.getElement();
    el.appendChild(view);

    // The remote screen scaled to fit; the remote session resized to the box (debounced).
    const fit = () => {
      const w = display.getWidth();
      const h = display.getHeight();
      if (w && h) display.scale(Math.min(area.clientWidth / w, area.clientHeight / h, 1));
    };
    display.onresize = fit;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      fit();
      clearTimeout(timer);
      timer = setTimeout(() => c.sendSize(area.clientWidth, area.clientHeight), 400);
    });
    ro.observe(area);

    c.onstatechange = (s: number) => {
      state.current = s;
      if (s === 3) setPhase("on");
      else if (s === 5) setPhase((p) => (p === "off" ? p : "off"));
    };
    c.onerror = (s: G.Status) => {
      setError(s.message || `Erreur ${s.code}`);
      setPhase("off");
    };
    c.onrequired = (params: string[]) => {
      // A GNOME desktop has no domain: answered empty rather than asked.
      if (params.includes("domain")) sendText("domain", "", c.createArgumentValueStream("text/plain", "domain"));
      const ask = params.filter((p) => p !== "domain");
      if (!ask.length) return;
      setNeed(ask);
      setPhase("login");
    };
    c.onclipboard = (stream: G.InputStream, mimetype: string) => {
      if (!/^text\//.test(mimetype)) return;
      const r = new Guac.StringReader(stream);
      let text = "";
      r.ontext = (s: string) => (text += s);
      r.onend = () => {
        setClip(text);
        navigator.clipboard?.writeText(text).catch(() => undefined);
      };
    };

    const mouse = new Guac.Mouse(view);
    mouse.onEach(["mousedown", "mouseup", "mousemove"], (e) => c.sendMouseState((e as G.Mouse.Event).state, true));
    const touch = new Guac.Mouse.Touchscreen(view);
    touch.onEach(["mousedown", "mouseup", "mousemove"], (e) => c.sendMouseState((e as G.Mouse.Event).state, true));
    const keys = new Guac.Keyboard(area);
    keys.onkeydown = (k: number) => {
      if (typing.current) return true;
      c.sendKeyEvent(1, k);
      return false;
    };
    keys.onkeyup = (k: number) => {
      if (!typing.current) c.sendKeyEvent(0, k);
    };

    const data = new URLSearchParams({ id, GUAC_WIDTH: String(area.clientWidth), GUAC_HEIGHT: String(area.clientHeight), GUAC_DPI: "96" });
    data.set("GUAC_TIMEZONE", Intl.DateTimeFormat().resolvedOptions().timeZone);
    for (const a of Guac.AudioPlayer.getSupportedTypes()) data.append("GUAC_AUDIO", a);
    for (const img of ["image/png", "image/jpeg", "image/webp"]) data.append("GUAC_IMAGE", img);
    c.connect(data.toString());
    area.focus();

    return () => {
      ro.disconnect();
      clearTimeout(timer);
      keys.onkeydown = null;
      keys.onkeyup = null;
      c.disconnect();
      view.remove();
    };
  }, [id]);

  const login = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    for (const p of need) sendText(p, String(f.get(p) ?? ""), client.current!.createArgumentValueStream("text/plain", p));
    setNeed([]);
    // The tunnel may already count as connected while it waited for the login.
    setPhase(state.current === 3 ? "on" : "connecting");
    box.current?.focus();
  };
  const paste = (text: string) => {
    if (!client.current || !text) return;
    sendText("clipboard", text, client.current.createClipboardStream("text/plain"));
    setClip(text);
  };
  const combo = (...k: number[]) => {
    const c = client.current;
    if (!c) return;
    for (const x of k) c.sendKeyEvent(1, x);
    for (const x of [...k].reverse()) c.sendKeyEvent(0, x);
    box.current?.focus();
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`size-2 rounded-full ${phase === "on" ? "bg-emerald-500" : phase === "off" ? "bg-ember-400" : "animate-pulse bg-ivory-500"}`}
          aria-hidden="true"
        />
        <span className="text-sm text-ivory-300">{t(`desk.phase.${phase}`)}</span>
        <span className="ml-auto flex flex-wrap gap-1.5">
          <button className="pill-ghost h-8 px-3 text-xs" disabled={phase !== "on"} onClick={() => combo(0xffe3, 0xffe9, 0xffff)}>
            Ctrl+Alt+Suppr
          </button>
          <button
            className="pill-ghost h-8 px-3 text-xs"
            disabled={phase !== "on"}
            onClick={() => void navigator.clipboard?.readText().then(paste, () => paste(prompt(t("desk.pastePrompt")) ?? ""))}
          >
            {t("desk.paste")}
          </button>
          <button className="pill-ghost h-8 px-3 text-xs" onClick={() => void box.current?.requestFullscreen?.()}>
            {t("desk.fullscreen")}
          </button>
          <button className="pill-ghost h-8 px-3 text-xs" onClick={stop}>
            {t("desk.disconnect")}
          </button>
        </span>
      </div>
      <div
        ref={box}
        tabIndex={0}
        aria-label={t("desk.screen")}
        className="relative grid h-[min(72vh,900px)] place-items-center overflow-hidden rounded-xl border border-ink-700 bg-black outline-none focus:border-ink-500 [&:fullscreen]:h-screen [&:fullscreen]:rounded-none"
      >
        <div ref={host} className="[&_canvas]:!cursor-default" />
        {phase === "login" && (
          <form onSubmit={login} className="absolute inset-0 m-auto h-fit w-[min(22rem,90%)] space-y-3 rounded-xl border border-ink-700 bg-ink-900 p-5">
            <p className="title text-ivory-100">{t("desk.loginTitle")}</p>
            {need.map((p, i) => (
              <label key={p} className="block text-sm text-ivory-300">
                {p === "username" ? t("desk.username") : p === "password" ? t("desk.password") : p === "domain" ? t("desk.domain") : p}
                <input
                  name={p}
                  type={p === "password" ? "password" : "text"}
                  autoComplete={p === "password" ? "current-password" : p === "username" ? "username" : "off"}
                  autoFocus={i === 0}
                  className="field mt-1 w-full"
                />
              </label>
            ))}
            <button className="pill-ivory w-full">{t("desk.connect")}</button>
          </form>
        )}
        {phase === "off" && (
          <div className="absolute inset-0 grid place-items-center bg-ink-950/85 p-6 text-center">
            <div>
              <p className="text-ivory-100">{t("desk.phase.off")}</p>
              {error && <p className="mt-1 max-w-[50ch] text-sm text-ember-400">{error}</p>}
              <button className="pill-ivory mt-4" onClick={again}>
                {t("desk.reconnect")}
              </button>
            </div>
          </div>
        )}
      </div>
      {clip && (
        <p className="truncate text-xs text-ivory-500">
          {t("desk.clipboard")} {clip.slice(0, 120)}
        </p>
      )}
    </div>
  );
}

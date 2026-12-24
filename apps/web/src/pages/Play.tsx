import type { GamePublic } from "@nocturne/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { Gate } from "../components/hall/porch/Porch";
import { StateDot } from "../components/server/kit";
import { useT } from "../i18n";
import { copyText } from "../lib/menu";
import { sound } from "../lib/sound";

/** /play/<token>: what a friend receives. No login; it shows one server and may start it, nothing else. */
export function PlayPage({ token }: { token: string }) {
  const t = useT();
  const [g, setG] = useState<GamePublic | "gone" | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const ask = useCallback(
    async (method: "GET" | "POST") => {
      const r = await fetch(`/api/public/play/${encodeURIComponent(token)}`, { method }).catch(() => null);
      if (r?.status === 404) setG("gone");
      else if (r?.ok) setG((await r.json()) as GamePublic);
    },
    [token],
  );
  const slow = g !== null && g !== "gone" && g.state !== "starting" && g.state !== "stopping";
  useEffect(() => {
    void ask("GET");
    const id = setInterval(() => !document.hidden && void ask("GET"), slow ? 20_000 : 5000);
    return () => clearInterval(id);
  }, [ask, slow]);
  // Asked from here: how long it has been, and a word when the gate is up.
  const [since, setSince] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [tell, setTell] = useState(false);
  const was = useRef<string | null>(null);
  const state = g && g !== "gone" ? g.state : null;
  const name = g && g !== "gone" ? g.name : "";
  useEffect(() => {
    if (state === "starting" && since === null) setSince(Date.now());
    if (state !== "starting") setSince(null);
    if (state === "running" && was.current === "starting") {
      sound.play("rank");
      if (tell && "Notification" in window && Notification.permission === "granted") new Notification(t("porch.ready", { name }), { body: t("porch.come") });
    }
    was.current = state;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  useEffect(() => {
    if (since === null) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, [since]);
  useEffect(() => {
    if (name) document.title = state === "running" ? t("porch.ready", { name }) : name;
  }, [name, state, t]);
  const ask2 = async () => setTell("Notification" in window && (await Notification.requestPermission()) === "granted");
  if (g === null) return null;
  const secs = since === null ? 0 : Math.max(0, Math.round((now - since) / 1000));
  return (
    <Gate state={g === "gone" ? "shut" : g.state === "running" ? "open" : g.state === "starting" || busy ? "waking" : "shut"} players={g === "gone" ? 0 : (g.players ?? 0)}>
      {g === "gone" ? (
        <>
          <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">{t("gm.f.gone")}</h1>
          <p className="mt-4 max-w-[36ch] text-lg text-ivory-200">{t("gm.f.goneLead")}</p>
        </>
      ) : (
        <>
          <h1 className="display break-words text-[clamp(2.2rem,5.4vw,4.4rem)] !leading-[1.02]">{g.name}</h1>
          <p className="mt-4 flex max-w-[38ch] items-baseline gap-3 text-lg leading-snug text-ivory-100" role="status">
            <StateDot tone={g.state === "running" ? "on" : g.state === "offline" || g.state === "unknown" ? "off" : "wait"} />
            <span>
              {t(g.state === "running" ? "gm.f.running" : g.state === "starting" ? "gm.f.starting" : g.state === "stopping" ? "gm.f.stopping" : g.state === "offline" ? (g.no ? `gm.f.${g.no}` : "gm.f.offline") : "gm.f.unknown")}
              {g.state === "running" && g.players !== null && ` ${g.players === 0 ? t("porch.empty") : g.max ? `${t("porch.slots", { n: g.players, max: g.max })}.` : t("gm.f.players", { n: g.players })}`}
            </span>
          </p>
          {g.state === "starting" && (
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 text-[15px] text-ivory-300">
              <span className="num">{t("porch.since", { n: secs < 60 ? t("porch.sec", { n: secs }) : t("porch.min", { n: Math.floor(secs / 60) }) })}</span>
              {"Notification" in window && (tell ? <span>{t("porch.told")}</span> : <button className="pill-line" onClick={() => void ask2()}>{t("porch.tell")}</button>)}
            </div>
          )}
          {g.state === "offline" && !g.no && (
            <button className="pill-red mt-8 h-14 px-9 text-lg" disabled={busy} onClick={() => (sound.play("stone"), setBusy(true), void ask("POST").finally(() => setBusy(false)))}>
              {t("gm.f.start")}
            </button>
          )}
          {g.address && g.state !== "offline" && (
            <div className="mt-8 w-full max-w-md rounded-lg bg-ink-950/80 p-5 shadow-[inset_0_0_0_1px_rgb(242_237_227/.22)]">
              <p className="text-[15px] text-ivory-300">{t("gm.f.address")}</p>
              <p className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <span className="num min-w-0 select-all break-all text-xl text-ivory-50">{g.address}</span>
                <button className="pill-ivory" onClick={() => (void copyText(g.address!, ""), setCopied(true))}>
                  {t(copied ? "gm.copied" : "server.copy")}
                </button>
              </p>
            </div>
          )}
        </>
      )}
    </Gate>
  );
}

import type { GamePublic } from "@nocturne/shared";
import { useCallback, useEffect, useState } from "react";
import { StateDot } from "../components/server/kit";
import { PhaseDisc } from "../components/ui";
import { useT } from "../i18n";
import { copyText } from "../lib/menu";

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
  if (g === null) return null;
  return (
    <main className="relative z-[1] mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6 py-16">
      <PhaseDisc className="mb-8 size-12" />
      {g === "gone" ? (
        <>
          <h1 className="display text-4xl">{t("gm.f.gone")}</h1>
          <p className="voice mt-4 text-lg text-ivory-300">{t("gm.f.goneLead")}</p>
        </>
      ) : (
        <>
          <h1 className="display break-words text-[clamp(2rem,8vw,3.4rem)]">{g.name}</h1>
          <p className="voice mt-4 flex items-baseline gap-3 text-lg leading-snug text-ivory-200" role="status">
            <StateDot tone={g.state === "running" ? "on" : g.state === "offline" || g.state === "unknown" ? "off" : "wait"} />
            <span>
              {t(g.state === "running" ? "gm.f.running" : g.state === "starting" ? "gm.f.starting" : g.state === "stopping" ? "gm.f.stopping" : g.state === "offline" ? (g.no ? `gm.f.${g.no}` : "gm.f.offline") : "gm.f.unknown")}
              {g.state === "running" && g.players ? ` ${t("gm.f.players", { n: g.players })}` : ""}
            </span>
          </p>
          {g.state === "offline" && !g.no && (
            <button className="pill-red mt-8 h-12 self-start px-8 text-base" disabled={busy} onClick={() => (setBusy(true), void ask("POST").finally(() => setBusy(false)))}>
              {t("gm.f.start")}
            </button>
          )}
          {g.address && g.state !== "offline" && (
            <div className="panel mt-9 p-5">
              <p className="text-sm text-ivory-400">{t("gm.f.address")}</p>
              <p className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <span className="min-w-0 break-all font-mono text-lg text-ivory-50">{g.address}</span>
                <button className="pill-line" onClick={() => (void copyText(g.address!, ""), setCopied(true))}>
                  {t(copied ? "gm.copied" : "server.copy")}
                </button>
              </p>
            </div>
          )}
        </>
      )}
    </main>
  );
}

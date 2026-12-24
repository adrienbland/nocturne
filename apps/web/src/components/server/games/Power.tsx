import type { GameServer, GamesState } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { Icon } from "../../Icon";
import { SwitchRow } from "../../ui";
import { bytes, useAdmin } from "../admin";
import { Confirm, useSend } from "../kit";
import { url } from "./shared";

type Signal = "start" | "stop" | "restart" | "kill";

/** What stands in the way of a start: the memory left, and who holds the rest. */
export function crowd(s: GameServer, g: GamesState) {
  if (!g.host || !s.needs || s.needs <= g.host.available) return null;
  return { needs: s.needs, left: g.host.available, total: g.host.total, others: g.servers.filter((o) => o.id !== s.id && o.memory && o.state !== "offline").sort((a, b) => b.memory! - a.memory!) };
}

/** Start, stop, restart: what can be done now, and what one should know first. */
export function Power({ s, g }: { s: GameServer; g: GamesState }) {
  const t = useT();
  const admin = useAdmin();
  const qc = useQueryClient();
  const [ask, setAsk] = useState<"crowd" | "stop" | "restart" | "kill" | null>(null);
  const [copy, setCopy] = useState(!!s.rule.copyRestart);
  const send = useSend((b: { signal: Signal; copy?: boolean }) => api(url(s.id, "/power"), { body: b }), ["games"], (_r, b) => {
    // The panel takes a moment to say it.
    if (b.signal !== "kill") qc.setQueryData<GamesState>(["games"], (x) => x && { ...x, servers: x.servers.map((o) => (o.id === s.id ? { ...o, state: b.copy ? o.state : b.signal === "stop" ? "stopping" : "starting", busy: b.copy ? "copying" : null } : o)) });
    setTimeout(() => void qc.invalidateQueries({ queryKey: ["games"] }), 1500);
  });
  const full = crowd(s, g);
  const off = !admin.open || send.isPending;
  const alive = s.state !== "offline" && s.state !== "unknown";
  const who = s.players ? (s.names.length ? s.names.join(", ") : t("server.g.players", { n: s.players })) : null;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {!alive ? (
          <button className="pill-red" disabled={off} onClick={() => (full ? setAsk("crowd") : send.mutate({ signal: "start" }))}>
            <Icon name="play" className="size-4" /> {t("games.start")}
          </button>
        ) : (
          <>
            <button className="pill-line" disabled={off || !!s.busy || s.state !== "running"} onClick={() => (setCopy(!!s.rule.copyRestart), setAsk("restart"))}>
              {t("games.restart")}
            </button>
            <button className="pill-line" disabled={off || !!s.busy || s.state === "stopping"} onClick={() => (who ? setAsk("stop") : send.mutate({ signal: "stop" }))}>
              {t("games.stop")}
            </button>
            {(s.state === "stopping" || s.state === "starting") && (
              <button className="pill-ghost text-crimson-400" disabled={off} onClick={() => setAsk("kill")}>
                {t("games.kill")}
              </button>
            )}
          </>
        )}
      </div>
      {ask === "crowd" && full && (
        <Confirm title={t("gm.crowd.title")} action={t("gm.crowd.go")} onYes={() => send.mutate({ signal: "start" })} onClose={() => setAsk(null)}>
          <p>{t("gm.crowd.text", { s: s.name, n: bytes(full.needs), l: bytes(full.left), m: bytes(full.total) })}</p>
          {full.others.length > 0 && (
            <ul>
              {full.others.map((o) => (
                <li key={o.id} className="row flex min-h-11 items-center justify-between gap-4 text-ivory-100">
                  <span className="truncate">{o.name}</span>
                  <span className="num shrink-0">{bytes(o.memory)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[13.5px] text-ivory-400">{t("gm.crowd.risk")}</p>
        </Confirm>
      )}
      {ask === "stop" && (
        <Confirm title={t("gm.stop.title", { s: s.name })} action={t("games.stop")} onYes={() => send.mutate({ signal: "stop" })} onClose={() => setAsk(null)}>
          <p>{t("gm.playing", { w: who ?? "" })}</p>
        </Confirm>
      )}
      {ask === "restart" && (
        <Confirm title={t("gm.restart.title", { s: s.name })} action={t("games.restart")} onYes={() => send.mutate({ signal: "restart", copy })} onClose={() => setAsk(null)}>
          {who && <p>{t("gm.playing", { w: who })}</p>}
          <SwitchRow label={t("gm.restart.copy")} hint={t("gm.restart.copyHint")} checked={copy} onChange={setCopy} />
        </Confirm>
      )}
      {ask === "kill" && (
        <Confirm title={t("games.kill")} action={t("games.kill")} onYes={() => send.mutate({ signal: "kill" })} onClose={() => setAsk(null)}>
          <p>{t("games.killConfirm", { name: s.name })}</p>
        </Confirm>
      )}
    </>
  );
}

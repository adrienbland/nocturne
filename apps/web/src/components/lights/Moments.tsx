import type { LightMoment } from "@nocturne/shared";
import { useEffect } from "react";
import { api } from "../../lib/api";
import { hear } from "../realm/moments";
import { useLightsState } from "./query";

/** Tells the keyboard lights what only the page sees: a seal, a level, a blow. Mounted once; draws nothing. */
export function LightMoments() {
  const s = useLightsState().data?.settings.scenes;
  const [realm, focus, mood] = [!!s?.realm, !!s?.focus, !!s?.mood];
  useEffect(() => {
    if (!realm && !focus) return;
    const send = (body: LightMoment) => void api("/api/lights/moment", { body }).catch(() => undefined);
    return hear((m) => {
      if (m.kind === "focus") return void (focus && setTimeout(() => send({ kind: "focus" }), 400));
      if (!realm) return;
      if (m.kind === "stamp" && !m.undone) send({ kind: "stamp", ...(m.stat ? { stat: m.stat } : {}) });
      else if (m.kind === "level" || m.kind === "slain" || m.kind === "secret") send({ kind: m.kind });
      else if (m.kind === "blow" && m.hp > 0) send({ kind: "blow" });
    });
  }, [realm, focus]);
  // The light of the hour stays while the app is in sight.
  useEffect(() => {
    if (!mood) return;
    const send = (kind: "page" | "gone") => void fetch("/api/lights/moment", { method: "POST", credentials: "same-origin", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ kind }) }).catch(() => undefined);
    const look = () => send(document.hidden ? "gone" : "page");
    const leave = () => send("gone");
    look();
    const id = setInterval(() => !document.hidden && send("page"), 4 * 60_000);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("pagehide", leave);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [mood]);
  return null;
}

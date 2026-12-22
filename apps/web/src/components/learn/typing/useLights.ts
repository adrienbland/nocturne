import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../../lib/api";
import type { Stroke } from "./keyboard";
import { LightSender, picture, type KeyboardInfo, type LightMode } from "./lights";

const URL = "/api/keyboard/lights";
/** `keepalive`: still goes out while the page is being closed. */
const restore = () => void fetch(URL, { method: "DELETE", credentials: "same-origin", keepalive: true }).catch(() => undefined);

export const useKeyboardInfo = () => useQuery({ queryKey: ["keyboard"], queryFn: () => api<KeyboardInfo>("/api/keyboard"), staleTime: 60_000, retry: false });

/** Lights the real keyboard while this is on screen. Says whether it gave up. */
export function useLights(mode: LightMode, next: Stroke | null, learned: ReadonlySet<string>): boolean {
  const info = useKeyboardInfo().data;
  const [failed, setFailed] = useState(false);
  const sender = useRef<LightSender | null>(null);
  const on = mode !== "off" && !!info?.available;
  // Only the guide follows the text: the other pictures stay the same from key to key.
  const target = mode === "guide" ? next : null;
  const now = useMemo(() => (on ? picture(mode, info, target, learned) : null), [on, mode, info, target, learned]);
  const latest = useRef(now);
  latest.current = now;

  useEffect(() => {
    if (!on) return;
    setFailed(false);
    const s = new LightSender({
      put: async (body) => {
        const r = await fetch(URL, { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body });
        if (!r.ok) throw new Error(String(r.status));
      },
      restore,
      failed: () => setFailed(true),
    });
    sender.current = s;
    const seen = () => (document.hidden ? s.rest() : latest.current && s.show(latest.current));
    const leave = () => s.rest();
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("pagehide", leave);
    seen();
    return () => {
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("pagehide", leave);
      s.stop();
      sender.current = null;
    };
  }, [on]);
  useEffect(() => {
    if (now && !document.hidden) sender.current?.show(now);
  }, [now]);
  return failed;
}

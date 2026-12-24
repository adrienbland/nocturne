import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { api } from "../../../lib/api";
import { LightLine } from "../../lights/line";
import { useLightsState } from "../../lights/query";
import type { Stroke } from "./keyboard";
import { effectOf, picture, type Hit, type KeyboardInfo, type LightMode } from "./lights";
import type { Signal } from "./signal";

export const useKeyboardInfo = () => useQuery({ queryKey: ["keyboard"], queryFn: () => api<KeyboardInfo>("/api/keyboard"), staleTime: 60_000, retry: false });

/** The keyboards that would light up now, and whether they are lit key by key. */
export function useLitKeyboards() {
  const s = useLightsState(30_000).data;
  const info = useKeyboardInfo().data;
  const outs = s?.settings.scenes.typing ? s.outputs.filter((o) => o.enabled && o.connected) : [];
  return { outs, perKey: outs.some((o) => o.kind === "pc") || !!info?.perKey, off: !!s && !s.settings.scenes.typing };
}

/**
 * Lights the real keyboards while this is on screen, straight from the stroke: React's next drawing
 * is not waited for. What it returns plays an effect over the picture.
 */
export function useLights(mode: LightMode, next: Signal<Stroke | null>, learned: ReadonlySet<string>): (h: Hit) => void {
  const { outs, perKey } = useLitKeyboards();
  const line = useRef<LightLine | null>(null);
  const show = useRef<() => void>(() => undefined);
  const on = mode !== "off" && outs.length > 0;

  useEffect(() => {
    if (!on) return;
    const l = (line.current = new LightLine());
    const leave = () => l.send({ off: true });
    const seen = () => (document.hidden ? leave() : show.current());
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("pagehide", leave);
      leave();
      l.close();
      line.current = null;
    };
  }, [on]);
  useEffect(() => {
    if (!on) return;
    // Only the guide follows the text: the other pictures stay the same from key to key.
    const still = mode === "guide" ? null : picture(mode, { perKey }, null, learned);
    show.current = () => void (document.hidden || line.current?.send(still ?? picture(mode, { perKey }, next.get(), learned)));
    show.current();
    const stop = still ? undefined : next.subscribe(() => show.current());
    return () => {
      stop?.();
      show.current = () => undefined;
    };
  }, [on, mode, perKey, next, learned]);

  return useMemo(
    () => (h) => {
      if (!line.current) return;
      // Said again now and then while someone types, or the keyboard would be given back.
      show.current();
      const e = effectOf(h);
      if (e) line.current.send(e);
    },
    [],
  );
}

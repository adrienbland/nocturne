import type { Relic } from "@nocturne/shared";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useT } from "../../../i18n";
import { toast } from "../../../lib/menu";
import { getPrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { life } from "../alive";
import { hear, tell } from "../moments";
import { takeStage, whenFree } from "./gate";
import { fetchUnseen, markSeen, refreshReliquary } from "./queries";

// The drawings and the legends only come once there is something to show.
const load = () => import("./Scene");
const Scene = lazy(() => load().then((m) => ({ default: m.Scene })));

/** Listens for relics given by the server and plays each one's scene, once, when the window is free. */
export function Found() {
  const t = useT();
  const [, go] = useLocation();
  const [scene, setScene] = useState<Relic[] | null>(null);
  const known = useRef(new Set<string>());

  useEffect(() => {
    let last = 0;
    let soon: ReturnType<typeof setTimeout> | null = null;
    const show = ({ LAST }: Awaited<ReturnType<typeof load>>, tale: (typeof import("./tales"))["tale"], list: Relic[]) =>
      whenFree(() => {
        const ids = list.map((r) => r.id);
        void markSeen(ids).then(refreshReliquary, () => undefined);
        ids.forEach((id) => tell({ kind: "relic", id }));
        if (life() === 0) {
          const text = list.length > 1 ? t("relics.givenMany", { n: list.length }) : t("relics.givenOne", { name: tale(ids[0]!, getPrefs().lang).name });
          toast(text, { action: { label: t("relics.see"), run: () => go(list.length > 1 ? "/relics" : `/relics#${ids[0]}`) }, ms: 9000 });
          return 0;
        }
        sound.play("relic");
        setScene(list);
        // A secret asked for by hand, or Escape, takes its place.
        takeStage(() => setScene(null), LAST);
        return LAST;
      });
    const look = async () => {
      soon = null;
      last = Date.now();
      const list = await fetchUnseen().catch(() => []);
      const fresh = list.filter((r) => !known.current.has(r.id));
      if (!fresh.length) return;
      fresh.forEach((r) => known.current.add(r.id));
      const [stage, { tale }] = await Promise.all([load(), import("./tales")]);
      const play = (l: Relic[]) => show(stage, tale, l);
      // What was already deserved when the cabinet opened, or many at once: a single scene.
      const past = fresh.filter((r) => r.how === "history");
      const rest = fresh.filter((r) => r.how !== "history");
      if (past.length) play(past);
      if (rest.length > 3) play(rest);
      else rest.forEach((r) => play([r]));
      void refreshReliquary();
    };
    const ask = (ms: number) => void (soon ??= setTimeout(() => void look(), ms));
    ask(2500);
    const off = hear((m) => {
      if (["stamp", "essence", "level", "slain", "focus", "machine"].includes(m.kind)) ask(2600);
      else if (m.kind === "secret") ask(3200);
    });
    // What happens on the server without the page: looked at on return, and now and then.
    const back = () => !document.hidden && Date.now() - last > 45_000 && ask(1200);
    document.addEventListener("visibilitychange", back);
    const id = setInterval(() => !document.hidden && ask(0), 150_000);
    return () => {
      off();
      clearInterval(id);
      if (soon) clearTimeout(soon);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);

  if (!scene) return null;
  return (
    <Suspense fallback={null}>
      <Scene key={scene[0]!.id} list={scene} onEnd={() => setScene(null)} />
    </Suspense>
  );
}

import type { Relic } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useT } from "../../../i18n";
import { toast } from "../../../lib/menu";
import { usePrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { life } from "../alive";
import { hear, tell } from "../moments";
import { whenFree } from "./gate";
import { fetchUnseen, markSeen, refreshReliquary } from "./queries";
import { RelicArt } from "./RelicArt";
import { Gem } from "./Reliquary";
import { tale } from "./tales";

const LAST = 2900;

/** Listens for relics given by the server and plays each one's scene, once, when the window is free. */
export function Found() {
  const t = useT();
  const { lang } = usePrefs();
  const [, go] = useLocation();
  const [scene, setScene] = useState<Relic[] | null>(null);
  const known = useRef(new Set<string>());

  useEffect(() => {
    let last = 0;
    let soon: ReturnType<typeof setTimeout> | null = null;
    const show = (list: Relic[]) =>
      whenFree(() => {
        const ids = list.map((r) => r.id);
        void markSeen(ids).then(refreshReliquary, () => undefined);
        ids.forEach((id) => tell({ kind: "relic", id }));
        if (life() === 0) {
          const text = list.length > 1 ? t("relics.givenMany", { n: list.length }) : `${t("relics.given")}: ${tale(ids[0]!, lang).name}`;
          toast(text, { action: { label: t("relics.see"), run: () => go(list.length > 1 ? "/relics" : `/relics#${ids[0]}`) }, ms: 9000 });
          return 0;
        }
        sound.play("relic");
        setScene(list);
        return LAST;
      });
    const look = async () => {
      soon = null;
      last = Date.now();
      const list = await fetchUnseen().catch(() => []);
      const fresh = list.filter((r) => !known.current.has(r.id));
      if (!fresh.length) return;
      fresh.forEach((r) => known.current.add(r.id));
      // What was already deserved when the cabinet opened, or many at once: a single scene.
      const past = fresh.filter((r) => r.how === "history");
      const rest = fresh.filter((r) => r.how !== "history");
      if (past.length) show(past);
      if (rest.length > 3) show(rest);
      else rest.forEach((r) => show([r]));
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
  return <Scene key={scene[0]!.id} list={scene} onEnd={() => setScene(null)} />;
}

/** The object comes out of the dark, turned by the light; its name is cut under it. */
export function Scene({ list, onEnd, hold = false }: { list: Relic[]; onEnd: () => void; hold?: boolean }) {
  const t = useT();
  const { lang } = usePrefs();
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    if (hold) return;
    const id = setTimeout(() => end.current(), LAST);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      end.current();
    };
    window.addEventListener("keydown", key, true);
    return () => (clearTimeout(id), window.removeEventListener("keydown", key, true));
  }, [hold]);
  const many = list.length > 1;
  // Three of them for a handful: the rarest in front.
  const order = ["pewter", "silver", "vermeil", "blood"];
  const front = [...list].sort((a, b) => order.indexOf(b.rarity) - order.indexOf(a.rarity)).slice(0, 3);
  const first = front[0]!;
  const { name } = tale(first.id, lang);
  return (
    <div className="relic-scene night" role="status" onClick={() => end.current()}>
      <svg className="relic-rays" viewBox="-200 -200 400 400" aria-hidden="true">
        {Array.from({ length: 48 }, (_, i) => {
          const a = (i / 48) * Math.PI * 2;
          const r = i % 4 === 0 ? 196 : i % 2 ? 150 : 172;
          return <line key={i} x1={Math.cos(a) * 118} y1={Math.sin(a) * 118} x2={Math.cos(a) * r} y2={Math.sin(a) * r} />;
        })}
      </svg>
      <div className="relic-stage" data-many={many || undefined}>
        {front.map((r, i) => (
          <div key={r.id} className={`relic-comes at-${i}`}>
            <RelicArt id={r.id} as="etched" />
            <span className="relic-lit">
              <RelicArt id={r.id} />
            </span>
          </div>
        ))}
      </div>
      <p className="relic-said">
        <span className="flex items-center justify-center gap-2 text-[15px] text-ivory-300">
          {!many && <Gem rarity={first.rarity} />}
          {many ? t("relics.title") : t("relics.given")}
        </span>
        <span className="relic-name display" data-text={many ? t("relics.givenMany", { n: list.length }) : name}>
          {many ? t("relics.givenMany", { n: list.length }) : name}
        </span>
        {many && <span className="voice mt-3 block text-ivory-300">{t("relics.givenManyText")}</span>}
      </p>
    </div>
  );
}

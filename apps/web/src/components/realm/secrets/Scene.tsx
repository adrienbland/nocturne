import type { Relic } from "@nocturne/shared";
import { useEffect, useRef } from "react";
import { useT } from "../../../i18n";
import { usePrefs } from "../../../lib/prefs";
import { RelicArt } from "./RelicArt";
import { Gem } from "./Reliquary";
import { tale } from "./tales";

/** How long it plays, in ms. */
export const LAST = 2900;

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

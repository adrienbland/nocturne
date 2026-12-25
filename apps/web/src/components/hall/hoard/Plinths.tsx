import type { Relic, Reliquary } from "@nocturne/shared";
import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { usePrefs } from "../../../lib/prefs";
import { RelicArt } from "../../realm/secrets/RelicArt";
import { tale } from "../../realm/secrets/tales";
import { Drawing } from "../Drawing";
import { chamber, PLINTHS, ROOM_BOX } from "./chamber";

/** The first relic worn stands in the middle. */
const PLACE = [1, 0, 2] as const;
export const wornOf = (all: Reliquary) => all.relics.filter((r) => r.worn).sort((a, b) => a.worn! - b.worn!);

/** The strongroom, and the three relics worn, each on its plinth. */
export function Plinths({ all, onOpen, children }: { all: Reliquary; onOpen: (id: string) => void; children: ReactNode }) {
  const t = useT();
  const { lang } = usePrefs();
  const box = useRef<HTMLDivElement>(null);
  const worn = wornOf(all);
  const lean = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    box.current!.style.setProperty("--lx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
  };
  return (
    <section ref={box} className="hoard" onPointerMove={(e) => e.pointerType === "mouse" && lean(e)} onPointerLeave={() => box.current?.style.removeProperty("--lx")}>
      <div className="hoard-scene">
        <Drawing id="chamber" box={ROOM_BOX} draw={chamber} />
        {PLINTHS.map((p, i) => {
          const r: Relic | undefined = worn[PLACE.indexOf(i as 0 | 1 | 2)];
          const style = { left: `${(p.x / ROOM_BOX[2]) * 100}%`, top: `${(p.y / ROOM_BOX[3]) * 100}%`, width: `${(p.w / ROOM_BOX[2]) * 100}%`, "--i": PLACE.indexOf(i as 0 | 1 | 2), "--plate": `${97 + (80 / p.w) * 100}%` } as CSSProperties;
          if (!r)
            return (
              <button key={i} type="button" className="hoard-stand is-free" style={style} onClick={() => document.getElementById("shelves")?.scrollIntoView({ behavior: "smooth" })}>
                <span className="hoard-plate">{t("hoard.free")}</span>
              </button>
            );
          return (
            <button key={r.id} type="button" className="hoard-stand" style={style} onClick={() => onOpen(r.id)} aria-label={t("relics.a.found", { name: tale(r.id, lang).name, rarity: t(`relics.r.${r.rarity}`) })}>
              <RelicArt id={r.id} className="hoard-relic" />
              <span className="hoard-plate">{tale(r.id, lang).name}</span>
            </button>
          );
        })}
      </div>
      <div className="hoard-words">{children}</div>
    </section>
  );
}

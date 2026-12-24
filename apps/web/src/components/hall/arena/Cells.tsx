import type { BossFight } from "@nocturne/shared";
import { useEffect, useRef } from "react";
import { useT } from "../../../i18n";
import { daysUntil, fmtShortDate } from "../../../lib/date";
import { sound } from "../../../lib/sound";
import { arrows } from "../data";
import { BEASTS, beastOf } from "../../realm/spells/bosses";
import { share } from "../../Bosses";
import { Drawing } from "../Drawing";
import { DENS } from "./dens";
import type { G } from "../../realm/sanctuary/pen";

/** Its head through the window of its cell: drawn once to know where it is, once more to show it. */
function head(g: G, b: BossFight, hp: number) {
  const beast = BEASTS[beastOf(b.id, b.stat)];
  const mood = { t: 0.6, hp, rage: b.enraged ? 1 : 0, recoil: 0, strike: 0 };
  const { mouth } = beast.draw(g, mood);
  g.clearRect(-900, -900, 3000, 3000);
  g.save();
  g.scale(0.55, 0.55);
  g.translate(-840, -110);
  DENS[b.stat](g);
  g.restore();
  g.save();
  g.translate(150, 150);
  g.scale(-0.82, 0.82);
  g.translate(-mouth[0] + 50, -mouth[1] + 40);
  beast.draw(g, mood);
  g.restore();
}

/** Those still standing, the closest date first: choose which one to face. */
export function Cells({ bosses, at, onPick }: { bosses: BossFight[]; at: string; onPick: (id: string) => void }) {
  const t = useT();
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = rail.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (el && rail.current!.scrollWidth > rail.current!.clientWidth) rail.current!.scrollTo({ left: el.offsetLeft - 24, behavior: "smooth" });
  }, [at]);
  return (
    <div ref={rail} role="radiogroup" aria-label={t("arena.choose")} onKeyDown={arrows} className="cells">
      {bosses.map((b) => {
        const days = b.dueAt ? daysUntil(b.dueAt) : null;
        const hp = share(b);
        const on = b.id === at;
        return (
          <button key={b.id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-rage={b.enraged || undefined} onClick={() => (on || sound.play("stone"), onPick(b.id))}>
            <span className="cell-face">
              <Drawing id={`${b.stat}${hp.toFixed(2)}${b.enraged}`} box={[0, 0, 300, 300]} draw={(g) => head(g, b, hp)} />
            </span>
            <span className="min-w-0 text-left">
              <span className="cell-name">{b.title}</span>
              <span className="mt-1 block text-[13px] text-ivory-400">{days === null ? t("arena.free") : days < 0 ? t("arena.lateShort") : days === 0 ? t("arena.todayShort") : `${days} ${t(days === 1 ? "home.day" : "home.days")}, ${fmtShortDate(b.dueAt!)}`}</span>
              <span className="cell-life" aria-hidden="true">
                <span style={{ width: `${hp * 100}%` }} />
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

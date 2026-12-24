import { useT } from "../../../i18n";
import { BEASTS, beastOf } from "../../realm/spells/bosses";
import { trophy } from "../../realm/spells/bosses/trophies";
import { Drawing } from "../Drawing";
import { DEN_BOX, DENS } from "./dens";
import type { Victory } from "./Duel";
import { ARM_BOX, armOf, drawArm } from "./weapons";
import { disc, fill, hatch, poly, stroke, type G } from "../../realm/sanctuary/pen";

/** Where it stood, what is left of it, on a stone. */
function stone(g: G, kind: Parameters<typeof trophy>[1]) {
  fill(g, disc(200, 372, 170, 22), "#1b1a1f", "#08080a", 2);
  const p = poly([58, 292, 342, 292, 362, 372, 38, 372]);
  fill(g, p, "#4a474e", "#08080a", 3);
  hatch(g, p, [38, 292, 330, 90], { a: 1.1, gap: 6, w: 1.6, c: "#1c1a1f" });
  fill(g, disc(200, 292, 142, 20), "#7c777f", "#08080a", 3);
  stroke(g, [84, 300, 316, 300], "#d9d2c3", 1.4);
  g.save();
  g.translate(60, 22);
  g.scale(1.4, 1.4);
  trophy(g, kind);
  g.restore();
}

/** The beast is down: its den is empty, and what it leaves is yours. Stays until another one is faced. */
export function Won({ boss, xp, next, onNext, onWall }: Victory & { next: boolean; onNext: () => void; onWall: () => void }) {
  const t = useT();
  const letters = [...t("bosses.defeated")];
  return (
    <article className="foe foe-won" data-stat={boss.stat} aria-label={t("beast.slain", { title: boss.title })}>
      <Drawing id={boss.stat} box={DEN_BOX} draw={DENS[boss.stat]} className="foe-den" />
      <span className="won-rays" aria-hidden="true" />
      <div className="won-stone">
        <Drawing id={boss.id} box={[0, 0, 400, 400]} draw={(g) => stone(g, BEASTS[beastOf(boss.id, boss.stat)].trophy)} />
      </div>
      <div className="foe-words" role="status">
        <p className="voice text-[18px] text-ivory-200">{boss.title}</p>
        <h2 className="display won-word" aria-label={t("bosses.defeated")}>
          {letters.map((c, i) => (
            <span key={i} style={{ animationDelay: `${i * 55}ms` }}>
              {c}
            </span>
          ))}
        </h2>
        <p className="mt-4 text-[16px] text-ivory-100">{t("arena.wonIn", { n: boss.subtasks.length })}</p>
        {xp > 0 && <p className="figure mt-3 text-[2.6rem] leading-none text-ivory-50">+{xp}<span className="voice ml-2 text-[16px] text-ivory-300">{t("beast.essence")}</span></p>}
        <ul className="won-arms" aria-hidden="true">
          {boss.subtasks.slice(0, 10).map((s) => (
            <li key={s.id}>
              <Drawing id={armOf(s.damage)} box={ARM_BOX} draw={(g) => drawArm(g, armOf(s.damage))} />
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap gap-2">
          {next && (
            <button type="button" className="pill-red" onClick={onNext}>
              {t("arena.nextFoe")}
            </button>
          )}
          <button type="button" className="pill-line" onClick={onWall}>
            {t("arena.toWall")}
          </button>
        </div>
      </div>
    </article>
  );
}

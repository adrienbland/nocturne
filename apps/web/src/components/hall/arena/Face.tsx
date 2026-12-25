import type { BossFight } from "@nocturne/shared";
import { BEASTS, beastOf } from "../../realm/spells/bosses";
import type { G } from "../../realm/sanctuary/pen";
import { Drawing } from "../Drawing";
import { DENS } from "./dens";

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

export default function Face({ boss, hp }: { boss: BossFight; hp: number }) {
  return <Drawing name={`face:${boss.id}`} id={`${boss.stat}${hp.toFixed(2)}${boss.enraged}`} box={[0, 0, 300, 300]} draw={(g) => head(g, boss, hp)} />;
}

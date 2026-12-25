import type { RpgRank, RpgStat, XpChange } from "@nocturne/shared";
import { sound } from "../../../lib/sound";
import { withTransition } from "../../../lib/transition";
import { emitXp } from "../../../lib/xp";
import { tell } from "../moments";
import { burnEdge } from "./bosses/breath";
import { BEASTS, H, W, type BeastId, type Mood } from "./bosses/index";
import { uncast } from "./cast";
import { gaugeSpot } from "./place";
import { throwSpell } from "./Spells";

/**
 * Every scene without waiting for it, in the console of a development build only:
 *
 *   __spells.cast("arcana", 1)            __spells.undo("forge")
 *   __spells.essence(25, "vitality")      __spells.level(7)       __spells.rank("Nightblade")
 *   __spells.beast("hydra", { hp: 0.3, rage: 1, strike: 0.8 })    // one pose, over the page; click to close
 *   __spells.focus(20)                    // a session of so many minutes that ends in 20 seconds, over the page
 *   __spells.pass("server")               __spells.sound("slain")
 *
 * A blow and a death are played by the real page: tick a step on /bosses.
 */
export function expose() {
  const middle = { x: innerWidth / 2, y: innerHeight / 2 };
  const over = (width: number) => {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;z-index:70;display:grid;place-items:center;background:rgb(14 14 16 / .94)";
    const inner = document.createElement("div");
    inner.style.width = `min(${width}px, 96vw)`;
    box.append(inner);
    document.body.append(box);
    return { box, inner };
  };
  const change = (delta: number, more: Partial<XpChange> = {}, level = 3): XpChange => ({
    profile: { rank: more.newRank ?? "Neophyte", level, essence: 40, nextLevelEssence: 400, streakDays: 1, stats: { arcana: 2600, forge: 5800, dominion: 1400, vitality: 4200 } } as XpChange["profile"],
    deltaXp: delta,
    leveledUp: false,
    previousRank: "Neophyte",
    newRank: "Neophyte",
    ...more,
  });
  const forget = () => ["level", "ranks"].forEach((k) => localStorage.removeItem(`nocturne.told.${k}`));
  const api = {
    cast: (stat: RpgStat = "arcana", power = 0.5) => void throwSpell(stat, middle, power, null),
    undo: (stat: RpgStat = "arcana") => uncast(stat, middle, gaugeSpot()),
    essence: (delta = 25, stat: RpgStat = "arcana") => emitXp(change(delta, { stat })),
    level: (n = 7) => (forget(), emitXp(change(25, { stat: "arcana", leveledUp: true }, n))),
    rank: (r: RpgRank) => (forget(), emitXp(change(25, { stat: "arcana", leveledUp: true, newRank: r, previousRank: "Watcher" }, 10))),
    beasts: Object.keys(BEASTS),
    beast(id: BeastId = "wyvern", mood: Partial<Mood> = {}) {
      const { box, inner } = over(900);
      const c = document.createElement("canvas");
      c.width = W * 2;
      c.height = (H + 20) * 2;
      c.style.width = "100%";
      inner.append(c);
      const g = c.getContext("2d")!;
      g.setTransform(-2, 0, 0, 2, W * 2, 24);
      BEASTS[id].draw(g, { t: 0.6, hp: 1, rage: 0, recoil: 0, strike: 0, ...mood });
      box.onclick = () => box.remove();
    },
    burn: () => burnEdge("fire", ((t0) => () => (performance.now() - t0 < 1500 ? { x: middle.x, y: middle.y, h: 16 } : null))(performance.now())),
    async focus(seconds = 20, minutes = 25) {
      const [{ createRoot }, { createElement }, { Vigil }] = await Promise.all([import("react-dom/client"), import("react"), import("./vigil/Vigil")]);
      const { box, inner } = over(620);
      const root = createRoot(inner);
      root.render(createElement(Vigil, { state: { kind: "running", id: "try", minutes, endsAt: new Date(Date.now() + seconds * 1000).toISOString() } }));
      const id = setTimeout(() => {
        root.render(createElement(Vigil, { state: { kind: "over", id: "try", minutes } }));
        sound.play("snuff");
      }, seconds * 1000);
      box.onclick = () => (clearTimeout(id), root.unmount(), box.remove());
    },
    pass: (space = "today") => withTransition(() => undefined, space),
    sound: sound.play,
    sounds: sound.names,
    tell,
  };
  (window as unknown as { __spells?: typeof api }).__spells = api;
}

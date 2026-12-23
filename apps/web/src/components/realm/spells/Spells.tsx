import type { RpgStat } from "@nocturne/shared";
import { useEffect } from "react";
import { sound, type SoundName } from "../../../lib/sound";
import { center, hear, type Spot } from "../moments";
import { cast, uncast, type Cast } from "./cast";
import { gauge, gaugeSpot, lastPlace, takePrey } from "./place";

const VOICE: Record<RpgStat, SoundName> = { arcana: "rune", forge: "anvil", dominion: "stone", vitality: "drop" };
/** 5 essence is a spark, 25 an honest spell, 60 the whole of it. */
export const powerOf = (delta: number) => Math.min(1, Math.max(0, (Math.abs(delta) - 4) / 56));

/** What takes the blow gives a little, once. */
function flinch(el: Element | null, power: number) {
  el?.animate?.([{ transform: "none" }, { transform: `scale(${1 + 0.1 + 0.16 * power})`, offset: 0.3 }, { transform: "scale(.97)", offset: 0.65 }, { transform: "none" }], { duration: 380, easing: "ease-out" });
}

let flying = 0;
/** Casts a stat's spell from a place. Three at once at most: the next ones are only sparks that fly. */
export function throwSpell(stat: RpgStat, from: Spot, power: number, prey: (() => Spot | null) | null = takePrey()): Cast {
  const target = prey ? null : gauge();
  let last = gaugeSpot();
  const c: Cast = {
    stat,
    from,
    power,
    light: flying >= 3,
    to: () => {
      const p = prey ? prey() : target?.isConnected ? center(target) : null;
      return (last = p ?? last);
    },
    hit: () => target && flinch(target, c.power),
  };
  if (flying >= 7) return c;
  flying++;
  setTimeout(() => flying--, 900);
  cast(c);
  if (!c.light) setTimeout(() => sound.play(VOICE[stat]), stat === "vitality" ? 90 : stat === "forge" ? 160 : 40);
  return c;
}

/**
 * Hears a seal, casts the spell of its stat. The seal is known before the server has answered: the
 * spell starts at once, and learns how strong it is while it forms. Where only the answer says which
 * stat it was (a deadline, a card), it waits for it: a few hundredths of a second.
 */
export function Spells() {
  useEffect(() => {
    let waiting: { at: Spot; when: number; stat?: RpgStat; spell?: Cast }[] = [];
    return hear((m) => {
      const now = performance.now();
      // A spell already thrown waits longer for its answer: a slow server must not make it fly twice.
      waiting = waiting.filter((w) => now - w.when < (w.spell ? 8000 : 2500));
      if (m.kind === "stamp") {
        const at = m.at ?? lastPlace();
        if (m.undone) return void (uncast(m.stat, at, gaugeSpot()), takePrey());
        waiting.push({ at, when: now, stat: m.stat, spell: m.stat && throwSpell(m.stat, at, 0.35) });
      } else if (m.kind === "essence" && m.delta > 0) {
        const i = waiting.findIndex((w) => !w.stat || w.stat === m.stat);
        const w = i >= 0 ? waiting.splice(i, 1)[0]! : null;
        if (w?.spell) w.spell.power = powerOf(m.delta);
        else throwSpell(m.stat, w?.at ?? lastPlace(), powerOf(m.delta));
      }
    });
  }, []);
  return null;
}

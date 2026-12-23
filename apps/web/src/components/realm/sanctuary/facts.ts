import type { MessageKey } from "../../../i18n";
import { moonIllumination } from "../../../lib/moon";
import type { Sky } from "./season";
import type { Citadel } from "./state";
import type { RoomId } from "./world";

/** The state of a room in words: what the list says, and what a screen reader hears on arriving. */
type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

export const shut = (s: Citadel, id: RoomId) => s[id].state === "sealed" || s[id].state === "mute";
const daysText = (t: T, e: { title: string; days: number }) => (e.days <= 0 ? t("sanctuary.is.examToday", { name: e.title }) : t("sanctuary.is.exam", { name: e.title, n: e.days }));

export function facts(s: Citadel, id: RoomId, sky: Sky, t: T): string[] {
  const out: string[] = [];
  const say = (when: unknown, key: MessageKey, vars?: Record<string, string | number>) => void (when && out.push(t(key, vars)));
  if (s[id].state === "mute") return [t("sanctuary.is.mute")];
  if (s[id].state === "sealed") return [t(`sanctuary.shut.${id}`)];
  switch (id) {
    case "hall":
      say(s.hall.focus, "sanctuary.is.focus");
      say(s.hall.open, "sanctuary.is.contracts", { n: s.hall.open });
      say(s.hall.done, "sanctuary.is.contractsDone", { n: s.hall.done });
      say(!s.hall.open && !s.hall.done, "sanctuary.is.contractsNone");
      break;
    case "library":
      if (s.library.exam) out.push(daysText(t, s.library.exam));
      say(s.library.due, "sanctuary.is.due", { n: s.library.due });
      say(!s.library.due, "sanctuary.is.dueNone");
      say(s.library.shelves.length, "sanctuary.is.units", { n: s.library.shelves.length });
      say(s.library.inbox, "sanctuary.is.inbox", { n: s.library.inbox });
      break;
    case "forge": {
      const dirty = s.forge.blades.filter((b) => b.dirty).length;
      say(s.forge.broken, "sanctuary.is.failed", { name: s.forge.broken ?? "" });
      say(s.forge.busy, "sanctuary.is.building", { name: s.forge.busy?.name ?? "" });
      say(true, "sanctuary.is.repos", { n: s.forge.blades.length });
      say(dirty, "sanctuary.is.dirty", { n: dirty });
      say(s.forge.commits, "sanctuary.is.commits", { n: s.forge.commits });
      say(!s.forge.commits, "sanctuary.is.commitsNone");
      break;
    }
    case "tower":
      for (const name of s.tower.down.slice(0, 2)) say(true, "sanctuary.is.down", { name });
      say(s.tower.alerts, "sanctuary.is.alerts", { n: s.tower.alerts });
      say(s.tower.lamps.length, "sanctuary.is.lamps", { n: s.tower.lamps.filter((l) => l.on).length, m: s.tower.lamps.length });
      say(s.tower.temp !== null, "sanctuary.is.temp", { n: Math.round(s.tower.temp ?? 0) });
      break;
    case "treasury": {
      const over = s.treasury.chests.filter((c) => c.over).length;
      say(over, "sanctuary.is.over", { n: over });
      say(s.treasury.chests.length, "sanctuary.is.chests", { n: s.treasury.chests.length });
      say(!s.treasury.chests.length, "sanctuary.is.noChests");
      break;
    }
    case "garden": {
      const p = s.garden.plants;
      say(!p.length, "sanctuary.is.noPlants");
      say(p.length, "sanctuary.is.plants", { n: p.length });
      say(p.length, "sanctuary.is.watered", { n: p.filter((q) => q.today).length });
      const best = Math.max(0, ...p.map((q) => q.streak));
      say(best > 1, "sanctuary.is.best", { n: best });
      break;
    }
    case "laboratory":
      say(s.laboratory.training, "sanctuary.is.training", { name: s.laboratory.training?.name ?? "", n: Math.round((s.laboratory.training?.progress ?? 0) * 100) });
      say(s.laboratory.brains, "sanctuary.is.brains", { n: s.laboratory.brains });
      say(!s.laboratory.brains && !s.laboratory.training, "sanctuary.is.noBrains");
      break;
    case "scriptorium": {
      const l = s.scriptorium.languages;
      const words = l.reduce((n, q) => n + q.due, 0);
      say(!l.length && s.scriptorium.wpm === null, "sanctuary.is.noLangs");
      say(l.length, "sanctuary.is.langs", { n: l.length });
      say(words, "sanctuary.is.langDue", { n: words });
      say(s.scriptorium.wpm !== null, "sanctuary.is.wpm", { n: Math.round(s.scriptorium.wpm ?? 0) });
      break;
    }
    case "crypt":
      say(s.crypt.foe, "sanctuary.is.foe", { name: s.crypt.foe?.title ?? "", n: Math.round((s.crypt.foe?.hp ?? 0) * 100), m: s.crypt.foe?.left ?? 0 });
      say(!s.crypt.foe, "sanctuary.is.noFoe");
      say(s.crypt.slain.length, "sanctuary.is.slain", { n: s.crypt.slain.length });
      say(s.crypt.relics.length, "sanctuary.is.relics", { n: s.crypt.relics.length });
      break;
    case "dungeon":
      say(s.dungeon.total, "sanctuary.is.pot", { n: s.dungeon.today, m: s.dungeon.total });
      say(!s.dungeon.total, "sanctuary.is.potNone");
      break;
    case "roof":
      say(true, "sanctuary.is.moon", { n: Math.round(moonIllumination(sky.phase) * 100) });
      break;
  }
  return out;
}
/** Something here should not wait: a dot on the map. */
export const calls = (s: Citadel, id: RoomId) =>
  (id === "tower" && s.tower.down.length + s.tower.alerts > 0) ||
  (id === "forge" && !!s.forge.broken) ||
  (id === "library" && !!s.library.exam && s.library.exam.days <= 1) ||
  (id === "treasury" && s.treasury.chests.some((c) => c.over)) ||
  (id === "crypt" && !!s.crypt.foe?.enraged);

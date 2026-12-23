import type { SoulId } from "./lives";
import type { Sky } from "./season";
import type { Citadel } from "./state";

/**
 * What they say. A line is chosen by what is true now, the most pressing first; then the others; then
 * small talk. The words are in i18n/modules/sanctuary.ts, one key for several ways of saying it.
 */
export interface Topic {
  /** sanctuary.say.<key> */
  key: string;
  n?: number;
  name?: string;
}
/** Everything a soul may say, the urgent first. The last one is always small talk. */
export function topics(id: SoulId, s: Citadel, sky: Sky): Topic[] {
  const out: Topic[] = [];
  const say = (when: unknown, key: string, n?: number, name?: string) => when && out.push({ key: `${id}.${key}`, n, name });
  const shut = (r: keyof Pick<Citadel, "library" | "forge" | "tower" | "treasury" | "garden" | "laboratory" | "scriptorium" | "crypt" | "dungeon">) => s[r].state === "sealed" || s[r].state === "mute";
  switch (id) {
    case "steward":
      say(s.hall.focus, "focus");
      say(s.hall.open, "open", s.hall.open);
      say(!s.hall.open && s.hall.done, "done", s.hall.done);
      say(s.hall.state === "bare", "none");
      say(s.streak >= 3, "streak", s.streak);
      say(sky.feast === "yule", "yule");
      say(sky.feast === "hallows", "hallows");
      break;
    case "librarian":
      if (shut("library")) return [{ key: "librarian.sealed" }];
      say(s.library.exam && s.library.exam.days <= 0, "examToday", undefined, s.library.exam?.title);
      say(s.library.exam && s.library.exam.days > 0 && s.library.exam.days <= 14, "exam", s.library.exam?.days, s.library.exam?.title);
      say(s.library.due, "due", s.library.due);
      say(!s.library.due && s.library.shelves.length, "clear");
      say(s.library.inbox, "inbox", s.library.inbox);
      break;
    case "smith":
      if (shut("forge")) return [{ key: "smith.sealed" }];
      say(s.forge.broken, "broken", undefined, s.forge.broken ?? "");
      say(s.forge.busy, s.forge.busy?.what === "run" ? "run" : "build", undefined, s.forge.busy?.name);
      say(s.forge.blades.some((b) => b.dirty), "dirty", s.forge.blades.filter((b) => b.dirty).length, s.forge.blades.find((b) => b.dirty)?.name);
      say(s.forge.blades.some((b) => b.ahead), "ahead", undefined, s.forge.blades.find((b) => b.ahead)?.name);
      say(s.forge.commits, "commits", s.forge.commits);
      say(!s.forge.commits, "cold");
      break;
    case "watchman":
      if (shut("tower")) return [{ key: "watchman.sealed" }];
      say(s.tower.down.length, "down", s.tower.down.length, s.tower.down[0]);
      say(!s.tower.down.length && s.tower.alerts, "alert", s.tower.alerts);
      say((s.tower.temp ?? 0) >= 75, "hot", Math.round(s.tower.temp ?? 0));
      say(!s.tower.down.length && !s.tower.alerts && s.tower.lamps.some((l) => l.on), "fine", s.tower.lamps.filter((l) => l.on).length);
      break;
    case "treasurer": {
      if (shut("treasury")) return [{ key: "treasurer.sealed" }];
      const over = s.treasury.chests.filter((c) => c.over);
      say(over.length, "over", over.length, over[0]?.name);
      const low = s.treasury.chests.find((c) => !c.over && c.part < 0.25);
      say(low, "low", undefined, low?.name);
      say(s.treasury.days !== null, "days", s.treasury.days ?? 0);
      say(s.treasury.chests.length && !over.length && !low, "fine");
      break;
    }
    case "gardener": {
      const p = s.garden.plants;
      const dead = p.find((q) => q.dry > 0.6);
      const dry = p.find((q) => q.dry > 0.05 && q.dry <= 0.6);
      const waits = p.filter((q) => !q.today);
      const best = [...p].sort((a, b) => b.streak - a.streak)[0];
      say(!p.length, "none");
      say(dry, "dry", undefined, dry?.name);
      say(waits.length, "waits", waits.length, waits[0]?.name);
      say(p.length && !waits.length, "all");
      say(best && best.streak >= 5, "best", best?.streak, best?.name);
      say(dead, "dead", undefined, dead?.name);
      break;
    }
    case "alchemist":
      if (shut("laboratory")) return [{ key: "alchemist.sealed" }];
      say(s.laboratory.training, "training", Math.round((s.laboratory.training?.progress ?? 0) * 100), s.laboratory.training?.name);
      say(s.laboratory.brains, "brains", s.laboratory.brains);
      say(!s.laboratory.brains && !s.laboratory.training, "none");
      say(s.laboratory.records, "records", s.laboratory.records);
      break;
    case "scribe": {
      if (shut("scriptorium")) return [{ key: "scribe.sealed" }];
      const l = s.scriptorium.languages.find((q) => q.due);
      say(l, "due", l?.due, l?.name);
      say(!l && s.scriptorium.languages.some((q) => q.done), "done");
      say(s.scriptorium.runs, "runs", s.scriptorium.runs);
      say(s.scriptorium.wpm, "wpm", Math.round(s.scriptorium.wpm ?? 0));
      say(s.scriptorium.state === "bare", "none");
      break;
    }
    case "keeper": {
      const f = s.crypt.foe;
      say(f?.enraged, "rage", f?.left, f?.title);
      say(f && !f.enraged, "foe", f?.left, f?.title);
      say(!f, "none");
      say(s.crypt.slain.length, "slain", s.crypt.slain.length, s.crypt.slain[0]?.title);
      say(s.crypt.relics.length, "relics", s.crypt.relics.length);
      break;
    }
    case "jailer":
      if (shut("dungeon")) return [{ key: "jailer.sealed" }];
      say(s.dungeon.inside, "inside", s.dungeon.inside);
      say(s.dungeon.today, "today", s.dungeon.today);
      say(!s.dungeon.today, "calm");
      break;
    case "stargazer":
      say(sky.day > 0.6, "day");
      say(sky.day <= 0.6 && sky.moon < 0.12, "new");
      say(sky.day <= 0.6 && sky.moon > 0.9, "full");
      say(sky.day <= 0.6 && sky.moon >= 0.12 && sky.moon <= 0.9, "moon");
      say(sky.weather === "flakes" || sky.weather === "rain" || sky.weather === "leaves", sky.weather);
      break;
  }
  out.push({ key: `${id}.idle` });
  return out;
}

/** Remembers what each has already told, so that asking twice gets something else. */
export class Memory {
  private told = new Map<string, number>();
  private k = 0;
  /** The next thing `id` has to say. */
  next(id: SoulId, list: Topic[]): Topic {
    const i = this.told.get(id) ?? 0;
    this.told.set(id, i + 1);
    return i < list.length ? list[i]! : list[(i * 7 + 3) % list.length]!;
  }
  /** One way among several, never twice the same in a row. */
  pick(raw: string): string {
    const v = raw.split("\n");
    return v[(this.k = this.k + 1 + Math.floor(Math.random() * Math.max(1, v.length - 1))) % v.length]!;
  }
}

const WORDS = {
  fr: ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"],
  en: ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen"],
};
/**
 * Fills a line: {name}, {n} digits, {w} the number in words, {W} with a capital, {f} and {F} the same in the
 * feminine, {s|carte|cartes} one form or the other.
 */
export function fillLine(line: string, t: { n?: number; name?: string }, lang: "fr" | "en"): string {
  const n = t.n ?? 0;
  const many = lang === "fr" ? n >= 2 : n !== 1;
  const word = (fem: boolean) => (n === 1 && fem && lang === "fr" ? "une" : WORDS[lang][n] ?? String(n));
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return line
    .replace(/\{s\|([^|}]*)\|([^}]*)\}/g, (_, a: string, b: string) => (many ? b : a))
    .replace(/\{(\w+)\}/g, (all, k: string) => (k === "n" ? String(n) : k === "name" ? (t.name ?? "") : k === "w" ? word(false) : k === "W" ? cap(word(false)) : k === "f" ? word(true) : k === "F" ? cap(word(true)) : all));
}

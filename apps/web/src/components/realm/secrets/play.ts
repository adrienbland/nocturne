import { translate, type MessageKey } from "../../../i18n";
import { getPrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { life } from "../alive";
import { tell } from "../moments";
import type { CommandId } from "./commands";
import * as fx from "./effects";
import * as nx from "./nights";
import { moonPhase } from "../../../lib/moon";
import { api } from "../../../lib/api";
import { clearStage, takeStage } from "./gate";
import { show, shown } from "./overlays";
import { wearTheme } from "./sweep";
import "./secrets.css";
import { hush, whisper } from "./whisper";
import { queryClient } from "../../../lib/queries";
import type { ArcadeState, Container, Reliquary } from "@nocturne/shared";
import { eclipseNow, isEquinox } from "./hours";

/** Tells the app; the server keeps the date of the first time (Secrets.tsx posts it). */
export const found = (id: string) => tell({ kind: "secret", id });
const say = (key: MessageKey, vars?: Record<string, string | number>, high = false) => whisper(translate(key, vars), { high: high && life() > 0 });

/** An effect alone on the stage, ended by the next one or by Escape. */
function act(effect: fx.Effect, ms = 3000) {
  if (life() === 0) return;
  // Stopped first: the stage holds one thing at a time.
  let stop: () => void = () => undefined;
  takeStage(() => stop(), ms);
  stop = effect();
}
/** A relic of the cabinet that rises at the foot of the window, then goes back down. */
function prop(art: string, ms = 2900) {
  show({ kind: "prop", art });
  takeStage(() => shown()?.kind === "prop" && show(null), ms);
}

/** The page seen in a glass: a picture of it turns over, stays a moment, and turns back. */
function mirror() {
  if (!document.startViewTransition || life() === 0) return;
  const root = document.documentElement;
  root.classList.remove("vt");
  root.classList.add("vt-mirror");
  const vt = document.startViewTransition(() => undefined);
  const over = () => root.classList.remove("vt-mirror");
  vt.ready.catch(() => undefined);
  vt.finished.then(over, over);
  takeStage(() => vt.skipTransition(), 2500);
}

const DO: Record<CommandId, () => void> = {
  "cmd.bloodmoon"() {
    const on = getPrefs().theme !== "bloodmoon";
    wearTheme(on ? "bloodmoon" : "nocturne");
    say(on ? "say.moonOn" : "say.moonOff");
  },
  "cmd.dracula": () => (act(fx.dracula), say("say.dracula")),
  "cmd.gambit": () => (act(fx.gambit), say("say.gambit")),
  "cmd.bat": () => (act(fx.bats), say("say.bat")),
  "cmd.coffin": () => (clearStage(), sound.play("stone"), show({ kind: "coffin" })),
  "cmd.candle"() {
    if (shown()?.kind === "candle") return blow();
    clearStage();
    show({ kind: "candle" });
    say("say.candle", undefined, innerWidth < 768);
  },
  "cmd.mirror": () => (mirror(), say("say.mirror")),
  "cmd.ash": () => (act(fx.ash), say("say.ash")),
  "cmd.howl": () => (act(fx.howl), say("say.howl", undefined, true)),
  "cmd.eclipse"() {
    const open = queryClient.getQueryData<Reliquary>(["realm"])?.themes.find((t) => t.id === "eclipse")?.open;
    if (open) wearTheme(getPrefs().theme === "eclipse" ? "nocturne" : "eclipse");
    else act(fx.eclipse, 2650);
    say("say.eclipse");
  },
};
export function runCommand(id: CommandId | null) {
  if (!id) return say("say.nothing");
  DO[id]();
  found(id);
}
export function blow() {
  sound.play("snuff");
  show(null);
  hush();
}

/** Words typed where nothing listens. */
export type WordId = "nosferatu" | "garlic" | "moon" | "rose" | "memento" | "lanterns" | "shadows" | "mate";
export const WORDS: Record<string, WordId> = {
  lanternes: "lanterns", lanterns: "lanterns", debout: "shadows", rise: "shadows", mat: "mate", checkmate: "mate",
  nosferatu: "nosferatu", orlok: "nosferatu", aioli: "garlic", allium: "garlic", lune: "moon", moon: "moon", rose: "rose", memento: "memento", vanitas: "memento" };
export function speak(word: WordId) {
  if (word === "moon") show({ kind: "night" });
  else if (word === "nosferatu") (act(fx.nosferatu), say("say.nosferatu"));
  else if (word === "garlic") (act(fx.garlic), say("say.garlic"));
  else if (word === "rose") (act(fx.rose), say("say.rose", undefined, innerWidth < 768));
  else if (word === "lanterns") return void lanterns();
  else if (word === "shadows") return void shadows();
  else if (word === "mate") (act(nx.checkmate, 3100), say("say.mate", undefined, true));
  else {
    if (life()) prop("vanitas");
    const n = 23 - new Date().getHours();
    say(n > 0 ? "say.memento" : "say.mementoLast", { n });
  }
  found(`word.${word}`);
}
export function konami() {
  act(fx.roll);
  say("say.konami", undefined, true);
  found("konami");
}

/** The server as it is now: one light for each container that runs. Read, never touched. */
async function lanterns() {
  let list: Container[];
  try {
    list = await queryClient.fetchQuery({ queryKey: ["containers"], queryFn: () => api<Container[]>("/api/server/containers"), staleTime: 30_000, retry: false });
  } catch {
    return say("say.lanternsNone");
  }
  const all = list.map((c) => ({ name: c.name, on: c.state === "running" })).sort((a, b) => Number(b.on) - Number(a.on));
  const out = all.filter((c) => !c.on).length;
  if (!all.length) return say("say.lanternsNone");
  act(nx.skyLanterns(all), nx.LANTERNS_MS);
  say(out ? "say.lanternsOut" : "say.lanterns", { n: all.length - out, o: out });
  found("word.lanterns");
}
/** Those of the gates already opened get up. */
async function shadows() {
  try {
    const [state, men] = await Promise.all([queryClient.fetchQuery({ queryKey: ["arcade"], queryFn: () => api<ArcadeState>("/api/arcade"), staleTime: 60_000 }), import("../../games/swordsman")]);
    const n = state.gates.filter((g) => g.plays > 0).length;
    if (!n) return say("say.shadowsNone");
    act(nx.shadows(n, men), nx.SHADOWS_MS);
    say("say.shadows", { n }, true);
    found("word.shadows");
  } catch {
    say("say.nothing");
  }
}

/* ── The hand ── */

export function drawn(x: number, y: number, r: number, from: number, way: 1 | -1) {
  act(nx.enso(x, y, r, from, way), 3200);
  say("say.enso");
  found("gesture.enso");
}
export function heldBreath(x: number, y: number) {
  act(nx.breath(x, y), 1900);
  say("say.breath");
  found("gesture.breath");
}
export function wokeThem() {
  act(nx.shaken, 2900);
  navigator.vibrate?.([40, 60, 90]);
  say("say.shake");
  found("gesture.shake");
}

/* ── The hours, and the machine; each says how long it lasts ── */

export function nobodyUp() {
  act(nx.eyes, 4200);
  say("say.wolf");
  found("hour.wolf");
  return 4200;
}
export function elite() {
  act(nx.leet);
  say("say.leet");
  found("hour.leet");
  return 3000;
}
export function risen() {
  act(nx.moonrise(moonPhase()), nx.MOONRISE_MS);
  say("say.moonrise", undefined, true);
  found("sky.moonrise");
  return nx.MOONRISE_MS;
}
export function hot(n: number) {
  act(nx.heat);
  say("say.heat", { n }, true);
  found("state.heat");
  return 3000;
}

/* ── The days ── */

export type DayId = "christmas" | "newyear" | "halloween" | "friday13" | "fullmoon" | "birthday" | "leap" | "solstice" | "walpurgis" | "dracula" | "equinox" | "perseids" | "eclipse" | "pi";
const BORN = 2026;
/** What today is, the rarest first; the full moon only counts once the evening has come. */
export function dayOf(d: Date, phase: number): DayId | null {
  const [m, n] = [d.getMonth() + 1, d.getDate()];
  // Only looked for around the full moon: it takes some reckoning.
  if (Math.abs(phase - 0.5) < 0.02 && eclipseNow(d)) return "eclipse";
  if (m === 2 && n === 29) return "leap";
  if (m === 12 && n === 11 && d.getFullYear() > BORN) return "birthday";
  if (m === 12 && (n === 24 ? d.getHours() >= 18 : n === 25)) return "christmas";
  if ((m === 12 && n === 31) || (m === 1 && n === 1)) return "newyear";
  if (m === 10 && n === 31) return "halloween";
  if (m === 4 && n === 30) return "walpurgis";
  if (m === 5 && n === 26) return "dracula";
  if (m === 12 && n === 21) return "solstice";
  if (n === 13 && d.getDay() === 5) return "friday13";
  if (m === 3 && n === 14) return "pi";
  if (m === 8 && ((n === 12 && d.getHours() >= 21) || (n === 13 && (d.getHours() < 5 || d.getHours() >= 21)))) return "perseids";
  if (isEquinox(d)) return "equinox";
  // The night the moon is at its fullest, half a day on each side.
  if (Math.abs(phase - 0.5) < 0.5 / 29.53 && (d.getHours() >= 18 || d.getHours() < 6)) return "fullmoon";
  return null;
}
const ON_DAY: Record<DayId, () => void> = {
  christmas: () => act(fx.flurry),
  newyear: () => act(fx.fireworks),
  halloween: () => act(fx.bats),
  friday13: () => act(fx.cat),
  fullmoon: () => act(fx.howl),
  birthday: () => prop("candelabra"),
  leap: () => prop("calendar-leaf"),
  solstice: () => act(fx.eclipse, 2650),
  walpurgis: () => act(fx.witch),
  dracula: () => act(fx.dracula),
  equinox: () => act(nx.equinox, 3600),
  perseids: () => act(nx.perseids, nx.PERSEIDS_MS),
  eclipse: () => act(nx.redMoon, nx.RED_MOON_MS),
  pi: () => act(nx.circle, 3600),
};
export function celebrate(day: DayId, now = new Date()) {
  ON_DAY[day]();
  const n = now.getFullYear() - BORN;
  if (day === "birthday") say(n === 1 ? "day.birthday1" : "day.birthday", { n });
  else say(`day.${day}`, undefined, day === "friday13" || day === "fullmoon");
  found(`day.${day}`);
}

/** Midnight: the clock, and a line to think about. */
export function strike(quote: { text: string; by?: string }) {
  sound.play("snuff");
  prop("midnight-clock");
  whisper(quote.text, { by: quote.by });
  found("midnight");
}

/** Escape: everything ends. True when something was there. */
export function endAll(): boolean {
  const o = shown();
  if (o?.kind === "candle") return blow(), true;
  if (o && o.kind !== "night") return clearStage(), show(null), true;
  return clearStage();
}

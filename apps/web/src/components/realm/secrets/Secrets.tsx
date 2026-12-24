import { lazy, Suspense, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { translate } from "../../../i18n";
import { moonPhase } from "../../../lib/moon";
import { getPrefs, usePrefs } from "../../../lib/prefs";
import { life, onceToday, typing, useLife } from "../alive";
import { hear } from "../moments";
import { Found } from "./Found";
import { hands } from "./hands";
import { hours, tooHot } from "./hours";
import { whenFree } from "./gate";
import { Candle, Coffin, Whisper } from "./Layers";
import { show, useShown } from "./overlays";
import { celebrate, dayOf, endAll, found, konami, speak, strike, WORDS } from "./play";
import { refreshReliquary, tellSecret } from "./queries";
import { quoteOf } from "./quotes";
import { keepTab } from "./tab";
import { trail } from "./trail";
import { hush, whisper } from "./whisper";

const Observatory = lazy(() => import("../moon/Observatory").then((m) => ({ default: m.Observatory })));
const Prop = lazy(() => import("./Prop").then((m) => ({ default: m.Prop })));

/** Everything hidden, mounted once by Realm.tsx: it listens, and draws nothing until it is found. */
export function Secrets() {
  const shown = useShown();
  const alive = useLife();
  const { theme } = usePrefs();
  const [loc] = useLocation();
  const path = useRef(loc);
  path.current = loc;

  useEffect(keepTab, []);
  useEffect(() => (alive && theme === "bloodmoon" && matchMedia("(pointer: fine)").matches ? trail() : undefined), [alive, theme]);
  useEffect(() => {
    const ends = [hear((m) => m.kind === "secret" && remember(m.id)), listen(() => path.current), watchTheSky(), underTheFloor(), hands(), hours()];
    return () => ends.forEach((f) => f());
  }, []);
  // Gone down to the server: its pulse is known a few seconds later.
  const below = loc.startsWith("/server");
  useEffect(() => {
    if (!below) return;
    const id = setTimeout(tooHot, 5000);
    return () => clearTimeout(id);
  }, [below]);
  useEffect(() => {
    if (import.meta.env.DEV) void import("./dev").then((m) => m.expose());
  }, []);

  return (
    <>
      <Found />
      {shown?.kind === "candle" && <Candle />}
      {shown?.kind === "coffin" && <Coffin onOpen={() => show(null)} />}
      <Suspense fallback={null}>
        {shown?.kind === "prop" && <Prop art={shown.art} />}
        {shown?.kind === "night" && <Observatory onClose={() => show(null)} />}
      </Suspense>
      <Whisper />
    </>
  );
}

/** The server keeps the date of the first time; an id it does not know is nobody's secret. */
const told = new Map<string, number>();
function remember(id: string) {
  if (Date.now() - (told.get(id) ?? 0) < 5000) return;
  told.set(id, Date.now());
  tellSecret(id).then(
    (r) => void (r.first && refreshReliquary()),
    () => undefined,
  );
}

/* ── The keyboard, where nothing else listens to it ── */

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const LONGEST = Math.max(...Object.keys(WORDS).map((w) => w.length));
function listen(where: () => string) {
  let at = 0;
  let heard = "";
  let last = 0;
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      // A dialog closes first; the candle waits for the next one.
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
      hush();
      if (endAll()) e.preventDefault();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const el = e.target as Element | null;
    if (typing() || el?.closest?.("input, textarea, select, [contenteditable=true], .cm-editor, .xterm") || /^\/(typing|code\/)/.test(where()) || document.querySelector('[aria-modal="true"]')) return;
    at = e.key === KONAMI[at] || e.key.toLowerCase() === KONAMI[at] ? at + 1 : e.key === KONAMI[0] ? (at === 2 ? 2 : 1) : 0;
    if (at === KONAMI.length) return (at = 0), konami();
    if (e.key.length !== 1 || !/\p{L}/u.test(e.key)) return;
    if (e.timeStamp - last > 1600) heard = "";
    last = e.timeStamp;
    heard = (heard + e.key.toLowerCase()).slice(-LONGEST);
    const word = Object.keys(WORDS).find((w) => heard.endsWith(w));
    if (word) (heard = ""), speak(WORDS[word]!);
  };
  window.addEventListener("keydown", key);
  return () => window.removeEventListener("keydown", key);
}

/* ── The days, and midnight ── */

function watchTheSky() {
  let timer: ReturnType<typeof setTimeout>;
  // Nothing begins by itself when the app is asked to be still.
  const day = () => {
    const id = dayOf(new Date(), moonPhase());
    if (!id || life() === 0) return;
    whenFree(() => (life() && onceToday(`day.${id}`) ? (celebrate(id), 3400) : 0));
  };
  const midnight = () => {
    whenFree(() => {
      const d = new Date();
      // Said at midnight or not at all.
      if (d.getHours() || d.getMinutes() > 4 || !life() || !onceToday("midnight")) return 0;
      strike(quoteOf(getPrefs().lang, d));
      return 7000;
    });
    day();
  };
  const next = () => {
    const d = new Date();
    timer = setTimeout(() => (midnight(), next()), new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - d.getTime() + 40);
  };
  const now = new Date();
  if (now.getHours() === 0 && now.getMinutes() === 0) midnight();
  next();
  const first = setTimeout(day, 5000);
  // A tab left open for days: looked at again when it comes back, and on a full moon's evening.
  const back = () => !document.hidden && setTimeout(day, 1500);
  document.addEventListener("visibilitychange", back);
  return () => (clearTimeout(timer), clearTimeout(first), document.removeEventListener("visibilitychange", back));
}

/* ── The console ── */

const MOON = `
          _.._
        .' .-'\`
       /  /
       |  |
       \\  '.___.;
        '._  _.'
           \`\``;
let greeted = false;
function underTheFloor() {
  const name = getPrefs().lang === "fr" ? "frapper" : "knock";
  const knock = () => {
    found("console");
    const text = translate("say.console");
    whisper(text);
    return text;
  };
  const w = window as unknown as { nocturne?: Record<string, () => string> };
  w.nocturne = { frapper: knock, knock };
  if (!greeted) {
    greeted = true;
    console.log(`%c${MOON}\n%c${translate("say.floor")}\n%cnocturne.${name}()`, "color:#d7263d;font:12px/1.2 monospace", "font:italic 15px/1.8 Georgia,serif", "color:#d7263d;font:13px/1.8 monospace");
  }
  return () => void delete w.nocturne;
}

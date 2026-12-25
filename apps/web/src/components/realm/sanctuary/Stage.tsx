import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type PointerEvent as Press } from "react";
import { useLocation } from "wouter";
import { useT, type MessageKey } from "../../../i18n";
import { getPrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { setUi } from "../../../lib/ui";
import { useLife } from "../alive";
import { tell } from "../moments";
import type { Named } from "./art";
import { expose } from "./dev";
import { keep, kept } from "./dress";
import { Engine, type Dress, type Host } from "./engine";
import { calls, facts, shut } from "./facts";
import { Tool } from "./glyphs";
import type { SoulId } from "./lives";
import { DressPlate, Dial, Ledger } from "./Plates";
import type { Citadel } from "./state";
import { fillLine, Memory, topics } from "./talk";
import { ROOMS, type RoomId, type Thing } from "./world";
import "./sanctuary.css";

type Where = RoomId | "west" | "east" | "cell";
type Zoom = "near" | "far" | "all";
interface Said {
  text: string;
  /** Not a person: the house, a stone, the cat. */
  thing?: boolean;
}
/** Where one stood when the page was left, for the time of the visit. */
let left: { floor: string; x: number } | null = null;

const FIELD = "input, textarea, select, [contenteditable=true], .cm-editor, .xterm";
const HANDS: Record<string, "left" | "right" | "up" | "down" | "jump"> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  // By their place on the keyboard: WASD here is ZQSD there.
  KeyA: "left",
  KeyD: "right",
  KeyW: "up",
  KeyS: "down",
  Space: "jump",
};
const DIGITS: Record<string, RoomId> = Object.fromEntries(ROOMS.map((r) => [r.key === "-" ? "Minus" : `Digit${r.key}`, r.id]));

/** The scene: the canvas, and the words over it. Everything it does is also in the list under it. */
export function Stage({ citadel, engine: out, walk, onPlace, onBroken }: { citadel: Citadel; engine: MutableRefObject<Engine | null>; walk: MutableRefObject<(id: RoomId) => void>; onPlace?: (p: Where) => void; onBroken: () => void }) {
  const t = useT();
  const life = useLife();
  const [, navigate] = useLocation();
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [place, setPlace] = useState<Where>("hall");
  const tellPlace = useRef(onPlace);
  tellPlace.current = onPlace;
  useEffect(() => tellPlace.current?.(place), [place]);
  const [thing, setThing] = useState<Thing | null>(null);
  const [noticed, setNoticed] = useState(false);
  const [named, setNamed] = useState<Named | null>(null);
  const [who, setWho] = useState<SoulId | "cat" | null>(null);
  const [said, setSaid] = useState<Record<string, Said>>({});
  const [zoom, setZoom] = useState<Zoom>("near");
  const [plate, setPlate] = useState<"dress" | "dial" | "ledger" | null>(null);
  const [dress, setDress] = useState<Dress>(kept);
  const [walked, setWalked] = useState(() => kept().walked);
  const sent = useRef(false);
  const [heard, setHeard] = useState("");
  const [relics, setRelics] = useState<((id: string) => string) | null>(null);

  /* What the engine calls must always see the present. */
  const now = useRef({ citadel, t, life, plate, zoom, thing, who });
  now.current = { citadel, t, life, plate, zoom, thing, who };
  const memory = useRef(new Memory());
  const clocks = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const say = useCallback((id: string, text: string, isThing = false) => {
    clearTimeout(clocks.current.get(id));
    setSaid((all) => ({ ...all, [id]: { text, thing: isThing } }));
    clocks.current.set(
      id,
      setTimeout(() => setSaid(({ [id]: _, ...rest }) => rest), 2400 + text.length * 62),
    );
  }, []);
  const hush = useCallback((id: string) => (clearTimeout(clocks.current.get(id)), setSaid(({ [id]: _, ...rest }) => rest)), []);

  const change = useCallback((z: Zoom) => (setZoom(z), out.current?.setZoom(z)), [out]);

  /* ── The house ── */
  useLayoutEffect(() => {
    const pick = (key: string) => memory.current.pick(now.current.t(`sanctuary.${key}` as MessageKey));
    const count = { bell: 0, bellAt: 0, grave: 0 };
    const line = (id: SoulId) => {
      const { citadel: s } = now.current;
      const e = out.current!;
      const topic = memory.current.next(id, topics(id, s, e.sky));
      return fillLine(pick(`say.${topic.key}`), topic, getPrefs().lang);
    };
    const secret = (id: string) => tell({ kind: "secret", id: `sanctuary.${id}` });
    const host: Host = {
      place: (p) => p && setPlace(p),
      thing(q) {
        setThing(q);
        // The ledger closes when one walks away: no amount stays on a screen left alone.
        setPlate((p) => (p === "ledger" ? null : p));
      },
      named: setNamed,
      near: setWho,
      // From the plan, one comes closer at the end of the walk.
      arrived() {
        if (sent.current && now.current.zoom === "all" && now.current.life > 0) setTimeout(() => now.current.zoom === "all" && change("near"), 260);
      },
      speak(id, to) {
        const e = out.current!;
        const asleep = e.souls.find((o) => o.id === id)?.act === "sleep";
        const text = asleep ? pick("say.asleep") : line(id);
        say(id, text);
        if (to === "hero") return setHeard(`${now.current.t(`sanctuary.soul.${id}`)} : ${text}`);
        // Two bubbles side by side would cover each other: the answer takes the place of the question.
        setTimeout(() => out.current && (hush(id), say(to, pick(`say.reply.${to}`))), 1500 + text.length * 45);
      },
      cat(pets) {
        if (pets === 9) (say("cat", now.current.t("sanctuary.word.catLove"), true), secret("cat"));
        else say("cat", pick("word.catPurr"), true);
      },
      stared() {
        say("hero", now.current.t("sanctuary.word.painting"), true);
        secret("painting");
      },
      use(q) {
        const e = out.current!;
        if ("go" in q.deed) return navigate(q.deed.go);
        switch (q.deed.do) {
          case "focus":
            sound.play("hourglass");
            return setUi({ focus: true });
          case "ledger":
            if (shut(now.current.citadel, "treasury")) return navigate("/budget");
            sound.play("page");
            return setPlate((p) => (p === "ledger" ? null : "ledger"));
          case "bell": {
            e.ring();
            sound.play("anvil");
            const at = Date.now();
            count.bell = at - count.bellAt < 6000 ? count.bell + 1 : 1;
            count.bellAt = at;
            if (count.bell === 13) (say("hero", now.current.t("sanctuary.word.bell13"), true), secret("bell"));
            return;
          }
          case "book":
            if (e.open.cell) return;
            e.setCell(true);
            sound.play("stone");
            say("hero", now.current.t("sanctuary.word.book"), true);
            return secret("passage");
          case "painting":
            // Where time does not run, nobody can hold its gaze: looking is enough.
            if (now.current.life < 2) return host.stared();
            return say("hero", now.current.t("sanctuary.word.paintingLook"), true);
          case "sleeper":
            e.awake = Math.min(1, e.awake + 1);
            say("hero", pick("word.sleeper"), true);
            return secret("sleeper");
          case "grave":
            count.grave++;
            if (count.grave === 5) (say("hero", now.current.t("sanctuary.word.graveFound"), true), secret("grave"));
            else say("hero", pick("word.grave"), true);
            return;
          case "well": {
            const h = e.sky.hour;
            sound.play("drop");
            if (h >= 23.9 || h < 0.35) return say("hero", now.current.t("sanctuary.word.wellMidnight"), true), secret("moonwell");
            return say("hero", pick("word.well"), true);
          }
        }
      },
      broke(e) {
        console.error(e);
        onBroken();
      },
    };
    let e: Engine;
    try {
      e = new Engine(canvas.current!, host, now.current.citadel);
    } catch (err) {
      return host.broke(err);
    }
    out.current = e;
    e.dress = kept();
    e.life = now.current.life;
    const phone = matchMedia("(max-width: 767px)");
    const fit = () => {
      e.margin = phone.matches ? 104 : 72;
      const r = root.current!.getBoundingClientRect();
      e.resize(Math.round(r.width), Math.round(r.height));
    };
    // The first time, one comes in from the night; afterwards, one is where one was.
    if (left) e.put(left.floor, left.x);
    else if (e.life > 0) e.put("ground", -190);
    fit();
    if (!left && e.life > 0) e.go("hall", true);
    const size = new ResizeObserver(fit);
    size.observe(root.current!);
    const eye = new IntersectionObserver(([v]) => e.seen(v!.isIntersecting), { rootMargin: "40px" });
    eye.observe(root.current!);
    const tab = () => !document.hidden && e.wake();
    document.addEventListener("visibilitychange", tab);
    const undo = import.meta.env.DEV ? expose(e) : null;
    setEngine(e);
    void document.fonts?.ready.then(() => e.redraw());
    const all = clocks.current;
    return () => {
      if (e.cost.n || e.life === 0) left = { floor: e.hero.floor ?? "ground", x: e.hero.x };
      if (left?.floor === "gallery" && left.x > 1204) left.x = 1180; // the wall has closed since
      size.disconnect();
      eye.disconnect();
      document.removeEventListener("visibilitychange", tab);
      undo?.();
      all.forEach(clearTimeout);
      e.destroy();
      out.current = null;
    };
  }, []);

  useEffect(() => engine?.set(citadel), [engine, citadel]);
  useEffect(() => engine?.setLife(life), [engine, life]);
  useEffect(() => {
    if (!engine) return;
    engine.open.ledger = plate === "ledger";
    engine.redraw();
  }, [engine, plate, life]);
  // Without movement nothing follows by itself: new words are put in their place with one more picture.
  useEffect(() => {
    if (engine) engine.noticed = noticed;
    if (life < 2) engine?.redraw();
  }, [engine, life, zoom, thing, named, who, said, noticed]);
  const wear = (d: Dress) => {
    setDress(d);
    keep(d);
    if (!engine) return;
    engine.dress = d;
    engine.redraw();
  };
  // A secret keeps quiet: its word only comes to who stays a moment.
  useEffect(() => {
    setNoticed(false);
    if (!thing?.quiet) return;
    const id = setTimeout(() => setNoticed(true), 1500);
    return () => clearTimeout(id);
  }, [thing]);
  // The names of the relics come with their legends, only if there is one to name.
  const wantsTale = named?.say === "relic";
  useEffect(() => {
    if (wantsTale && !relics) void import("../secrets/tales").then((m) => setRelics(() => (id: string) => m.tale(id, getPrefs().lang).name));
  }, [wantsTale, relics]);
  // Arriving somewhere is said, once one has stopped crossing rooms.
  const sky = engine?.sky;
  const state = (id: Where) => (sky && id !== "west" && id !== "east" && id !== "cell" ? facts(citadel, id, sky, t) : []);
  useEffect(() => {
    const id = setTimeout(() => setHeard([t(`sanctuary.room.${place}`), ...state(place)].join(". ")), 900);
    return () => clearTimeout(id);
  }, [place]);

  /** The keys go to the scene, without the ring that Tab would show. */
  const hold = () => {
    root.current!.dataset.calm = "";
    root.current!.focus({ preventScroll: true });
  };
  // A word that had the keyboard may vanish when one walks away: the scene takes it back.
  const inner = useRef<Element | null>(null);
  useEffect(() => {
    if (!inner.current || inner.current.isConnected) return;
    inner.current = null;
    if (document.activeElement === document.body || document.activeElement === root.current) hold();
  });
  const go = (id: RoomId) => {
    setPlate(null);
    sent.current = now.current.zoom === "all";
    hold();
    engine?.go(id, true);
  };
  walk.current = (id) => (zoom === "all" && change("near"), go(id));

  /* ── The keyboard: when nothing else has it, or when it is on the scene ── */
  useEffect(() => {
    if (!engine) return;
    let afterG = 0;
    const mine = (e: KeyboardEvent) => {
      const el = e.target as Element | null;
      if (el?.closest?.(FIELD) || document.querySelector('[aria-modal="true"]')) return false;
      const inside = !!root.current?.contains(el);
      if (!inside && el !== document.body && el !== document.documentElement) return false;
      const r = root.current!.getBoundingClientRect();
      return inside || r.bottom > innerHeight * 0.4;
    };
    const down = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || !mine(e)) return;
      const button = (e.target as Element).closest("button, a");
      if (e.key.toLowerCase() === "g") return void (afterG = performance.now());
      if (performance.now() - afterG < 1200 && /^\p{L}$/u.test(e.key)) return;
      if (now.current.plate === "dial" && HANDS[e.code] !== undefined) return;
      const hand = HANDS[e.code];
      if (hand) {
        if (hand === "jump" && button) return;
        e.preventDefault();
        if (engine.life === 0) return void (hand !== "jump" && engine.nudge(hand === "left" ? -1 : hand === "right" ? 1 : 0, hand === "up" ? -1 : hand === "down" ? 1 : 0));
        engine.hands[hand] = true;
        if (now.current.zoom === "all") change("near");
        if (!e.repeat) (setWalked(true), keep({ walked: true }));
        return engine.wake();
      }
      if (e.repeat) return;
      const to = DIGITS[e.code];
      const key = e.key.toLowerCase();
      if (now.current.plate === "dial" && !to && key !== "r") return; // what it hides does not answer
      const run = to
        ? () => go(to)
        : e.code === "KeyE" || (e.key === "Enter" && !button)
          ? () => engine.act()
          : key === "t"
            ? () => engine.greet()
            : key === "m"
              ? () => change(now.current.zoom === "all" ? "near" : "all")
              : key === "r"
                ? () => setPlate((p) => (p === "dial" ? null : "dial"))
                : key === "+" || key === "="
                  ? () => change(now.current.zoom === "all" ? "far" : "near")
                  : null;
      if (!run || (to && e.shiftKey && !/\d/.test(e.key))) return;
      e.preventDefault();
      run();
    };
    const up = (e: KeyboardEvent) => {
      const hand = HANDS[e.code];
      if (hand) engine.hands[hand] = false;
    };
    const drop = () => Object.assign(engine.hands, { left: false, right: false, up: false, down: false, jump: false });
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", drop);
    return () => {
      drop();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", drop);
    };
  }, [engine]);

  /* ── The hand: a press goes there, a drag looks around ── */
  const drag = useRef<{ id: number; x: number; y: number; at: number; far: boolean } | null>(null);
  const last = useRef({ x: 0, y: 0, at: 0 });
  const spot = (e: Press) => {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const onDown = (e: Press) => {
    if (e.button || !engine) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, far: false };
    hold();
  };
  const onMove = (e: Press) => {
    engine?.wake(); // held after a while: a hand over it is enough
    const d = drag.current;
    if (!d || d.id !== e.pointerId) {
      if (e.pointerType === "mouse" && engine) canvas.current!.style.cursor = zoom !== "all" && engine.answers(...spot(e)) ? "pointer" : "";
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.far && Math.hypot(dx, dy) < 9) return;
    if (!d.far) canvas.current!.setPointerCapture(e.pointerId);
    d.far = true;
    engine?.look(dx, e.pointerType === "touch" ? 0 : dy);
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const onUp = (e: Press) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.far || d.id !== e.pointerId || !engine) return;
    const p = spot(e);
    const twice = e.timeStamp - last.current.at < 380 && Math.hypot(p[0] - last.current.x, p[1] - last.current.y) < 40;
    last.current = { x: p[0], y: p[1], at: e.timeStamp };
    sent.current = zoom === "all";
    engine.press(p[0], p[1], twice);
  };
  // A pinch on a trackpad comes as a wheel with Ctrl.
  useEffect(() => {
    const el = canvas.current!;
    let sum = 0;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      sum += e.deltaY;
      if (Math.abs(sum) < 40) return;
      const z = now.current.zoom;
      change(sum > 0 ? (z === "near" ? "far" : "all") : z === "all" ? "far" : "near");
      sum = 0;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);

  const words = zoom !== "all" && plate !== "dial";
  const about = state(place);
  const closed = place !== "west" && place !== "east" && place !== "cell" && shut(citadel, place);
  const label = (q: Thing): string =>
    t((q.id === "hourglass" && citadel.hall.focus ? "sanctuary.thing.hourglassOn" : q.id === "ledger" && plate === "ledger" ? "sanctuary.thing.ledgerOn" : `sanctuary.thing.${q.id}`) as MessageKey);
  const prompt = thing && (!thing.quiet || noticed) && !(plate === "ledger" && thing.id === "ledger") ? thing : null;
  const mouse = (e: { preventDefault(): void }) => e.preventDefault(); // the keys stay with the scene
  return (
    <div
      ref={root}
      tabIndex={0}
      onFocus={(e) => e.target !== e.currentTarget && (inner.current = e.target)}
      onBlur={(e) => e.target === e.currentTarget && delete e.currentTarget.dataset.calm}
      role="region"
      aria-label={t("sanctuary.scene", { place: t(`sanctuary.room.${place}`) })}
      className="sanct night relative w-full select-none overflow-hidden bg-[#0b0b0e] text-ivory-100 outline-none"
    >
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full touch-pan-y" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)} />
      <span className="sanct-top pointer-events-none absolute inset-x-0 top-0" aria-hidden="true" />

      <div className="sanct-title pointer-events-none absolute left-4 right-4 z-[1] md:left-10 md:right-auto md:max-w-[24rem]" key={place}>
        <p className="display text-[clamp(1.5rem,3vw,2.4rem)] leading-[1.02] text-ivory-50">{t(`sanctuary.room.${place}`)}</p>
        {about.length > 0 && <p className={`mt-1.5 text-[14px] leading-snug text-ivory-200 ${closed ? "" : "sanct-fades"}`}>{closed ? about[0] : about.slice(0, 3).join(", ")}</p>}
      </div>

      {/* The words of the scene. The engine moves them. */}
      <div className={`pointer-events-none absolute inset-0 z-[2] ${words ? "" : "hidden"}`}>
        {named && (
          <p ref={(el) => void (engine && (engine.anchors.named = el))} className="sanct-pin sanct-name" aria-hidden="true">
            <b>{named.say === "relic" ? (relics?.(named.name) ?? "") : named.name}</b>
            {named.say && <span>{t(`sanctuary.at.${named.say}` as MessageKey, { n: named.n ?? 0, m: named.m ?? 0 })}</span>}
          </p>
        )}
        {prompt && (
          <button ref={(el) => void (engine && (engine.anchors.thing = el))} onMouseDown={mouse} onClick={() => engine?.act()} className="sanct-pin sanct-do pointer-events-auto">
            <span className="kbd max-md:hidden">E</span>
            {label(prompt)}
          </button>
        )}
        {who && !said[who] && (
          <button ref={(el) => void (engine && (engine.anchors.who = el))} onMouseDown={mouse} onClick={() => engine?.greet()} className="sanct-pin sanct-do sanct-do-quiet pointer-events-auto">
            <span className="kbd max-md:hidden">{prompt ? "T" : "E"}</span>
            {t(who === "cat" ? "sanctuary.pet" : "sanctuary.talk")}
          </button>
        )}
        {Object.entries(said).map(([id, q]) => (
          <p key={id} ref={(el) => void (engine && (el ? engine.anchors.speech.set(id, el) : engine.anchors.speech.delete(id)))} className={`sanct-pin ${q.thing ? "sanct-tale" : "sanct-says"}`} aria-hidden="true" onClick={() => hush(id)}>
            {q.text}
          </p>
        ))}
      </div>

      {zoom === "all" && plate !== "dial" && (
        <div className="pointer-events-none absolute inset-0 z-[2]">
          {ROOMS.map((r) => (
            <button
              key={r.id}
              ref={(el) => void (engine && (el ? engine.anchors.labels.set(r.id, el) : engine.anchors.labels.delete(r.id)))}
              onMouseDown={mouse}
              onClick={() => go(r.id)}
              className={`sanct-pin sanct-sign pointer-events-auto ${shut(citadel, r.id) ? "text-ivory-400" : "text-ivory-50"}`}
            >
              {calls(citadel, r.id) && <i aria-hidden="true" />}
              {t(`sanctuary.room.${r.id}`)}
            </button>
          ))}
        </div>
      )}

      {!walked && zoom === "near" && !plate && (
        <p className="sanct-keys pointer-events-none absolute bottom-5 left-10 z-[2] hidden items-center gap-4 text-[13px] text-ivory-300 md:flex">
          {(
            [
              ["← →", "walk"],
              [t("sanctuary.help.space"), "jump"],
              ["E", "use"],
              ["1 … 0", "room"],
              ["M", "map"],
            ] as [string, "walk" | "jump" | "use" | "room" | "map"][]
          ).map(([k, v]) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className="kbd">{k}</span>
              {t(`sanctuary.help.${v}`)}
            </span>
          ))}
        </p>
      )}

      <div className="absolute bottom-3 right-3 z-[3] flex items-center gap-1 md:right-5">
        <Knob id="wheel" label={t("sanctuary.rooms")} hint="R" on={plate === "dial"} onClick={() => setPlate((p) => (p === "dial" ? null : "dial"))} />
        <Knob id="cloak" label={t("sanctuary.dress")} on={plate === "dress"} onClick={() => setPlate((p) => (p === "dress" ? null : "dress"))} />
        <Knob id="closer" label={t(zoom === "all" ? "sanctuary.near" : "sanctuary.closer")} disabled={zoom === "near"} onClick={() => change(zoom === "all" ? "far" : "near")} />
        <Knob id="further" label={t(zoom === "near" ? "sanctuary.further" : "sanctuary.map")} hint="M" disabled={zoom === "all"} onClick={() => change(zoom === "near" ? "far" : "all")} />
      </div>

      {plate === "dress" && <DressPlate dress={dress} rank={citadel.rank} onDress={wear} onClose={() => setPlate(null)} />}
      {plate === "dial" && sky && <Dial here={place === "west" || place === "east" || place === "cell" ? "hall" : place} citadel={citadel} sky={sky} onGo={go} onClose={() => (setPlate(null), hold())} />}
      {plate === "ledger" && <Ledger s={citadel.treasury} onPage={() => navigate("/budget")} onClose={() => setPlate(null)} />}
      <p className="sr-only" aria-live="polite">
        {heard}
        {prompt ? `. ${label(prompt)}` : ""}
      </p>
    </div>
  );
}

function Knob({ id, label, hint, on = false, disabled, onClick }: { id: "wheel" | "cloak" | "closer" | "further"; label: string; hint?: string; on?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button data-opens onMouseDown={(e) => e.preventDefault()} onClick={onClick} disabled={disabled} aria-pressed={id === "wheel" || id === "cloak" ? on : undefined} aria-label={label} title={hint ? `${label} (${hint})` : label} className={`sanct-knob ${on ? "sanct-knob-on" : ""}`}>
      <Tool id={id} />
    </button>
  );
}

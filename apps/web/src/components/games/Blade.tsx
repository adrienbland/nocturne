import type { RpgStat } from "@nocturne/shared";
import { useEffect, useRef, type PointerEvent } from "react";
import { useT } from "../../i18n";
import { useRpg } from "../../lib/queries";
import { life } from "../realm/alive";
import { clouds, dusk, grass, mist, moon, peaks, ruins, stars } from "./backdrop";
import { rng, type GameProps } from "./gates";
import { HERO, Swordsman, type Look, type StanceName } from "./swordsman";
import { kept, STEP, useKeys, useTable, wayOf, WAYS, wayTo, type Frame, type G, type Way } from "./table";
import { tune } from "./tunes";
import { sound } from "../../lib/sound";

/**
 * The blade: your shadow strikes from four sides, and your weakest stat is the side it likes best.
 * Meet each blow as it lands; when its guard breaks, one stroke.
 */
const SIDE: Record<Way, RpgStat> = { up: "arcana", right: "forge", down: "dominion", left: "vitality" };
const GLYPH: Record<Way, string> = {
  up: "M0 -9L2.4 -2.4L9 0L2.4 2.4L0 9L-2.4 2.4L-9 0L-2.4 -2.4Z",
  right: "M-9 -5H9C9 -1 5 0 3 1V4H6V7H-6V4H-3V1C-6 0 -9 -2 -9 -5Z",
  down: "M-7 8V5L-5 3V-3H-7V-8H-4V-6H-2V-8H2V-6H4V-8H7V-3H5V3L7 5V8Z",
  left: "M0 -9C4 -3 7 0 7 4A7 7 0 0 1 -7 4C-7 0 -4 -3 0 -9Z",
};
const RED = "#D7263D";
const FOES: Look[] = [
  { ink: "#0A0A0C", rim: "#9A958D", scarf: "#3A393F", belt: "#5A5860", hat: "straw", eyes: RED, blade: 118, size: 1 },
  { ink: "#0A0A0C", rim: "#9A958D", scarf: "#2C2C31", belt: "#7C1423", hat: "hood", eyes: RED, blade: 128, size: 1.02 },
  { ink: "#0A0A0C", rim: "#A7A29A", scarf: "#7C1423", belt: "#7C1423", hat: "horns", eyes: "#F0707F", blade: 124, size: 1.1 },
  { ink: "#0A0A0C", rim: "#B9C6EC", scarf: "#2F3547", belt: "#5F6C93", hat: "straw", eyes: "#B9C6EC", blade: 112, size: 0.98, twin: true },
  { ink: "#0A0A0C", rim: "#EE8A3A", scarf: "#5B2A12", belt: "#EE8A3A", hat: "horns", eyes: "#F7B27C", blade: 146, size: 1.2 },
  { ink: "#0A0A0C", rim: "#CFC6B4", scarf: "#0A0A0C", belt: "#A58A5C", hat: "hood", eyes: "#F2EDE3", blade: 134, size: 1.08, twin: true },
  { ink: "#0A0A0C", rim: "#F0707F", scarf: RED, belt: RED, hat: "crown", eyes: "#F0707F", blade: 140, size: 1.16 },
  { ink: "#050506", rim: "#F2EDE3", scarf: "#F2EDE3", belt: RED, hat: "crown", eyes: RED, blade: 150, size: 1.26, twin: true },
];
const LETTERS = ["E", "D", "C", "B", "A", "A", "S", "S"];
const AWAY = 128;

interface Blow {
  way: Way;
  /** Where it seemed to come from, and until when. */
  lie: Way | null;
  turnAt: number;
  from: number;
  land: number;
  done: boolean;
}
type Phase = "enter" | "fight" | "open" | "cut" | "fall" | "over";

export default function Blade({ trial, hud, live, end }: GameProps) {
  const t = useT();
  const stats = useRpg().data?.stats;
  const say = useRef(t);
  say.current = t;
  const paper = useRef(kept());
  const swift = (trial.twist === "swift" ? 1.17 : 1) * (trial.red ? 1.22 : 1);
  const g0 = useRef<null | {
    r: () => number;
    hero: Swordsman;
    foe: Swordsman;
    n: number;
    phase: Phase;
    since: number;
    blows: Blow[];
    guard: number;
    need: number;
    lock: number;
    hearts: number;
    good: number;
    perfect: number;
    missed: number;
    ward: number;
    slash: { t: number; x0: number; y0: number; x1: number; y1: number; big: boolean }[];
    word: { text: string; t: number; way: Way | null } | null;
    red: number;
    ended: boolean;
    clock: number;
    asked: number;
  }>(null);
  g0.current ??= {
    r: rng(trial.seed),
    hero: new Swordsman(-AWAY, 1, HERO),
    foe: new Swordsman(AWAY, -1, FOES[0]!),
    n: 0,
    phase: "enter",
    since: 0,
    blows: [],
    guard: 0,
    need: 3,
    lock: 0,
    hearts: trial.twist === "life" ? 1 : 3,
    good: 0,
    perfect: 0,
    missed: 0,
    ward: 0,
    slash: [],
    word: null,
    red: 0,
    ended: false,
    clock: 0,
    asked: 0,
  };
  const s = g0.current;

  const level = () => Math.min(s.n, 11);
  const tell = () => Math.max(0.4, 1.12 * 0.9 ** level()) / swift;
  const letter = () => (trial.moonless ? "·" : LETTERS[Math.min(s.n, 7)]!);
  const headline = () => say.current(trial.moonless ? "arena.blade.mirror" : "arena.blade.foe", { r: letter(), n: s.n + 1 });
  useEffect(() => hud.set({ hearts: s.hearts, line: headline() }), []);

  /** The side it likes: the lowest of your four stats, four times in ten. */
  const weak = WAYS.reduce((a, b) => ((stats?.[SIDE[b]] ?? 0) < (stats?.[SIDE[a]] ?? 0) ? b : a), "right" as Way);
  const side = (): Way => (s.r() < 0.2 ? weak : WAYS[Math.floor(s.r() * 4)]!);

  /** Some blows, one after the other; the longer the fight, the tighter they follow. */
  const plan = (now: number) => {
    const many = Math.min(5, 1 + Math.floor(s.r() * (1.6 + level() * 0.45)));
    let at = now + (s.n ? 0.24 : 0.5) + s.r() * 0.3;
    for (let i = 0; i < many; i++) {
      const long = tell() * (i ? 0.86 : 1);
      const way = side();
      const lies = s.n >= 2 && s.r() < Math.min(0.42, 0.1 + s.n * 0.05);
      const lie = lies ? WAYS.filter((w) => w !== way)[Math.floor(s.r() * 3)]! : null;
      s.blows.push({ way, lie, from: at, turnAt: at + long * 0.46, land: at + long + (lie ? 0.12 : 0), done: false });
      at += long + (lie ? 0.12 : 0) + Math.max(0.12, 0.3 - level() * 0.02) / swift;
    }
  };
  const begin = (phase: Phase, now: number) => ((s.phase = phase), (s.since = now));
  const speak = (text: string, now: number, way: Way | null = null) => (s.word = { text, t: now, way });
  const shown = (b: Blow, now: number): Way => (b.lie && now < b.turnAt ? b.lie : b.way);

  const table = useTable((g, f) => play(g, f), live);
  const { weight } = table;

  const strike = (now: number) => {
    // One stroke, straight through.
    begin("cut", now);
    s.asked = 0;
    s.hero.go("through", 900);
    const from = s.hero.x;
    s.hero.jump(AWAY + 118, 1);
    s.slash.push({ t: now, x0: from - 260, y0: -70, x1: AWAY + 330, y1: -120, big: true });
    tune.cut();
    weight.hold(150);
    weight.shake(11);
    weight.sparks(AWAY, -110, 70, { speed: 420, aim: -0.1, wide: 1.1, life: 0.7 });
    hud.add(400 + s.n * 120);
    speak(`+${400 + s.n * 120}`, now);
  };
  const act = (way: Way | "cut") => {
    if (!live || s.ended) return;
    const now = s.clock;
    if (s.phase === "open") return strike(now);
    if (way === "cut" || s.phase !== "fight" || now < s.lock) return;
    const b = s.blows.find((x) => !x.done);
    const asked: Way = trial.moonless ? ({ up: "down", down: "up", left: "right", right: "left" } as const)[way] : way;
    s.hero.face = asked === "left" ? -1 : 1;
    s.hero.go(asked === "left" ? "rightWard" : (`${asked}Ward` as StanceName), 760);
    s.ward = now + 0.24;
    tune.swish(0.07);
    if (!b) return void (s.lock = now + 0.2);
    const early = b.land - now;
    if (asked !== b.way || early > 0.32) {
      // The guard is in the wrong place: time is needed to bring it back.
      s.lock = now + 0.26;
      return;
    }
    b.done = true;
    const sharp = early < 0.11;
    const combo = hud.now.combo + 1;
    const points = (sharp ? 120 : 60) * (1 + Math.min(combo, 24) * 0.05);
    hud.add(points, combo);
    if (sharp) s.perfect++;
    else s.good++;
    s.guard += sharp ? 1.7 : 1;
    speak(say.current(sharp ? "arena.blade.perfect" : "arena.blade.good"), now, b.way);
    tune.clash(sharp ? 1 : 0.6);
    const [dx, dy] = STEP[b.way];
    weight.hold(sharp ? 70 : 28);
    weight.shake(sharp ? 6 : 2.5);
    weight.sparks(-AWAY + 62 + dx * 40, -118 + dy * 66, sharp ? 42 : 16, { speed: sharp ? 380 : 240, aim: Math.atan2(-dy, -dx || 0.01), wide: 2 });
    if (s.guard >= s.need) {
      s.blows = [];
      begin("open", now);
      s.foe.go("hurt", 420);
      weight.slowly(0.34, 0.35);
      sound.play("unseal");
    }
  };
  useKeys(live, (e) => {
    const way = wayOf(e);
    if (e.key === " " || e.key === "Enter") return e.repeat || act("cut"), true;
    if (!way) return;
    if (!e.repeat) act(way);
    return true;
  });
  const hold = useRef<{ x: number; y: number; done: boolean } | null>(null);
  const press = {
    onPointerDown: (e: PointerEvent) => {
      hold.current = { x: e.clientX, y: e.clientY, done: false };
      if (s.phase === "open") (act("cut"), (hold.current.done = true));
      else if (e.pointerType === "mouse") {
        // With a mouse, a press on one side of the rose is a gesture too.
        const { w, h } = table.size();
        const box = (e.currentTarget as Element).getBoundingClientRect();
        const [dx, dy] = [e.clientX - box.left - w / 2, e.clientY - box.top - rose(w, h).y];
        if (Math.hypot(dx, dy) > 14) (act(wayTo(dx, dy)), (hold.current.done = true));
      }
    },
    onPointerMove: (e: PointerEvent) => {
      const o = hold.current;
      if (!o || o.done) return;
      const [dx, dy] = [e.clientX - o.x, e.clientY - o.y];
      if (Math.hypot(dx, dy) > 22) ((o.done = true), act(wayTo(dx, dy)));
    },
    onPointerUp: () => (hold.current = null),
    onPointerCancel: () => (hold.current = null),
  };

  const finish = (won: boolean) => {
    if (s.ended) return;
    s.ended = true;
    const all = s.perfect + s.good + s.missed;
    window.setTimeout(
      () =>
        end({
          won,
          facts: [
            { label: say.current("arena.blade.felled"), value: String(s.n) },
            { label: say.current("arena.blade.sharp"), value: all ? `${Math.round((s.perfect / all) * 100)} %` : "0 %" },
            { label: say.current("arena.combo"), value: String(hud.best) },
          ],
        }),
      won ? 900 : 1100,
    );
  };

  const rules = (now: number, dt: number) => {
    const { hero, foe } = s;
    if (s.phase === "enter") {
      if (now - s.since > 0.75) (begin("fight", now), foe.go("guard"), plan(now));
      return;
    }
    if (s.phase === "fight") {
      const b = s.blows.find((x) => !x.done);
      if (!b) {
        s.blows = [];
        plan(now);
      } else if (now >= b.from) {
        const way = shown(b, now);
        // From the left: it goes through the dark and comes back behind you.
        const behind = way === "left";
        const want = behind ? -AWAY - 236 : AWAY;
        if (Math.abs(foe.x - want) > 60 && now < b.land - 0.06) {
          weight.sparks(foe.x, -90, 22, { speed: 130, color: ["#3A393F", "#17171A", "#5A5860"], size: 5, life: 0.5, up: 40 });
          foe.jump(want, behind ? 1 : -1);
          foe.gone = 0.8;
        }
        const lead = b.land - now;
        foe.go(lead < 0.09 ? (way === "left" ? "rightBlow" : (`${way}Blow` as StanceName)) : way === "left" ? "rightTell" : (`${way}Tell` as StanceName), lead < 0.09 ? 1100 : 260);
        if (now > b.land + 0.06) {
          b.done = true;
          s.missed++;
          s.hearts--;
          s.red = 1;
          s.guard = Math.max(0, s.guard - 1);
          hud.set({ hearts: s.hearts, combo: 0, say: say.current("arena.hurt", { n: s.hearts }) });
          hero.go("hurt", 700);
          s.ward = now + 0.4;
          s.lock = now + 0.1;
          tune.thud();
          tune.wrong();
          weight.hold(90);
          weight.shake(12);
          weight.sparks(-AWAY, -120, 30, { color: [RED, "#7C1423", "#F0707F"], speed: 300 });
          speak(say.current("arena.blade.hit"), now, b.way);
          if (s.hearts <= 0) {
            s.blows = [];
            begin("over", now);
            hero.go("kneel", 90);
            foe.go("rest", 60);
            finish(false);
            return;
          }
          // It lets you breathe.
          for (const o of s.blows) if (!o.done) ((o.from += 0.55), (o.turnAt += 0.55), (o.land += 0.55));
        }
      } else if (now > b.from - 0.35 && foe.x < 0 && shown(b, b.from) !== "left") {
        foe.jump(AWAY, -1);
        foe.gone = 0.8;
      }
      if (now > s.ward && s.phase === "fight") ((hero.face = 1), hero.go("guard", 150));
      if (now < s.since + 0.1) foe.go("guard");
      return;
    }
    if (s.phase === "open") {
      if (foe.x < 0) (foe.jump(AWAY, -1), (foe.gone = 0.5));
      hero.face = 1;
      hero.go("ready", 240);
      // Not taken in time, it finds its guard again.
      if (now - s.since > 1.5) {
        s.guard = s.need - 1.5;
        begin("fight", now);
        foe.go("guard");
        plan(now);
      }
      return;
    }
    if (s.phase === "cut") {
      if (now - s.since > 0.5) {
        begin("fall", now);
        foe.go("kneel", 60);
        sound.play("slain");
        weight.sparks(foe.x, -70, 60, { color: ["#17171A", "#2C2C31", RED], size: 4, speed: 170, life: 1.2, up: 90 });
      }
      return;
    }
    if (s.phase === "fall") {
      foe.gone = Math.min(1, (now - s.since) / 0.55);
      if (now - s.since > 0.62) {
        s.n++;
        if (!trial.moonless && s.n >= FOES.length) {
          begin("over", now);
          hero.go("rest", 60);
          finish(true);
          return;
        }
        hero.jump(-AWAY, 1);
        hero.go("guard", 200);
        s.foe = new Swordsman(AWAY, -1, trial.moonless ? { ...HERO, ink: "#050506", scarf: "#F2EDE3", belt: "#9A958D", eyes: "#F2EDE3", size: 1 + (s.n % 5) * 0.03 } : FOES[s.n]!);
        s.foe.gone = 1;
        s.guard = 0;
        s.need = 3 + Math.min(6, s.n);
        s.blows = [];
        hud.set({ line: headline(), say: headline() });
        begin("enter", now);
      }
    }
    void dt;
  };

  const rose = (w: number, h: number) => ({ x: w / 2, y: Math.max(150, h * 0.3), r: Math.min(92, w * 0.19, h * 0.13) });

  function play(g: G, f: Frame) {
    const { w, h, t: now, dt } = f;
    s.clock = now;
    const k = Math.min(h / 600, w / 500, 1.7);
    const base = h * (h > w ? 0.74 : 0.8);
    if (live && !s.ended) rules(now, dt);
    if (s.phase !== "fall") s.foe.gone = Math.max(0, s.foe.gone - dt * 4);
    s.hero.step(dt, now);
    s.foe.step(dt, now);
    s.red = Math.max(0, s.red - dt * 1.8);

    const sky = paper.current("sky", w, h, (q) => {
      dusk(q, w, h, [[0, "#0B0B0D"], [0.55, "#1B1216"], [0.8, "#331319"], [1, "#0B0B0D"]]);
      stars(q, w, h * 0.5, 130, 7);
      moon(q, w / 2, base - 208 * k, Math.min(w * 0.36, 190 * k), trial.moonless ? { phase: 0.02, halo: "242 237 227" } : {});
      clouds(q, w, base - 270 * k, base - 90 * k, 11, 8, "#161215");
      peaks(q, w, base - 20 * k, 120 * k, 5, { fill: "#151217" });
      ruins(q, w * 0.13, base - 6, 1.15 * k, 3, "#0E0D10");
      ruins(q, w * 0.88, base - 6, 0.95 * k, 8, "#0E0D10");
      mist(q, w, base - 90 * k, base, "215 38 61", 0.13);
      // The ridge they stand on.
      const earth = q.createLinearGradient(0, base, 0, h);
      earth.addColorStop(0, "#0A090B");
      earth.addColorStop(1, "#1C1418");
      q.fillStyle = earth;
      q.beginPath();
      q.moveTo(0, base + 16);
      const r = rng(4);
      for (let x = 0; x <= w + 40; x += 40) q.lineTo(x, base + 2 + r() * 9 + Math.abs(x - w / 2) * 0.02);
      q.lineTo(w, h);
      q.lineTo(0, h);
      q.fill();
      q.strokeStyle = "rgb(242 237 227 / .26)";
      q.lineWidth = 1;
      q.beginPath();
      for (let i = 0; i < 90; i++) {
        const [x, y, l] = [r() * w, base + 10 + r() ** 1.6 * (h - base), 12 + r() * 70];
        (q.moveTo(x, y), q.lineTo(x + l, y));
      }
      q.globalAlpha = 0.5;
      q.stroke();
    });
    g.drawImage(sky, 0, 0, w, h);

    g.save();
    g.translate(w / 2, base);
    g.scale(k, k);
    // Shadows lie towards us.
    g.fillStyle = "rgb(0 0 0 / .55)";
    for (const o of [s.hero, s.foe]) (g.beginPath(), g.ellipse(o.x + 8, 5, 78 * o.look.size, 8, 0, 0, 7), g.fill());
    s.foe.draw(g, now);
    s.hero.draw(g, now);
    for (const q of s.slash) {
      const age = now - q.t;
      if (age > 0.5) continue;
      const run = Math.min(1, age / 0.07);
      const thin = Math.max(0, 1 - age / 0.42);
      g.fillStyle = "#F2EDE3";
      g.beginPath();
      const [x1, y1] = [q.x0 + (q.x1 - q.x0) * run, q.y0 + (q.y1 - q.y0) * run];
      g.moveTo(q.x0, q.y0);
      g.quadraticCurveTo((q.x0 + x1) / 2, (q.y0 + y1) / 2 - 9 * thin, x1, y1);
      g.quadraticCurveTo((q.x0 + x1) / 2, (q.y0 + y1) / 2 + 9 * thin, q.x0, q.y0);
      g.globalAlpha = thin;
      g.fill();
      g.globalAlpha = 1;
    }
    weight.draw(g, dt, 420);
    g.restore();
    if (life()) grass(g, w, h, now, 9, { n: Math.min(190, w / 6), high: Math.min(150, h * 0.17) });
    if (life() === 2) ash(g, w, h, now);
    if (s.red) {
      const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.7);
      v.addColorStop(0, "rgb(124 20 35 / 0)");
      v.addColorStop(1, `rgb(124 20 35 / ${0.55 * s.red})`);
      g.fillStyle = v;
      g.fillRect(-20, -20, w + 40, h + 40);
    }
    compass(g, w, h, now);
  }

  /** The rose: four sides, the one that is coming, and the ring that closes on it. */
  function compass(g: G, w: number, h: number, now: number) {
    const { x, y, r } = rose(w, h);
    const b = s.phase === "fight" ? s.blows.find((q) => !q.done && now >= q.from) : undefined;
    g.save();
    g.translate(x, y);
    const dark = g.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 2.15);
    dark.addColorStop(0, "rgb(11 11 13 / .8)");
    dark.addColorStop(0.7, "rgb(11 11 13 / .62)");
    dark.addColorStop(1, "rgb(11 11 13 / 0)");
    g.fillStyle = dark;
    g.beginPath();
    g.arc(0, 0, r * 2.15, 0, 7);
    g.fill();
    // What is left of its guard, around everything.
    const n = Math.ceil(s.need);
    for (let i = 0; i < n; i++) {
      const [a0, a1] = [-Math.PI / 2 + (i / n) * 6.283 + 0.05, -Math.PI / 2 + ((i + 1) / n) * 6.283 - 0.05];
      const broken = s.phase === "open" || i < Math.floor(s.guard);
      g.strokeStyle = broken ? RED : "rgb(242 237 227 / .38)";
      g.lineWidth = broken ? 3.4 : 1.6;
      g.beginPath();
      g.arc(0, 0, r * 1.62, a0, a1);
      g.stroke();
    }
    for (const way of WAYS) {
      const [dx, dy] = STEP[way];
      const on = b && shown(b, now) === way;
      g.save();
      g.translate(dx * r, dy * r);
      g.beginPath();
      g.moveTo(0, -25);
      g.lineTo(25, 0);
      g.lineTo(0, 25);
      g.lineTo(-25, 0);
      g.closePath();
      g.fillStyle = on ? RED : "rgb(14 14 16 / .82)";
      g.fill();
      g.strokeStyle = on ? "#F2EDE3" : "rgb(242 237 227 / .4)";
      g.lineWidth = on ? 2 : 1.2;
      g.stroke();
      g.scale(1.05, 1.05);
      g.fillStyle = on ? "#F2EDE3" : "rgb(242 237 227 / .6)";
      g.fill(new Path2D(GLYPH[way]));
      g.restore();
      if (on) {
        const f = Math.max(0, (b.land - now) / (b.land - b.from));
        g.save();
        g.translate(dx * r, dy * r);
        g.rotate(Math.PI / 4);
        const z = 18 + f * 46;
        g.strokeStyle = f < 0.16 ? "#F2EDE3" : "#F0707F";
        g.lineWidth = 2.4 + (1 - f) * 1.6;
        g.strokeRect(-z, -z, z * 2, z * 2);
        g.restore();
      }
    }
    if (s.phase === "open") {
      const f = Math.min(1, (now - s.since) / 1.5);
      g.strokeStyle = "#F2EDE3";
      g.lineWidth = 5;
      g.beginPath();
      g.arc(0, 0, r * 0.56, -Math.PI / 2, -Math.PI / 2 + 6.283 * (1 - f));
      g.stroke();
      g.fillStyle = "#F2EDE3";
      g.font = `850 ${Math.round(r * 0.3)}px Archivo, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(say.current("arena.blade.now"), 0, 1);
    }
    g.restore();
    if (s.word && now - s.word.t < 0.6) {
      const age = (now - s.word.t) / 0.6;
      const [dx, dy] = s.word.way ? STEP[s.word.way] : [0, 0];
      g.globalAlpha = Math.min(1, (1 - age) * 2);
      g.fillStyle = "#F2EDE3";
      g.font = `850 ${Math.round(19 + (1 - age) * 5)}px Archivo, sans-serif`;
      g.textAlign = dx > 0 ? "left" : dx < 0 ? "right" : "center";
      g.textBaseline = "middle";
      g.fillText(s.word.text, x + dx * (r + 40), y + (dy < 0 ? -r * 1.62 - 20 : dy > 0 ? r * 1.62 + 22 : dx ? -38 : r * 1.62 + 24) - age * 12);
      g.globalAlpha = 1;
    }
  }

  return <canvas ref={table.ref} className="gate-table" {...press} aria-hidden="true" />;
}

function ash(g: G, w: number, h: number, t: number) {
  const r = rng(21);
  g.fillStyle = "#EE8A3A";
  for (let i = 0; i < 26; i++) {
    const v = 14 + r() * 34;
    const x = (((r() * w - t * v * 1.8 + Math.sin(t + i) * 14) % (w + 40)) + w + 40) % (w + 40);
    const y = h - ((t * v + r() * h) % h);
    g.globalAlpha = 0.16 + 0.5 * r();
    const z = 0.7 + r() * 1.5;
    g.fillRect(x, y, z, z);
  }
  g.globalAlpha = 1;
}

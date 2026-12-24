import { useEffect, useMemo, useRef, type PointerEvent } from "react";
import { useT } from "../../i18n";
import { sound } from "../../lib/sound";
import { life } from "../realm/alive";
import { cutPlate, shape } from "../realm/spells/ink";
import { clamp, easeOut } from "../realm/stage";
import { rng, type GameProps } from "./gates";
import { songOf } from "./song";
import { kept, useKeys, useTable, type Frame, type G } from "./table";
import { tune } from "./tunes";

/**
 * The rhythm of the forge: two trip hammers, one for each hand, and the week of commits coming out of
 * the hearth red hot. Under them lies a blade: every blow is a piece of it, clean or spoilt.
 */
const NET = 0.058;
const FAIR = 0.125;
/** 0 not yet, 1 missed, 2 good, 3 clean. */
type Done = 0 | 1 | 2 | 3;

export default function Hammer({ trial, pack, hud, live, end }: GameProps) {
  const t = useT();
  const say = useRef(t);
  say.current = t;
  const song = useMemo(() => songOf(pack.commits, trial), [pack, trial]);
  const lead = trial.red ? 1.25 : trial.twist === "swift" ? 1.35 : 1.6;
  const s = useRef({
    pos: -2.2,
    stamp: 0,
    done: song.notes.map((): Done => 0),
    /** For a double blow: the hands that have already come down. */
    half: new Map<number, { lane: 0 | 1; q: Done }>(),
    next: 0,
    fed: 0,
    hit: [-9, -9],
    force: [0, 0],
    word: null as { text: string; t: number; lane: 0 | 1; q: Done } | null,
    bar: -1,
    flare: 0,
    sent: false,
    raised: -1,
  }).current;
  const paper = useRef(kept());
  const table = useTable((g, f) => paint(g, f), live);
  const { weight } = table;
  const worth = 8400 / song.notes.length;

  useEffect(() => hud.set({ left: 1, line: song.own ? t("arena.hammer.week", { n: pack.commits.length }) : t("arena.hammer.old") }), []);

  const spot = (w: number, h: number) => {
    const phone = w < 700;
    return { ax: phone ? w * 0.27 : Math.max(250, w * 0.24), y: [h * (phone ? 0.34 : 0.36), h * (phone ? 0.56 : 0.6)] as const, k: Math.min(1, h / 820) * (phone ? 0.68 : 1) };
  };
  const judge = (i: number, q: Done, lane: 0 | 1) => {
    s.done[i] = q;
    const { w, h } = table.size();
    const { ax, y, k } = spot(w, h);
    s.word = { text: say.current(q === 3 ? "arena.hammer.perfect" : q === 2 ? "arena.hammer.good" : "arena.hammer.miss"), t: s.pos, lane, q };
    if (q === 1) return void hud.set({ combo: 0 });
    const n = song.notes[i]!;
    const combo = hud.now.combo + 1;
    hud.add(worth * (q === 3 ? 1 : 0.5) * (n.both ? 1 : 1) * (1 + Math.min(combo, 40) * 0.0163), combo);
    if (combo % 25 === 0) ((s.flare = 1), sound.play("breath"));
    for (const l of n.both ? [0, 1] : [lane]) {
      weight.sparks(ax, y[l]! - 4, q === 3 ? 26 : 11, { speed: q === 3 ? 430 : 260, aim: -0.5, wide: 2.3, up: 90, life: 0.6 });
      if (q === 3) weight.sparks(ax, y[l]! - 4, 8, { speed: 300, aim: Math.PI + 0.5, wide: 1.6, up: 90, color: "#F2EDE3" });
    }
    if (n.both) weight.shake(9 * k);
    else if (q === 3) weight.shake(2.6);
  };
  const strike = (lane: 0 | 1) => {
    if (!live) return;
    const pos = s.pos + Math.min(0.05, (performance.now() - s.stamp) / 1000);
    s.hit[lane] = pos;
    // The nearest one still waiting for this hand.
    let best = -1;
    let off = 9;
    for (let i = s.next; i < song.notes.length && song.notes[i]!.at < pos + 0.3; i++) {
      const n = song.notes[i]!;
      if (s.done[i] || (!n.both && n.lane !== lane) || s.half.get(i)?.lane === lane) continue;
      const d = Math.abs(n.at - pos);
      if (d < off) ((off = d), (best = i));
    }
    const q: Done = off <= NET ? 3 : off <= FAIR ? 2 : 1;
    s.force[lane] = q === 1 ? 0.4 : 1;
    if (best < 0 || off > 0.2) {
      // The hammer meets the bare anvil.
      tune.tick();
      if (best >= 0 || s.pos > 0) hud.set({ combo: 0 });
      return;
    }
    const n = song.notes[best]!;
    if (q === 1) tune.wrong();
    else tune.hammer(n.step + (n.both && lane === 1 ? -5 : 0), 0, q === 3 ? 1 : 0.7);
    if (!n.both) return judge(best, q, lane);
    const first = s.half.get(best);
    if (!first) return void s.half.set(best, { lane, q });
    judge(best, Math.min(first.q, q) as Done, lane);
    tune.thud(0.4);
  };
  useKeys(live, (e) => {
    const lane = ["KeyF", "KeyD", "ArrowLeft", "ArrowUp"].includes(e.code) ? 0 : ["KeyJ", "KeyK", "ArrowRight", "ArrowDown"].includes(e.code) ? 1 : null;
    if (lane === null) return e.key === " ";
    if (!e.repeat) strike(lane);
    return true;
  });

  function paint(g: G, f: Frame) {
    const { w, h, dt } = f;
    const { ax, y, k } = spot(w, h);
    const step = live && dt ? Math.max(dt, 0) : 0;
    s.pos += step;
    s.stamp = performance.now();
    const pos = s.pos;
    s.flare = Math.max(0, s.flare - step * 0.7);
    if (step) play(pos);
    const heat = Math.min(1, hud.now.combo / 50);
    const beat = pos / song.beat;
    const pulse = life() ? Math.exp(-((((beat % 1) + 1) % 1) * 3.2)) : 0.4;

    g.drawImage(paper.current("room", w, h, (q) => room(q, w, h, y)), 0, 0, w, h);
    // The hearth breathes with the beat.
    const fire = paper.current("fire", w, h, (q) => {
      const [cx, cy] = [w * 1.02, h * 0.47];
      const l = q.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w * 0.72, h * 0.5));
      l.addColorStop(0, "rgb(255 214 150 / .95)");
      l.addColorStop(0.12, "rgb(238 138 58 / .7)");
      l.addColorStop(0.4, "rgb(170 58 28 / .28)");
      l.addColorStop(1, "rgb(120 30 20 / 0)");
      q.fillStyle = l;
      q.fillRect(0, 0, w, h);
    });
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = Math.min(1, 0.36 + pulse * 0.14 + heat * 0.24 + s.flare * 0.3);
    g.drawImage(fire, 0, 0, w, h);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
    if (step && life() && Math.random() < 0.12 + heat * 0.5 + s.flare) weight.sparks(w * (0.7 + Math.random() * 0.3), h * (0.3 + Math.random() * 0.4), 1, { speed: 120, aim: -2.4, wide: 1, up: 130, life: 1.5, size: 1.4 });

    const v = (w * 1.02 - ax) / lead;
    const X = (at: number) => ax + (at - pos) * v;
    // The beat, drawn: the tune can be read without being heard.
    for (let b = Math.ceil(beat - (ax / v) / song.beat); X(b * song.beat) < w + 20; b++) {
      if (b < 0 || b * song.beat > song.long) continue;
      const strong = b % 4 === 0;
      g.fillStyle = strong ? "rgb(242 237 227 / .26)" : "rgb(242 237 227 / .1)";
      g.fillRect(X(b * song.beat) - (strong ? 1 : 0.5), y[0] - 20 * k, strong ? 2 : 1, y[1] - y[0] + 40 * k);
    }
    y.forEach((ly) => rail(g, ly, w, k));
    y.forEach((ly, l) => anvil(g, ax, ly, k, pos - s.hit[l]!));

    // What comes out of the fire.
    for (let i = Math.max(0, s.next - 6); i < song.notes.length; i++) {
      const n = song.notes[i]!;
      const x = X(n.at);
      if (x > w + 40) break;
      if (s.done[i]! > 1 || x < -60) continue;
      const cold = s.done[i] === 1 || n.at < pos - FAIR;
      const lanes = n.both ? [0, 1] : [n.lane];
      if (n.both && !cold) {
        g.strokeStyle = "rgb(242 237 227 / .75)";
        g.lineWidth = 3 * k;
        g.beginPath();
        g.moveTo(x, y[0]);
        g.lineTo(x, y[1]);
        g.stroke();
      }
      for (const l of lanes) if (s.half.get(i)?.lane !== l) ingot(g, x, y[l]! + (cold ? clamp((pos - n.at) * 2.5) ** 2 * 60 : 0), k, cold, n.both);
    }
    y.forEach((ly, l) => hammer(g, paper.current, ax, ly, k, pos - s.hit[l]!, s.force[l]!));
    // Which hand, until it is known.
    if (pos < 5) {
      g.globalAlpha = clamp(5 - pos);
      ["F", "J"].forEach((c, l) => key(g, ax, y[l]! + 58 * k, c, k));
      g.globalAlpha = 1;
    }
    sword(g, w, h, k, pos);
    weight.draw(g, step, 620);

    if (s.word && pos - s.word.t < 0.55) {
      const a = (pos - s.word.t) / 0.55;
      g.globalAlpha = 1 - a ** 2;
      g.fillStyle = s.word.q === 3 ? "#F2EDE3" : s.word.q === 2 ? "#F7B27C" : "#F0707F";
      g.font = `850 ${Math.round((s.word.q === 3 ? 34 : 26) * Math.max(0.72, k))}px Archivo, sans-serif`;
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillText(s.word.text, ax + 52 * k, y[s.word.lane]! - (34 + easeOut(a) * 26) * k);
      g.globalAlpha = 1;
    }
  }

  /** The song goes on: what must sound soon, and what was let go. */
  function play(pos: number) {
    hud.set({ left: clamp(Math.round((1 - pos / song.long) * 400) / 400) });
    for (; ; s.fed++) {
      const at = s.fed * (song.beat / 2);
      if (at > pos + 0.12 || at >= song.long) break;
      const e = s.fed % 8;
      const bar = song.bars[Math.floor(s.fed / 8)]!;
      const when = Math.max(0, at - pos);
      if (e === 0 || e === 4) tune.drum(when, bar.quiet ? 0.22 : 0.42);
      if (e % 2) tune.tick(when);
      if (e === 0 || e === 3 || e === 6) tune.bass(bar.root + (e === 6 ? 2 : 0), when);
    }
    const bar = Math.floor(pos / (song.beat * 4));
    if (bar !== s.bar && song.bars[bar]) {
      s.bar = bar;
      if (song.own && bar > 0) hud.set({ line: song.bars[bar]!.line });
    }
    while (s.next < song.notes.length && song.notes[s.next]!.at < pos - FAIR) {
      if (!s.done[s.next]) judge(s.next, 1, song.notes[s.next]!.lane);
      s.next++;
    }
    if (pos > song.long + 0.3 && s.raised < 0) {
      s.raised = pos;
      sound.play("rank");
      weight.shake(8);
    }
    if (pos > song.long + 1.9 && !s.sent) {
      s.sent = true;
      const [net, kept, all] = [s.done.filter((q) => q === 3).length, s.done.filter((q) => q > 1).length, song.notes.length];
      const mark = (net + (kept - net) * 0.55) / all;
      const q = mark > 0.93 ? 4 : mark > 0.8 ? 3 : mark > 0.62 ? 2 : mark > 0.4 ? 1 : 0;
      end({
        won: q > 1,
        facts: [
          { label: say.current("arena.hammer.blade"), value: say.current(`arena.hammer.q${q}`) },
          { label: say.current("arena.hammer.clean"), value: String(net) },
          { label: say.current("arena.hammer.held"), value: `${kept}/${all}` },
          { label: say.current("arena.combo"), value: String(hud.best) },
        ],
      });
    }
  }

  /** The blade under the hammers: a bar of hot iron, and what each blow made of it. */
  function sword(g: G, w: number, h: number, k: number, pos: number) {
    const up = s.raised < 0 ? 0 : easeOut(clamp((pos - s.raised) / 0.9));
    const phone = w < 700;
    const x0 = w * (phone ? 0.2 : 0.17);
    const long = w * (phone ? 0.72 : 0.72);
    const y = h * (phone ? 0.78 : 0.835) - up * h * 0.05;
    const tall = (phone ? 24 : 34) * Math.max(0.8, k);
    const n = song.notes.length;
    const cut = long / n;
    const at = Math.min(n, s.next);
    g.save();
    g.translate(x0, y);
    // The profile: a long curve that ends in a point.
    const top = (f: number) => -tall * 0.5 - Math.sin(f * 1.5) * tall * 0.34;
    const low = (f: number) => (f > 0.9 ? top(f) + (tall * (1 - f)) / 0.1 : top(f) + tall);
    // The bar still to be worked, white hot next to the hammer.
    if (at < n) {
      const hot = g.createLinearGradient(at * cut, 0, long, 0);
      hot.addColorStop(0, "#FFE0B0");
      hot.addColorStop(0.06, "#EE8A3A");
      hot.addColorStop(0.3, "#8E3A1C");
      hot.addColorStop(1, "#3A2A26");
      g.fillStyle = hot;
      g.fillRect(at * cut, -tall * 0.62, long - at * cut, tall * 0.86);
      g.strokeStyle = "rgb(242 237 227 / .32)";
      g.lineWidth = 1;
      g.strokeRect(at * cut, -tall * 0.62, long - at * cut, tall * 0.86);
    }
    const p = new Path2D();
    p.moveTo(0, top(0));
    for (let i = 0; i <= at; i++) p.lineTo(i * cut, top(i / n) + (s.done[i] === 1 ? tall * 0.05 : 0));
    for (let i = at - 1; i >= 0; i--) {
      const [a, b] = [i / n, (i + 1) / n];
      const q = s.done[i]!;
      p.lineTo((i + 1) * cut, low(b));
      if (q === 1) (p.lineTo((i + 0.62) * cut, low(a) - tall * 0.36), p.lineTo((i + 0.3) * cut, low(a) - tall * 0.12));
      p.lineTo(i * cut, low(a));
    }
    p.closePath();
    g.fillStyle = "#E4DDD0";
    g.fill(p);
    g.save();
    g.clip(p);
    g.fillStyle = "#8F887B";
    g.fillRect(0, -tall * 1.2, long, tall * 0.62);
    // Where the blow was only good, the hammer has left its marks.
    g.strokeStyle = "#3A393F";
    g.lineWidth = 1.2;
    g.beginPath();
    for (let i = 0; i < at; i++) if (s.done[i] === 2) for (let q = 0; q < 3; q++) (g.moveTo((i + q / 3) * cut, -tall), g.lineTo((i + q / 3 - 0.4) * cut, tall));
    g.stroke();
    // The line of the temper.
    g.strokeStyle = "#0E0E10";
    g.lineWidth = 1.4;
    g.beginPath();
    for (let x = 0; x < long; x += 5) g.lineTo(x, low(x / long) - tall * 0.3 + Math.sin(x * 0.11) * 3 + Math.sin(x * 0.043) * 2);
    g.stroke();
    if (up > 0) {
      const gx = -80 + (long + 160) * clamp((pos - s.raised) / 1.1);
      const l = g.createLinearGradient(gx - 60, 0, gx + 60, 0);
      l.addColorStop(0, "rgb(255 255 255 / 0)");
      l.addColorStop(0.5, "rgb(255 255 255 / .95)");
      l.addColorStop(1, "rgb(255 255 255 / 0)");
      g.fillStyle = l;
      g.fillRect(0, -tall * 1.5, long, tall * 3);
    }
    g.restore();
    g.strokeStyle = "#F2EDE3";
    g.lineWidth = 1;
    g.stroke(p);
    // Guard and hilt.
    g.fillStyle = "#A58A5C";
    g.fillRect(-9, -tall * 1.05, 9, tall * 2);
    g.strokeStyle = "#0E0E10";
    g.strokeRect(-9, -tall * 1.05, 9, tall * 2);
    const grip = Math.min(x0 - 24, 150 * k);
    g.fillStyle = "#17171B";
    g.fillRect(-9 - grip, -tall * 0.42, grip, tall * 0.78);
    g.strokeStyle = "#D7263D";
    g.lineWidth = 2;
    g.beginPath();
    for (let x = 6; x < grip - 4; x += 13) (g.moveTo(-9 - x, -tall * 0.42), g.lineTo(-9 - x - 10, tall * 0.36), g.moveTo(-9 - x - 10, -tall * 0.42), g.lineTo(-9 - x, tall * 0.36));
    g.stroke();
    g.restore();
  }

  return (
    <canvas
      ref={table.ref}
      className="gate-table"
      aria-hidden="true"
      onPointerDown={(e: PointerEvent) => {
        e.preventDefault();
        strike(e.clientX < innerWidth / 2 ? 0 : 1);
      }}
    />
  );
}

/* ── What the forge is made of ── */

function rail(g: G, y: number, w: number, k: number) {
  g.fillStyle = "#0B0B0D";
  g.fillRect(0, y - 3 * k, w, 13 * k);
  g.fillStyle = "#8F887B";
  g.fillRect(0, y + 9 * k, w, 1.4);
  g.fillStyle = "rgb(242 237 227 / .22)";
  g.fillRect(0, y - 3 * k, w, 1);
}
/** A piece of iron out of the hearth; cold, it is only a stone. */
function ingot(g: G, x: number, y: number, k: number, cold: boolean, both: boolean) {
  const r = (both ? 21 : 17) * Math.max(0.8, k);
  g.save();
  g.translate(x, y - 2);
  if (!cold) {
    // Its trail, then its light.
    const l = g.createLinearGradient(0, 0, r * 6, 0);
    l.addColorStop(0, "rgb(238 138 58 / .55)");
    l.addColorStop(1, "rgb(238 138 58 / 0)");
    g.fillStyle = l;
    g.beginPath();
    g.moveTo(0, -r * 0.8);
    g.lineTo(r * 6, 0);
    g.lineTo(0, r * 0.8);
    g.fill();
    const o = g.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 2.6);
    o.addColorStop(0, "rgb(247 178 124 / .6)");
    o.addColorStop(1, "rgb(238 138 58 / 0)");
    g.fillStyle = o;
    g.fillRect(-r * 2.6, -r * 2.6, r * 5.2, r * 5.2);
  }
  g.rotate(Math.PI / 4);
  g.fillStyle = cold ? "#26252A" : "#EE8A3A";
  g.fillRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
  g.fillStyle = cold ? "#3A393F" : both ? "#FFFFFF" : "#FFE7C2";
  g.fillRect(-r * 0.4, -r * 0.4, r * 0.8, r * 0.8);
  g.strokeStyle = "#0E0E10";
  g.lineWidth = 1.6;
  g.strokeRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
  g.restore();
}
function anvil(g: G, x: number, y: number, k: number, since: number) {
  const hit = Math.exp(-Math.max(0, since) * 9);
  g.save();
  g.translate(x, y + hit * 3);
  g.scale(k, k);
  g.fillStyle = "#17171B";
  g.strokeStyle = "#CFC9BE";
  g.lineWidth = 1.6;
  const p = new Path2D("M-62 8H58L84 2C80 18 58 22 38 24L30 38L46 52H-44L-28 38L-36 24H-62Z");
  g.fill(p);
  g.stroke(p);
  g.save();
  g.clip(p);
  g.strokeStyle = "rgb(242 237 227 / .22)";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = -14; i < 14; i++) (g.moveTo(i * 8, 8), g.lineTo(i * 8 - 22, 54));
  g.stroke();
  g.restore();
  // The place where it must be struck.
  g.strokeStyle = hit > 0.1 ? "#FFFFFF" : "#F2EDE3";
  g.lineWidth = 2.6 + hit * 3;
  g.rotate(Math.PI / 4);
  const r = 21 + hit * 7;
  g.strokeRect(-r, -r, r * 2, r * 2);
  g.restore();
}
const HEAD = shape([[-27, -58, 0], [27, -58, 0], [31, -12, 0], [25, 0, 0], [-25, 0, 0], [-31, -12, 0]]);
/** A trip hammer: a beam hinged far on the left, and a head of iron at its end. */
function hammer(g: G, paper: ReturnType<typeof kept>, x: number, y: number, k: number, since: number, force: number) {
  // Down in a twentieth of a second, a rebound, then slowly up again.
  const lift = since < 0 ? 1 : since < 0.045 ? 1 - since / 0.045 : since < 0.12 ? Math.sin(((since - 0.045) / 0.075) * Math.PI) * 0.12 * force : clamp((since - 0.12) / 0.2) ** 1.5;
  const arm = 330;
  const head = paper("head", 90, 90, (q) => {
    q.translate(45, 74);
    cutPlate(q, HEAD, { box: [-33, -60, 33, 2], tone: (a, b) => 0.5 - a / 80 + b / 130, angle: 0.1, gap: 4.2, line: "#F2EDE3", fill: "#1B1B20", gapInk: 4, rim: 2 });
    q.fillStyle = "#EE8A3A";
    q.globalAlpha = 0.7;
    q.fillRect(-25, -3, 50, 3);
  });
  g.save();
  g.translate(x - arm * k, y - 34 * k);
  g.rotate(-0.2 * lift);
  g.scale(k, k);
  g.fillStyle = "#121215";
  g.strokeStyle = "#A7A29A";
  g.lineWidth = 1.5;
  g.fillRect(-200, -10, arm + 190, 19);
  g.beginPath();
  g.moveTo(-200, -10);
  g.lineTo(arm - 20, -10);
  g.stroke();
  g.strokeStyle = "rgb(242 237 227 / .2)";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = -2; i < 3; i++) (g.moveTo(-200, i * 3.4), g.lineTo(arm - 30, i * 3.4 + 1));
  g.stroke();
  g.fillStyle = "#A58A5C";
  for (const b of [arm - 70, arm - 150, arm - 230]) g.fillRect(b, -12, 9, 23);
  g.drawImage(head, arm - 45, -44, 90, 90);
  g.restore();
}
function key(g: G, x: number, y: number, c: string, k: number) {
  const r = 17 * Math.max(0.85, k);
  g.fillStyle = "#F2EDE3";
  g.beginPath();
  g.roundRect(x - r, y, r * 2, r * 2, 4);
  g.fill();
  g.fillStyle = "#0E0E10";
  g.font = `800 ${Math.round(r * 1.15)}px Archivo, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(c, x, y + r + 1);
}
/** The forge at night: courses of stone, chains and tools hanging, a floor that takes the light. */
function room(g: G, w: number, h: number, y: readonly [number, number]) {
  g.fillStyle = "#0D0C0E";
  g.fillRect(0, 0, w, h);
  const r = rng(9);
  const floor = h * 0.74;
  g.strokeStyle = "rgb(242 237 227 / .085)";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0, q = 0; q < floor; i++, q += 46) {
    g.moveTo(0, q);
    g.lineTo(w, q);
    for (let x = (i % 2) * 58 - r() * 20; x < w; x += 96 + r() * 34) {
      g.moveTo(x, q);
      g.lineTo(x, Math.min(floor, q + 46));
      if (r() < 0.35) for (let v = 0; v < 7; v++) (g.moveTo(x + 6 + v * 6, q + 5), g.lineTo(x + 2 + v * 6, q + 12 + r() * 22));
    }
  }
  g.stroke();
  // The hearth, on the right: an arch of heavy stones around the fire.
  const [cx, cy, R] = [w * 1.02, h * 0.47, Math.min(w * 0.3, h * 0.36)];
  g.strokeStyle = "rgb(242 237 227 / .3)";
  g.lineWidth = 1.4;
  for (const q of [R, R + 44]) (g.beginPath(), g.arc(cx, cy, q, Math.PI * 0.62, Math.PI * 1.5), g.stroke());
  g.beginPath();
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * (0.62 + (i / 12) * 0.88);
    g.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    g.lineTo(cx + Math.cos(a) * (R + 44), cy + Math.sin(a) * (R + 44));
  }
  g.stroke();
  // Chains and tongs, above the first rail.
  g.lineWidth = 1.6;
  for (let i = 0; i < Math.round(w / 170); i++) {
    const x = w * 0.08 + i * 170 + r() * 60;
    const l = Math.min(y[0] - 90, h * (0.1 + r() * 0.13));
    g.strokeStyle = "rgb(242 237 227 / .2)";
    g.beginPath();
    for (let q = 0; q < l; q += 11) (g.moveTo(x + 3.4, q + 5), g.ellipse(x, q + 5, i % 2 ? 3.4 : 1.4, 6, 0, 0, 7));
    g.stroke();
    g.beginPath();
    if (i % 3 === 0) (g.moveTo(x, l), g.lineTo(x - 11, l + 44), g.moveTo(x, l), g.lineTo(x + 11, l + 44), g.moveTo(x - 7, l + 10), g.arc(x, l + 10, 7, Math.PI, 0));
    else if (i % 3 === 1) (g.moveTo(x, l), g.arc(x, l + 12, 11, -1.57, 2.6));
    else (g.rect(x - 11, l, 22, 14), g.moveTo(x, l + 14), g.lineTo(x, l + 52));
    g.stroke();
  }
  const sh = g.createLinearGradient(0, floor - 40, 0, h);
  sh.addColorStop(0, "rgb(8 7 8 / 0)");
  sh.addColorStop(0.35, "rgb(8 7 8 / .92)");
  g.fillStyle = sh;
  g.fillRect(0, floor - 40, w, h);
  g.strokeStyle = "rgb(238 138 58 / .16)";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const q = floor + 8 + i * i * 3.6;
    g.moveTo(w * (0.16 + r() * 0.2), q);
    g.lineTo(w, q);
  }
  g.stroke();
}

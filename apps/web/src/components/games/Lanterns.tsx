import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../i18n";
import { getPrefs } from "../../lib/prefs";
import { sound } from "../../lib/sound";
import { life } from "../realm/alive";
import { clamp, easeOut } from "../realm/stage";
import { clouds, dusk, mist, moon, peaks, ruins, stars } from "./backdrop";
import { pick, rng, shuffle, type GameProps } from "./gates";
import { WORDS } from "./made";
import { Runner } from "./runner";
import { kept, useKeys, useTable, type Frame, type G } from "./table";
import { tune } from "./tunes";

/**
 * The lantern run: the road is paved with the words of your cards, one letter a stone. Each letter
 * typed is a stone run over; the night runs behind, a little faster every second, until dawn.
 */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const LONG = 75;
interface Post {
  word: string;
  bare: string;
  /** Stones before it. */
  at: number;
  /** A great lantern pushes the night back. */
  great: boolean;
  lit: number;
  clean: boolean;
}

export default function Lanterns({ trial, pack, hud, live, end }: GameProps) {
  const t = useT();
  const say = useRef(t);
  say.current = t;
  const [touch] = useState(() => matchMedia("(pointer: coarse)").matches);
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const posts = useMemo(() => {
    const r = rng(trial.seed);
    const own = [...new Set(pack.words.map((w) => w.replace(/œ/g, "oe").replace(/æ/g, "ae")))];
    const all = shuffle(r, own.length >= 90 ? own : [...new Set([...own, ...WORDS[getPrefs().lang].split(" ")])]);
    const [short, long] = [all.filter((w) => w.length <= 8), all.filter((w) => w.length > 8)];
    const out: Post[] = [];
    let at = 0;
    const seen = new Set<string>();
    // Short ones to begin with; every sixth one is long, and worth it.
    for (let i = 0; i < 130; i++) {
      const great = i % 6 === 5 && long.length > 0;
      const list = great ? long : i < 4 ? short.filter((w) => w.length < 6) : short;
      const word = list.find((w) => !seen.has(w)) ?? pick(r, all);
      seen.add(word);
      out.push({ word, bare: plain(word), at, great, lit: 0, clean: true });
      at += word.length + 1;
    }
    return out;
  }, [trial, pack]);

  const s = useRef({
    clock: 0,
    n: 0,
    i: 0,
    keys: 0,
    good: 0,
    run: 0,
    v: 0,
    night: -15,
    push: 0,
    wrong: -9,
    over: null as null | "won" | "lost",
    since: 0,
    beat: 0,
    who: new Runner(),
    sent: false,
  }).current;
  const pace = ((trial.twist === "swift" ? 1.16 : 1) * (touch ? 0.6 : 1)) as number;
  const [slow, fast] = trial.red ? [3, 6.2] : [1.8, 4.3];
  const paper = useRef(kept());
  const table = useTable((g, f) => paint(g, f), live);
  const { weight } = table;

  const announce = () => hud.set({ say: say.current("arena.lanterns.word", { w: posts[s.n]!.word }) });
  useEffect(() => {
    hud.set({ left: 1, line: say.current("arena.lanterns.dawn", { n: LONG }) });
    announce();
  }, []);
  // The keyboard of a phone only comes with a field in focus.
  useEffect(() => {
    if (live && touch) field.current?.focus({ preventScroll: true });
  }, [live, touch]);

  const finish = (won: boolean) => {
    if (s.over) return;
    s.over = won ? "won" : "lost";
    s.since = s.clock;
    if (won) {
      hud.add(400 + Math.max(0, s.run - s.night) * 20);
      sound.play("level");
    } else {
      tune.cut();
      weight.shake(14);
    }
  };
  const type = (raw: string) => {
    if (!live || s.over) return;
    for (const c of plain(raw)) {
      if (!/[a-z]/.test(c)) continue;
      const w = posts[s.n]!;
      s.keys++;
      if (c !== w.bare[s.i]) {
        s.wrong = s.clock;
        s.who.trip = 1;
        w.clean = false;
        hud.set({ combo: 0 });
        tune.wrong();
        weight.shake(3);
        continue;
      }
      s.good++;
      s.i++;
      hud.add(10 * (1 + Math.min(hud.now.combo, 20) * 0.05));
      tune.key(s.i + (s.n % 3));
      if (s.i < w.bare.length) continue;
      w.lit = s.clock || 0.01;
      const combo = w.clean ? hud.now.combo + 1 : 0;
      hud.add(w.clean ? 15 + w.bare.length * 3 : 0, combo);
      tune.coin(combo);
      if (w.great) {
        s.push = 6;
        tune.drum(0, 0.6);
        weight.shake(5);
      }
      s.n++;
      s.i = 0;
      announce();
    }
  };
  useKeys(live, (e) => {
    if (e.key.length !== 1 || !/\p{L}/u.test(e.key)) return e.key === " ";
    type(e.key);
    return true;
  });

  function paint(g: G, f: Frame) {
    const { w, dt } = f;
    // The part of the window a phone's keyboard leaves.
    const h = Math.min(f.h, visualViewport?.height ?? f.h);
    const phone = w < 700;
    const U = phone ? 23 : Math.min(33, 22 + w / 130);
    const deck = Math.round(h * (h < 460 ? 0.66 : 0.68));
    const k = (phone ? 0.86 : 1.2) * Math.min(1, h / 560);
    s.clock += dt;
    const now = s.clock;
    const here = posts[s.n]!;
    const goal = here.at + s.i;
    if (live && dt) {
      s.v += ((goal - s.run) * 9 - s.v) * Math.min(1, dt * 14);
      if (s.over === "won") s.v = 7;
      s.run = s.over ? s.run + s.v * dt * (s.over === "won" ? 1 : 0.15) : Math.min(goal, s.run + Math.max(0, s.v) * dt);
      s.who.move(dt, now, s.v / 6.5);
      if (s.who.step) weight.sparks(w * 0.33, deck, 3, { color: "#8F887B", speed: 60, aim: -2.6, wide: 1, size: 1.2, life: 0.3 });
      if (!s.over) {
        const f1 = Math.min(1, now / LONG);
        const v = (slow + (fast - slow) * f1) * pace * clamp(now / 3);
        s.night += v * dt - Math.min(s.push, dt * 14);
        s.push = Math.max(0, s.push - dt * 14);
        // It is never far enough to be forgotten.
        s.night = Math.max(s.night, s.run - (phone ? 17 : 25));
        hud.set({ left: Math.round((1 - f1) * 400) / 400, line: say.current("arena.lanterns.dawn", { n: Math.ceil(LONG - now) }) });
        const gap = s.run - s.night;
        if (gap < 7 && now > s.beat) ((s.beat = now + 0.35 + gap * 0.07), tune.drum(0, 0.3), tune.drum(0.14, 0.16));
        if (gap <= 0) finish(false);
        else if (now >= LONG) finish(true);
      } else s.night += (s.over === "lost" ? 13 : -26) * dt;
    }
    if (s.over && now - s.since > (s.over === "won" ? 2.6 : 1.5) && !s.sent) {
      s.sent = true;
      const spent = Math.min(LONG, s.since) || 1;
      end({
        won: s.over === "won",
        facts: [
          { label: say.current("arena.lanterns.lit"), value: String(s.n) },
          { label: say.current("arena.lanterns.speed"), value: say.current("arena.lanterns.wpm", { n: Math.round(s.good / 5 / (spent / 60)) }) },
          { label: say.current("arena.lanterns.clean"), value: `${Math.round((s.good / Math.max(1, s.keys)) * 100)} %` },
        ],
      });
    }

    /* The sky: night, and dawn coming through it. */
    const dawn = s.over === "won" ? clamp(0.62 + (now - s.since) * 0.3) : clamp(now / LONG) ** 2.2 * 0.62;
    const X = s.run * U;
    g.drawImage(paper.current("night", w, h, (q) => nightSky(q, w, h, deck)), 0, 0, w, h);
    if (dawn > 0.01) {
      g.globalAlpha = dawn;
      g.drawImage(paper.current("dawn", w, h, (q) => dawnSky(q, w, h, deck)), 0, 0, w, h);
      g.globalAlpha = 1;
      const up = deck - 20 + (1 - dawn) * 120;
      if (dawn > 0.55) sun(g, w * 0.72, up, Math.min(w, h) * 0.15);
    }
    const far = paper.current("far", w + 420, h, (q) => (peaks(q, w + 420, deck + 24, h * 0.36, 11, { fill: "#141419", line: "rgb(242 237 227 / .2)" }), mist(q, w + 420, deck - h * 0.2, deck + 30, "226 200 178", 0.13)));
    g.drawImage(far, -Math.min(420, X * 0.035), 0, w + 420, h);
    const near = paper.current("near", w + 1100, h, (q) => {
      for (let i = 0; i < 5; i++) ruins(q, (w + 1100) * (0.12 + i * 0.2), deck + 46, (h / 900) * (0.75 + (i % 3) * 0.24), 21 + i, "#0D0D10");
      peaks(q, w + 1100, deck + 40, h * 0.12, 5, { fill: "#0D0D10", line: "rgb(242 237 227 / .16)" });
    });
    g.drawImage(near, -Math.min(1100, X * 0.1), 0, w + 1100, h);

    /* The road. */
    const me = w * (phone ? 0.4 : 0.33);
    const sx = (stone: number) => me + (stone - s.run) * U;
    const arch = Math.round(U * 9);
    const tile = paper.current("arch", arch, h - deck + 40, (q) => archOf(q, arch, h - deck + 40, U));
    for (let x = ((-X % arch) - arch + (me % arch)) % arch; x < w; x += arch) g.drawImage(tile, Math.round(x), deck - 6, arch + 1, h - deck + 40);

    // Lanterns, those that are lit and not yet caught.
    const [from, to] = [s.run - me / U - 14, s.run + (w - me) / U + 8];
    for (const p of posts) {
      if (p.at + p.word.length < from) continue;
      if (p.at > to) break;
      const cx = sx(p.at + p.word.length / 2 - 0.5);
      const taken = s.night > p.at + p.word.length / 2;
      lantern(g, cx, deck, k * (p.great ? 1.35 : 1), p.lit && !taken ? Math.min(1, (now - p.lit) * 5) : 0, p.great, now + p.at);
      if (p.lit && now - p.lit < 0.5) {
        const a = (now - p.lit) / 0.5;
        g.strokeStyle = `rgb(247 178 124 / ${(1 - a) * 0.8})`;
        g.lineWidth = (1 - a) * (p.great ? 12 : 5);
        g.beginPath();
        g.arc(cx, deck - 128 * k * (p.great ? 1.35 : 1), 14 + easeOut(a) * (p.great ? 340 : 90), 0, 7);
        g.stroke();
      }
    }
    // Its letters, one on each stone.
    const size = Math.round(U * 1.18);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const ly = deck + U * 1.02;
    for (let n = Math.max(0, s.n - 4); n < posts.length; n++) {
      const p = posts[n]!;
      if (p.at > to) break;
      for (let i = 0; i < p.word.length; i++) {
        const x = sx(p.at + i);
        if (x < -U || x > w + U) continue;
        const done = n < s.n || (n === s.n && i < s.i);
        const mine = n === s.n && i === s.i;
        if (mine) {
          const shake = now - s.wrong < 0.25 ? Math.sin(now * 70) * 4 : 0;
          g.fillStyle = now - s.wrong < 0.25 ? "#D7263D" : "#F2EDE3";
          g.fillRect(x - U * 0.47 + shake, deck + U * 0.3, U * 0.94, U * 1.5);
          g.fillStyle = now - s.wrong < 0.25 ? "#fff" : "#0E0E10";
        } else g.fillStyle = done ? "#F7B27C" : n === s.n ? "#F2EDE3" : p.great ? "#E2CD9F" : "#CFC9BE";
        g.globalAlpha = done ? 0.75 : mine || n === s.n ? 1 : n === s.n + 1 ? 0.9 : 0.62;
        g.font = `${n === s.n ? 800 : 650} ${size}px Archivo, sans-serif`;
        g.fillText(p.word[i]!, x, ly);
        g.globalAlpha = 1;
      }
    }

    // Him, and the light he carries.
    g.save();
    g.translate(me, deck);
    g.scale(k, k);
    if (s.over === "lost") g.globalAlpha = Math.max(0, 1 - (now - s.since) * 1.6);
    s.who.draw(g, now);
    g.restore();
    g.globalCompositeOperation = "lighter";
    const glow = paper.current("glow", 256, 256, halo);
    const z = 300 * k;
    g.drawImage(glow, me + s.who.lamp.x * k - z / 2, deck + s.who.lamp.y * k - z / 2, z, z);
    g.globalCompositeOperation = "source-over";

    weight.draw(g, dt, 400);
    dark(g, sx(s.night), w, h, deck, now, clamp(1 - (s.run - s.night) / 14), k);
  }

  return (
    <>
      <canvas
        ref={table.ref}
        className="gate-table"
        aria-hidden="true"
        onPointerDown={(e) => {
          if (!touch) return;
          e.preventDefault();
          field.current?.focus({ preventScroll: true });
        }}
      />
      {touch && (
        <input
          ref={field}
          className="gate-field"
          aria-label={t("arena.lanterns.box")}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="next"
          inputMode="text"
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onInput={(e) => {
            const box = e.currentTarget;
            const got = box.value;
            box.value = "";
            type(got);
          }}
        />
      )}
      {touch && live && !open && <p className="gate-tap title">{t("arena.lanterns.tap")}</p>}
    </>
  );
}

/* ── The country ── */

function nightSky(g: G, w: number, h: number, deck: number) {
  dusk(g, w, h, [[0, "#0B0B12"], [0.55, "#14141C"], [1, "#1A171B"]]);
  stars(g, w, deck * 0.9, 190, 8);
  const r = Math.min(w, h) * 0.13;
  moon(g, w * (w < 700 ? 0.78 : 0.2), h * 0.27, r, { halo: "185 198 236", lines: 74 });
  clouds(g, w, h * 0.14, h * 0.5, 4, 6, "#121218");
}
function dawnSky(g: G, w: number, h: number, deck: number) {
  dusk(g, w, h, [[0, "#1D1A2A"], [0.3, "#4A2A38"], [0.52, "#A9453B"], [0.66, "#EE8A3A"], [0.72, "#F7C98F"], [1, "#6B3A33"]]);
  clouds(g, w, h * 0.12, deck * 0.86, 14, 9, "#5A2B36");
}
function sun(g: G, x: number, y: number, r: number) {
  const l = g.createRadialGradient(x, y, r * 0.4, x, y, r * 3.4);
  l.addColorStop(0, "rgb(255 236 204 / .85)");
  l.addColorStop(0.25, "rgb(247 178 124 / .4)");
  l.addColorStop(1, "rgb(247 178 124 / 0)");
  g.fillStyle = l;
  g.fillRect(x - r * 3.4, y - r * 3.4, r * 6.8, r * 6.8);
  g.fillStyle = "#FFF3DC";
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}
function halo(g: G) {
  const l = g.createRadialGradient(128, 128, 2, 128, 128, 128);
  l.addColorStop(0, "rgb(247 178 124 / .75)");
  l.addColorStop(0.18, "rgb(238 138 58 / .3)");
  l.addColorStop(0.5, "rgb(238 138 58 / .09)");
  l.addColorStop(1, "rgb(238 138 58 / 0)");
  g.fillStyle = l;
  g.fillRect(0, 0, 256, 256);
}
/** One arch of the causeway: the paved edge the letters stand on, the vault, the mist far below. */
function archOf(g: G, w: number, h: number, U: number) {
  const band = U * 2.1;
  g.fillStyle = "#1E1D21";
  g.fillRect(0, 6, w + 1, band);
  g.fillStyle = "#6B6760";
  g.fillRect(0, 4, w + 1, 3);
  g.strokeStyle = "rgb(242 237 227 / .1)";
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= 9; i++) (g.moveTo(i * U + 0.5, 8), g.lineTo(i * U + 0.5, band + 4));
  g.stroke();
  g.fillStyle = "#0E0E11";
  const pier = w * 0.13;
  const p = new Path2D();
  p.rect(0, band + 4, w + 1, h);
  const v = new Path2D();
  v.moveTo(pier, h + 10);
  v.lineTo(pier, band + 20 + w * 0.32);
  v.bezierCurveTo(pier, band + 20 + w * 0.08, w * 0.34, band + 20, w / 2, band + 18);
  v.bezierCurveTo(w * 0.66, band + 20, w - pier, band + 20 + w * 0.08, w - pier, band + 20 + w * 0.32);
  v.lineTo(w - pier, h + 10);
  v.closePath();
  p.addPath(v);
  g.fill(p, "evenodd");
  g.save();
  g.clip(p, "evenodd");
  g.strokeStyle = "rgb(242 237 227 / .15)";
  g.beginPath();
  for (let y = band + 12; y < h; y += 11) (g.moveTo(0, y), g.lineTo(w, y));
  for (let y = band + 12, i = 0; y < h; y += 11, i++) for (let x = (i % 2) * 14; x < w; x += 28) (g.moveTo(x, y), g.lineTo(x, y + 11));
  g.stroke();
  g.restore();
  g.strokeStyle = "rgb(242 237 227 / .5)";
  g.lineWidth = 1.6;
  g.stroke(v);
  g.fillStyle = "rgb(242 237 227 / .35)";
  g.fillRect(0, band + 4, w + 1, 1.4);
  const m = g.createLinearGradient(0, band + 30, 0, h);
  m.addColorStop(0, "rgb(20 18 22 / 0)");
  m.addColorStop(1, "rgb(34 29 33 / .96)");
  g.fillStyle = m;
  g.fillRect(0, band + 30, w + 1, h);
}
/** A stone post with a paper lantern: dull while it waits. */
function lantern(g: G, x: number, y: number, k: number, lit: number, great: boolean, t: number) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.fillStyle = "#141417";
  g.strokeStyle = "#8F887B";
  g.lineWidth = 1.2;
  g.fillRect(-4, -150, 8, 150);
  g.beginPath();
  g.moveTo(3.4, -150);
  g.lineTo(3.4, 0);
  g.stroke();
  g.beginPath();
  g.moveTo(-30, -148);
  g.quadraticCurveTo(0, -172, 30, -148);
  g.lineTo(24, -146);
  g.quadraticCurveTo(0, -160, -24, -146);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillRect(-9, -8, 18, 8);
  // The paper body hangs in front of the post.
  g.translate(0, -146);
  g.rotate(Math.sin(t * 1.5) * 0.05);
  const [rx, ry] = [17, 21];
  if (lit) {
    g.globalCompositeOperation = "lighter";
    const l = g.createRadialGradient(0, 24, 4, 0, 24, 120);
    l.addColorStop(0, `rgb(247 178 124 / ${0.62 * lit})`);
    l.addColorStop(0.3, `rgb(238 138 58 / ${0.2 * lit})`);
    l.addColorStop(1, "rgb(238 138 58 / 0)");
    g.fillStyle = l;
    g.fillRect(-120, -96, 240, 240);
    g.globalCompositeOperation = "source-over";
  }
  g.fillStyle = lit ? (great ? "#FFDDA0" : "#F7B27C") : great ? "#3A2F1C" : "#26252A";
  g.beginPath();
  g.ellipse(0, 24, rx, ry, 0, 0, 7);
  g.fill();
  if (lit) {
    g.fillStyle = "rgb(255 243 220 / .85)";
    g.beginPath();
    g.ellipse(0, 27, rx * 0.5, ry * 0.55, 0, 0, 7);
    g.fill();
  }
  g.strokeStyle = lit ? "#8A4A1C" : great ? "#A58A5C" : "#8F887B";
  g.lineWidth = 0.9;
  g.beginPath();
  for (let i = -2; i <= 2; i++) (g.moveTo(-rx * Math.sqrt(1 - (i / 3) ** 2), 24 + i * 7), g.quadraticCurveTo(0, 27 + i * 7, rx * Math.sqrt(1 - (i / 3) ** 2), 24 + i * 7));
  g.stroke();
  g.beginPath();
  g.ellipse(0, 24, rx, ry, 0, 0, 7);
  g.stroke();
  g.fillStyle = "#0E0E10";
  g.fillRect(-8, 1, 16, 4);
  g.fillRect(-8, 43, 16, 4);
  g.restore();
}
/** What runs behind: a wall of ink with fingers, and eyes that open when it comes close. */
function dark(g: G, x: number, w: number, h: number, deck: number, t: number, close: number, k: number) {
  if (x < -150) return;
  const q = life() ? t : 0;
  const edge = (y: number, off: number) => x - off + Math.sin(y * 0.021 + q * 2.1) * 17 + Math.sin(y * 0.047 - q * 3.3) * 9 + 46 * Math.exp(-(((y - deck + 60 * k) / (h * 0.24)) ** 2));
  const wall = (off: number) => {
    const p = new Path2D();
    p.moveTo(-60, -40);
    for (let y = -40; y <= h + 60; y += 16) p.lineTo(edge(y, off), y);
    p.lineTo(-60, h + 60);
    p.closePath();
    return p;
  };
  g.fillStyle = "rgb(5 5 6 / .5)";
  g.fill(wall(-22));
  g.fillStyle = "#050506";
  g.fill(wall(0));
  g.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    g.strokeStyle = `rgb(242 237 227 / ${0.3 - i * 0.04})`;
    g.stroke(wall(3 + i * i * 2.4 + i * 5));
  }
  // The hands.
  g.lineCap = "round";
  g.lineJoin = "round";
  for (let i = 0; i < 3; i++) {
    const y = deck - (150 - i * 52) * k;
    const reach = (18 + 58 * close + Math.sin(q * (3 + i) + i * 2) * 10) * k;
    const x0 = edge(y, 12);
    const [hx, hy] = [x0 + reach, y + Math.sin(q * 2.6 + i) * 7];
    g.strokeStyle = "#050506";
    g.lineWidth = 13 * k;
    g.beginPath();
    g.moveTo(x0 - 20, y + 12);
    g.quadraticCurveTo(x0 + reach * 0.5, y + 14, hx, hy);
    g.stroke();
    for (let d = 0; d < 4; d++) {
      const a = -0.62 + d * 0.4 + Math.sin(q * 5 + d + i) * 0.1;
      const long = (22 + 8 * Math.sin(d * 2.2 + 1)) * k * (0.75 + close * 0.5);
      g.lineWidth = 4.6 * k;
      g.beginPath();
      g.moveTo(hx, hy);
      g.quadraticCurveTo(hx + Math.cos(a) * long * 0.6, hy + Math.sin(a) * long * 0.6 - 6 * k, hx + Math.cos(a + 0.35) * long, hy + Math.sin(a + 0.35) * long);
      g.stroke();
    }
  }
  if (x < 20) return;
  for (let i = 0; i < 6; i++) {
    const y = deck - h * 0.5 + ((i * 97) % 100) * h * 0.0052;
    const ex = x - 44 - ((i * 61) % 90) * 1.3;
    const lid = clamp(Math.sin(q * 0.9 + i * 1.7) * 3 + 1.6 + close);
    if (ex < -20 || lid <= 0) continue;
    g.fillStyle = i % 3 ? "#D7263D" : "#F0707F";
    for (const m of [-1, 1]) {
      g.beginPath();
      g.moveTo(ex + m * 5 * k, y);
      g.quadraticCurveTo(ex + m * 13 * k, y - 7 * lid * k, ex + m * 21 * k, y - 4 * k);
      g.quadraticCurveTo(ex + m * 12 * k, y + 4 * lid * k, ex + m * 5 * k, y);
      g.fill();
    }
  }
}

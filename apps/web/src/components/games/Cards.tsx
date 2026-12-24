import type { XpChange } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { queryClient, useBosses } from "../../lib/queries";
import { sound } from "../../lib/sound";
import { emitXp } from "../../lib/xp";
import { life } from "../realm/alive";
import { BEASTS, GROUND, H, W, beastOf, type BeastId, type Mood } from "../realm/spells/bosses";
import { clouds, dusk, grass, mist, moon, peaks, stars } from "./backdrop";
import { table as deal, type Card, type Round } from "./deal";
import { rng, type GameProps } from "./gates";
import { HERO, Swordsman } from "./swordsman";
import { kept, useKeys, useTable, type Frame, type G } from "./table";
import { tune } from "./tunes";
import "./cards.css";

/**
 * The duel of cards: a card of yours, three answers, a beast that gathers its blow while you think.
 * Cards that are due are really reviewed; the others are only there to practise.
 */
const CARDS = 10;
const KIN: BeastId[] = ["lich", "wyrm", "hydra", "wyvern", "knight", "colossus", "strigoi"];

export default function Cards({ trial, hud, live, end }: GameProps) {
  const t = useT();
  const cards = useQuery({
    queryKey: ["arcade-cards"],
    queryFn: async () => {
      const [due, all] = await Promise.all([api<{ cards: Card[] }>("/api/cards/due?limit=60"), api<{ cards: Card[] }>("/api/cards")]);
      return { due: due.cards, all: all.cards };
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
  }).data;
  const boss = useBosses().data?.find((b) => !b.defeated);
  const rounds = useRef<Round[] | null>(null);
  if (!rounds.current && cards) rounds.current = deal(rng(trial.seed), cards.due, cards.all, CARDS, trial.red ? 4 : 3);
  const list = rounds.current;
  const kind = useMemo(() => (boss ? beastOf(boss.id, boss.stat) : KIN[trial.seed % KIN.length]!), [boss, trial.seed]);

  const [n, setN] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const round = list?.[n];
  const game = useRef({ hearts: trial.twist === "life" ? 1 : 3, hp: CARDS, left: 1, crits: 0, right: 0, reviewed: 0, over: false, missed: [] as { ask: string; answer: string }[], xp: [] as (XpChange | null)[], waits: 0 });
  const g0 = game.current;
  const long = round ? Math.min(21, 5 + (round.ask.length + round.answers.join("").length) * 0.042) * (trial.red ? 0.72 : 1) * (trial.twist === "swift" ? 0.8 : 1) : 1;

  const actors = useRef({
    hero: new Swordsman(-250, 1, HERO),
    mood: { t: 0.6, hp: 1, rage: 0, recoil: 0, strike: 0 } as Mood,
    goal: { recoil: 0, strike: 0 },
    drawn: -1,
    pic: null as HTMLCanvasElement | null,
    picKey: "",
    slash: -9,
    heavy: false,
    hit: 0,
    dead: 0,
    now: 0,
    back: -9,
  });
  const paper = useRef(kept());
  const table = useTable((g, f) => paint(g, f), live);
  const { weight } = table;

  useEffect(() => {
    if (!round) return;
    g0.left = 1;
    hud.set({ hearts: g0.hearts, left: 1, line: t("arena.cards.round", { n: n + 1, m: list!.length }), say: `${round.ask}. ${round.answers.map((a, i) => `${i + 1}: ${a}`).join(". ")}` });
  }, [n, !!round]);

  const over = (won: boolean) => {
    if (g0.over) return;
    g0.over = true;
    const facts = [
      { label: t("arena.cards.found"), value: `${g0.right}/${n + 1}` },
      { label: t("arena.cards.crit"), value: String(g0.crits) },
      { label: t("arena.cards.reviewed"), value: String(g0.reviewed) },
    ];
    setTimeout(() => {
      end({ won, facts, read: g0.missed });
      // The essence of the cards, said once the duel is over.
      g0.xp.forEach((x) => emitXp(x));
      for (const k of ["revision", "cards-due", "exam-revision", "study-ahead", "cards", "study"]) void queryClient.invalidateQueries({ queryKey: [k] });
    }, won ? 1500 : 1000);
  };
  const next = () => {
    if (g0.over) return;
    if (n + 1 >= list!.length) return over(g0.hp < CARDS * 0.35);
    setPicked(null);
    setN(n + 1);
  };
  const answer = (i: number) => {
    if (!round || !live || picked !== null || g0.over) return;
    setPicked(i);
    const a = actors.current;
    const ok = i === round.right;
    const quick = ok && g0.left > 0.55;
    if (round.real) {
      g0.reviewed++;
      // Chosen among three, not recalled: never the best mark.
      api<{ rpg: XpChange | null; goal: XpChange | null }>(`/api/cards/${round.id}/review`, { body: { grade: ok ? (quick ? 4 : 3) : 1 } }).then(
        (r) => g0.xp.push(r.rpg, r.goal),
        () => undefined,
      );
    }
    if (ok) {
      g0.right++;
      if (quick) g0.crits++;
      const combo = hud.now.combo + 1;
      hud.add((120 + g0.left * 130) * (1 + Math.min(combo, 10) * 0.1), combo);
      hud.set({ say: t(quick ? "arena.cards.quick" : "arena.cards.right") });
      g0.hp = Math.max(0, g0.hp - (quick ? 1.5 : 1));
      a.hero.go("through", 800);
      a.slash = a.now;
      a.heavy = quick;
      a.goal = { recoil: quick ? 1 : 0.7, strike: 0 };
      a.back = a.now + 0.45;
      a.mood.hp = g0.hp / CARDS;
      a.mood.rage = a.mood.hp < 0.35 ? 1 : 0;
      tune.cut();
      weight.hold(quick ? 120 : 50);
      weight.shake(quick ? 10 : 5);
      weight.sparks(150, -230, quick ? 60 : 26, { speed: 420, aim: -0.3, wide: 1.8 });
      if (g0.hp <= 0) {
        hud.add(300 + (list!.length - n - 1) * 150);
        a.dead = 0.0001;
        sound.play("slain");
        return over(true);
      }
      g0.waits = window.setTimeout(next, quick ? 620 : 760);
    } else {
      g0.hearts--;
      g0.missed.push({ ask: round.ask, answer: round.answers[round.right]! });
      hud.set({ combo: 0, hearts: g0.hearts, say: t(i < 0 ? "arena.cards.late" : "arena.cards.wrong", { a: round.answers[round.right]! }) });
      a.goal = { recoil: 0, strike: 1 };
      a.back = a.now + 0.5;
      a.hero.go("hurt", 600);
      a.hit = 1;
      sound.play("breath");
      weight.shake(12);
      if (g0.hearts <= 0) over(false);
    }
  };
  useEffect(() => () => clearTimeout(g0.waits), []);
  const cb = useRef(answer);
  cb.current = answer;
  useEffect(() => {
    if (!live || !round || picked !== null) return;
    let last = performance.now();
    const id = setInterval(() => {
      const now = performance.now();
      g0.left = Math.max(0, g0.left - (now - last) / 1000 / long);
      last = now;
      hud.set({ left: g0.left });
      if (!g0.left) cb.current(-1);
    }, 80);
    return () => clearInterval(id);
  }, [live, n, picked, !!round]);

  const missed = picked !== null && round && picked !== round.right;
  useKeys(live, (e) => {
    if (e.repeat) return;
    if (missed && (e.key === "Enter" || e.key === " " || /^(Arrow|[1-4])/.test(e.key))) return next(), true;
    const way = { ArrowLeft: 0, ArrowUp: 1, ArrowRight: 2, ArrowDown: 3 }[e.key];
    const digit = /^(Digit|Numpad)([1-4])$/.exec(e.code);
    const i = way ?? (digit ? Number(digit[2]) - 1 : -1);
    if (i >= 0 && round && i < round.answers.length) return answer(i), true;
  });

  function paint(g: G, f: Frame) {
    const { w, h, t: now, dt } = f;
    const a = actors.current;
    a.now = now;
    const phone = w < 700;
    const base = phone ? h * 0.46 : h * 0.62;
    const k = Math.min(base / 612, w / (phone ? 640 : 1100));
    // The beast leans in as your time runs out.
    if (now > a.back) a.goal = { recoil: 0, strike: picked === null && live ? Math.max(0, 0.45 - g0.left) * 0.7 : 0 };
    const m = a.mood;
    m.recoil += (a.goal.recoil - m.recoil) * Math.min(1, dt * (a.goal.recoil > m.recoil ? 26 : 6));
    m.strike += (a.goal.strike - m.strike) * Math.min(1, dt * (a.goal.strike > m.strike ? 9 : 5));
    m.t += dt;
    if (now > a.back && a.hero.goal !== "guard" && !g0.over) a.hero.go("guard", 120);
    if (g0.over && g0.hearts <= 0) a.hero.go("kneel", 90);
    a.hero.step(dt, now);
    a.hit = Math.max(0, a.hit - dt * 1.6);
    if (a.dead) a.dead = Math.min(1, a.dead + dt / 1.1);

    g.drawImage(
      paper.current(`sky${kind}`, w, h, (q) => {
        dusk(q, w, h, [[0, "#0B0B0D"], [0.5, "#1A1418"], [0.66, "#2C1418"], [0.7, "#0C0B0D"], [1, "#0B0B0D"]]);
        stars(q, w, base * 0.7, 110, 31);
        moon(q, w * (phone ? 0.68 : 0.63), base * 0.45, Math.min(w * 0.3, base * 0.4), { halo: "185 198 236" });
        clouds(q, w, base * 0.3, base * 0.86, 23, 6, "#17131A");
        peaks(q, w, base - 6, base * 0.24, 12, { fill: "#141117" });
        mist(q, w, base * 0.75, base, "185 198 236", 0.1);
        q.fillStyle = "#0B0A0C";
        q.fillRect(0, base, w, h - base);
        q.fillStyle = "rgb(242 237 227 / .2)";
        q.fillRect(0, base, w, 1);
        const r = rng(6);
        q.strokeStyle = "rgb(242 237 227 / .12)";
        q.beginPath();
        for (let i = 0; i < 70; i++) {
          const [x, y] = [r() * w, base + 5 + r() ** 1.5 * (h - base)];
          (q.moveTo(x, y), q.lineTo(x + 14 + r() * 80, y));
        }
        q.stroke();
      }),
      0, 0, w, h,
    );

    g.save();
    g.translate(w / 2 + (phone ? 20 : 0) * k, base);
    g.scale(k, k);
    beast(g, k, now, phone ? 90 : 190);
    g.save();
    g.scale(1.12, 1.12);
    if (phone) g.translate(46, 0);
    g.fillStyle = "rgb(0 0 0 / .5)";
    g.beginPath();
    g.ellipse(a.hero.x + 8, 5, 78, 8, 0, 0, 7);
    g.fill();
    a.hero.draw(g, now);
    g.restore();
    const age = now - a.slash;
    if (age < 0.5) {
      const run = Math.min(1, age / 0.07);
      const thin = (a.heavy ? 1 : 0.6) * Math.max(0, 1 - age / 0.42);
      g.fillStyle = "#F2EDE3";
      g.globalAlpha = Math.max(0, 1 - age / 0.45);
      for (const [x0, y0, x1, y1] of a.heavy ? [[-330, -60, 560, -420], [-150, -430, 480, -60]] : [[-330, -90, 520, -360]]) {
        const [ex, ey] = [x0! + (x1! - x0!) * run, y0! + (y1! - y0!) * run];
        g.beginPath();
        g.moveTo(x0!, y0!);
        g.quadraticCurveTo((x0! + ex) / 2 - 10, (y0! + ey) / 2 - 18 * thin, ex, ey);
        g.quadraticCurveTo((x0! + ex) / 2 + 10, (y0! + ey) / 2 + 18 * thin, x0!, y0!);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    weight.draw(g, dt);
    g.restore();
    if (life()) grass(g, w, phone ? base + 26 : h, now, 5, { n: phone ? 40 : 90, high: phone ? 40 : 90 });
    if (a.hit) {
      const v = g.createLinearGradient(w, 0, 0, 0);
      v.addColorStop(0, `rgb(124 20 35 / ${0.55 * a.hit})`);
      v.addColorStop(1, `rgb(124 20 35 / ${0.2 * a.hit})`);
      g.fillStyle = v;
      g.fillRect(-20, -20, w + 40, h + 40);
    }
  }
  /** Engraving a beast is dear: its picture is made again only when it has moved, twenty times a second at most. */
  function beast(g: G, k: number, now: number, x: number) {
    const a = actors.current;
    const m = a.mood;
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    const key = `${kind}/${m.hp.toFixed(2)}/${m.recoil.toFixed(2)}/${m.strike.toFixed(2)}/${m.rage}/${k.toFixed(2)}`;
    if (!a.pic || (key !== a.picKey && Math.abs(now - a.drawn) > 0.05)) {
      const c = (a.pic ??= document.createElement("canvas"));
      const s = k * dpr;
      const [cw, ch] = [Math.round(W * s), Math.round((H + 60) * s)];
      if (c.width !== cw || c.height !== ch) ((c.width = cw), (c.height = ch));
      const q = c.getContext("2d")!;
      q.setTransform(1, 0, 0, 1, 0, 0);
      q.clearRect(0, 0, cw, ch);
      q.setTransform(-s, 0, 0, s, cw, 50 * s);
      BEASTS[kind].draw(q, m);
      a.picKey = key;
      a.drawn = now;
    }
    if (a.dead >= 1) return;
    const breath = life() ? Math.sin(now * 1.7) * 0.006 : 0;
    g.save();
    g.translate(x + m.recoil * 34 - m.strike * 46, 0);
    g.scale(1, 1 + breath);
    g.globalAlpha = 1 - a.dead;
    if (a.dead) {
      // It comes apart in bands, like a print torn along its lines.
      const n = 26;
      const sh = a.pic.height / n;
      for (let i = 0; i < n; i++) {
        const d = a.dead * a.dead * (60 + 190 * Math.abs(Math.sin(i * 5.1))) * (i % 2 ? 1 : -1);
        g.drawImage(a.pic, 0, i * sh, a.pic.width, sh, -W / 2 + d, -GROUND - 50 + ((H + 60) / n) * i, W, (H + 60) / n);
      }
    } else g.drawImage(a.pic, -W / 2, -GROUND - 50, W, H + 60);
    g.restore();
  }

  const few = cards && !list?.length;
  return (
    <>
      <canvas ref={table.ref} className="gate-table" aria-hidden="true" />
      {few && (
        <div className="duel-few">
          <p className="voice">{t("arena.cards.few")}</p>
          <Link href="/revision" className="pill-red">
            {t("arena.cards.toRevision")}
          </Link>
        </div>
      )}
      {round && (
        <div className="duel" data-many={round.answers.length > 3 || undefined}>
          <div className="duel-foe">
            <span className="duel-hp" role="meter" aria-label={boss?.title ?? t("arena.cards")} aria-valuemin={0} aria-valuemax={CARDS} aria-valuenow={g0.hp}>
              <i style={{ transform: `scaleX(${g0.hp / CARDS})` }} />
            </span>
            {boss && <span className="title">{boss.title}</span>}
          </div>
          <p key={`q${n}`} className="duel-ask paper">
            <span className="title" style={{ fontSize: round.ask.length > 90 ? "1.05rem" : round.ask.length > 44 ? "1.3rem" : undefined }}>
              {round.ask}
            </span>
          </p>
          <div key={`a${n}`} className="duel-answers">
            {round.answers.map((a, i) => (
              <button key={i} type="button" tabIndex={live ? 0 : -1} data-right={(picked !== null && i === round.right) || undefined} data-wrong={(picked === i && i !== round.right) || undefined} data-off={(picked !== null && i !== round.right && picked !== i) || undefined} onClick={() => (missed ? next() : answer(i))}>
                <kbd aria-hidden="true">{["←", "↑", "→", "↓"][i]}</kbd>
                <span style={{ fontSize: a.length > 130 ? "13px" : a.length > 70 ? "14px" : undefined }}>{a}</span>
              </button>
            ))}
          </div>
          {missed && !g0.over && (
            <button type="button" className="pill-ivory duel-next" onClick={next}>
              {t("arena.cards.go")}
            </button>
          )}
        </div>
      )}
    </>
  );
}

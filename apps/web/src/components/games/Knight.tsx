import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../../i18n";
import { sound } from "../../lib/sound";
import { calmMotion } from "../../lib/transition";
import { board as make, guarded, jumps, type Board, type Piece } from "./boards";
import { rng, type GameProps } from "./gates";
import { Man } from "./men";
import { STEP, wayOf } from "./table";
import { tune } from "./tunes";
import "./knight.css";

/**
 * The knight: seven boards. The red king has guards, and every square they see is forbidden. The
 * boards are made from the seed, and each can be won in the number of moves it says.
 */
const BOARDS = 7;
const SECONDS = 110;

export default function Knight({ trial, hud, live, end }: GameProps) {
  const t = useT();
  const boards = useMemo(() => {
    const r = rng(trial.seed);
    return Array.from({ length: BOARDS }, (_, i) => make(r, i + (trial.red ? 3 : 0)));
  }, [trial]);
  const [n, setN] = useState(0);
  const b: Board = boards[n]!;
  const [at, setAt] = useState(b.start);
  const [men, setMen] = useState<Piece[]>(b.men);
  const [moves, setMoves] = useState(0);
  const [seen, setSeen] = useState<number | null>(null);
  const [aim, setAim] = useState(b.start);
  const [won, setWon] = useState(false);
  const game = useRef({ hearts: trial.twist === "life" ? 1 : 3, left: SECONDS / (trial.twist === "swift" ? 1.35 : 1), all: 0, exact: 0, taken: 0, busy: false, over: false, since: 0 });
  const total = useRef(game.current.left);
  const horse = useRef<HTMLSpanElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const size = b.size;
  const danger = useMemo(() => guarded(men, size), [men, size]);
  const reach = useMemo(() => new Set(jumps(at, size)), [at, size]);

  const line = t("arena.knight.board", { n: n + 1, m: BOARDS });
  useEffect(() => hud.set({ hearts: game.current.hearts, line: `${line}. ${t("arena.knight.best", { n: b.best })}`, say: `${line}. ${t("arena.knight.best", { n: b.best })}`, left: game.current.left / total.current }), [n]);

  const over = (win: boolean) => {
    const g = game.current;
    if (g.over) return;
    g.over = true;
    setTimeout(
      () =>
        end({
          won: win,
          facts: [
            { label: t("arena.knight.boards"), value: `${g.taken}/${BOARDS}` },
            { label: t("arena.knight.short2"), value: String(g.exact) },
          ],
        }),
      700,
    );
  };
  useEffect(() => {
    if (!live) return;
    let last = performance.now();
    const id = setInterval(() => {
      const g = game.current;
      const now = performance.now();
      g.left = Math.max(0, g.left - (now - last) / 1000);
      last = now;
      hud.set({ left: g.left / total.current });
      if (!g.left) over(false);
    }, 100);
    return () => clearInterval(id);
  }, [live]);

  const spot = (i: number) => ({ x: i % size, y: Math.floor(i / size) });
  /** It rises, goes over the others and comes down with all its weight. */
  const fly = (from: number, to: number, back = false) => {
    const el = horse.current;
    if (!el || calmMotion()) return Promise.resolve();
    const cell = grid.current!.clientWidth / size;
    const [a, z] = [spot(from), spot(to)];
    const [dx, dy] = [(a.x - z.x) * cell, (a.y - z.y) * cell];
    const run = el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(1)`, easing: "cubic-bezier(.3,0,.5,1)" },
        { transform: `translate(${dx * 0.42}px, ${dy * 0.42 - cell * 0.9}px) scale(1.18) rotate(${dx > 0 ? -7 : 7}deg)`, offset: 0.52, easing: "cubic-bezier(.6,0,.9,.6)" },
        { transform: "translate(0,0) scale(1.06,.88)", offset: 0.86 },
        { transform: "none" },
      ],
      { duration: back ? 200 : 290 },
    );
    return run.finished.then(
      () => undefined,
      () => undefined,
    );
  };
  const go = async (to: number) => {
    const g = game.current;
    if (!live || g.busy || g.over || won || !reach.has(to)) return;
    g.busy = true;
    setAim(to);
    const from = at;
    if (danger.has(to)) {
      // Seen: it goes there, is thrown back, and a life with it.
      setAt(to);
      requestAnimationFrame(() => void fly(from, to));
      await new Promise((r) => setTimeout(r, calmMotion() ? 60 : 300));
      setSeen(to);
      g.hearts--;
      hud.set({ hearts: g.hearts, combo: 0, say: `${t("arena.knight.seen")}. ${t("arena.hurt", { n: g.hearts })}` });
      tune.wrong();
      grid.current?.animate(calmMotion() ? [] : [0, 7, -6, 4, -2, 0].map((d) => ({ translate: `${d}px 0` })), 240);
      await new Promise((r) => setTimeout(r, 420));
      setSeen(null);
      setAt(from);
      setAim(from);
      requestAnimationFrame(() => void fly(to, from, true));
      g.busy = false;
      if (g.hearts <= 0) over(false);
      return;
    }
    const hit = men.find((m) => m.at === to);
    const done = moves + 1;
    setAt(to);
    setMoves(done);
    requestAnimationFrame(() => void fly(from, to));
    await new Promise((r) => setTimeout(r, calmMotion() ? 40 : 250));
    tune.thud(hit ? 0.6 : 0.35);
    if (hit) {
      setMen((l) => l.filter((m) => m !== hit));
      fall(hit, to);
    }
    if (hit?.kind !== "king") {
      g.busy = false;
      return;
    }
    // The king is down.
    setWon(true);
    sound.play("slain");
    g.taken++;
    const exact = done <= b.best;
    if (exact) g.exact++;
    const quick = Math.max(0, 20 - (g.since ? (performance.now() - g.since) / 1000 : 0));
    hud.add(200 + n * 40 + Math.round(quick * 9) + (exact ? 160 : Math.max(0, 80 - (done - b.best) * 25)), exact ? hud.now.combo + 1 : 0);
    hud.set({ say: t(exact ? "arena.knight.exact" : "arena.knight.moves", { n: done }) });
    await new Promise((r) => setTimeout(r, 750));
    if (g.over) return;
    if (n + 1 >= BOARDS) {
      // What is left of the time counts.
      hud.add(g.left * 12);
      return over(true);
    }
    const next = boards[n + 1]!;
    setN(n + 1);
    setMen(next.men);
    setAt(next.start);
    setAim(next.start);
    setMoves(0);
    setWon(false);
    g.since = performance.now();
    g.busy = false;
  };
  useEffect(() => {
    if (live) game.current.since ||= performance.now();
  }, [live]);

  /** A piece taken topples off the board. */
  const fall = (m: Piece, to: number) => {
    const g = grid.current;
    if (!g || calmMotion()) return;
    const cell = g.clientWidth / size;
    const src = g.querySelector<HTMLElement>(`[data-man="${m.at}"]`);
    if (!src) return;
    const ghost = src.cloneNode(true) as HTMLElement;
    ghost.removeAttribute("data-man");
    const { x, y } = spot(to);
    ghost.className = "kn-ghost";
    ghost.style.cssText = `left:${x * cell}px;top:${y * cell}px;width:${cell}px;height:${cell}px`;
    g.append(ghost);
    const way = Math.random() < 0.5 ? -1 : 1;
    ghost.animate(
      [
        { transform: "none", opacity: 1 },
        { transform: `translate(${way * cell * 0.7}px, ${-cell * 0.7}px) rotate(${way * 70}deg)`, opacity: 1, offset: 0.4, easing: "cubic-bezier(.5,0,.9,.5)" },
        { transform: `translate(${way * cell * 1.5}px, ${cell * 1.6}px) rotate(${way * 200}deg) scale(.8)`, opacity: 0 },
      ],
      { duration: m.kind === "king" ? 760 : 520 },
    ).onfinish = () => ghost.remove();
  };

  const key = (e: KeyboardEvent) => {
    const way = wayOf(e.nativeEvent);
    if (way) {
      e.preventDefault();
      // From where it stands, an arrow goes to the next square it can reach that way.
      const [dx, dy] = STEP[way];
      const here = spot(aim);
      const list = [...reach].filter((i) => i !== aim).map((i) => ({ i, ...spot(i) }));
      const ahead = list
        .map((q) => ({ ...q, u: (q.x - here.x) * dx + (q.y - here.y) * dy, v: Math.abs((q.x - here.x) * dy) + Math.abs((q.y - here.y) * dx) }))
        .filter((q) => q.u > 0)
        .sort((p, q) => p.u + p.v * 1.4 - (q.u + q.v * 1.4))[0];
      if (ahead) (setAim(ahead.i), tune.tick());
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      void go(aim);
    }
  };
  useEffect(() => {
    if (live) grid.current?.focus({ preventScroll: true });
  }, [live, n]);

  const say = (i: number) => {
    const m = men.find((q) => q.at === i);
    const bits = [`${"abcdefgh"[i % size]}${size - Math.floor(i / size)}`, i === at ? t("arena.knight.you") : m ? t(`arena.piece.${m.kind}`) : t("arena.knight.empty")];
    if (danger.has(i)) bits.push(t("arena.knight.guarded"));
    if (reach.has(i)) bits.push(t("arena.knight.reach"));
    return bits.join(", ");
  };
  return (
    <div className="kn" data-won={won || undefined}>
      <div className="kn-lean">
        <div ref={grid} key={n} className="kn-board" role="application" tabIndex={0} onKeyDown={key} style={{ "--n": size } as React.CSSProperties} aria-label={`${t("arena.knight.grid")}. ${say(aim)}`}>
          {Array.from({ length: size * size }, (_, i) => {
            const m = men.find((q) => q.at === i);
            const { x, y } = spot(i);
            return (
              <button key={i} type="button" tabIndex={-1} className="kn-cell" data-dark={(x + y) % 2 === 1 || undefined} data-danger={danger.has(i) || undefined} data-reach={reach.has(i) || undefined} data-aim={(aim === i && i !== at) || undefined} data-seen={seen === i || undefined} aria-label={say(i)} onClick={() => void go(i)}>
                {m && (
                  <span className="kn-man" data-man={i} data-king={m.kind === "king" || undefined}>
                    <Man kind={m.kind} />
                  </span>
                )}
              </button>
            );
          })}
          <span ref={horse} className="kn-horse" style={{ left: `${((at % size) / size) * 100}%`, top: `${(Math.floor(at / size) / size) * 100}%` }}>
            <Man kind="knight" own />
          </span>
        </div>
      </div>
      <p className="kn-count" data-over={moves > b.best || undefined}>
        {Array.from({ length: Math.max(b.best, moves) }, (_, i) => (
          <i key={i} data-done={i < moves || undefined} data-more={i >= b.best || undefined} />
        ))}
        <span className="sr-only">{t("arena.knight.moves", { n: moves })}</span>
      </p>
    </div>
  );
}

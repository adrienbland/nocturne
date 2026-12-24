import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { Segmented } from "../../ui";
import { Person } from "../people";
import { Slider } from "../Slider";
import { Star } from "./Atlas";
import "../lab.css";
import "./models.css";
import { fr, percent } from "./api";
import { INK, Lines, useWidth } from "./charts";

/** Five instruments to play with, on one path. Nothing is filmed: each one computes what it shows. */
export function Learn() {
  const t = useT();
  const [at, setAt] = useState(0);
  const [seen, setSeen] = useState<number[]>([0]);
  const go = (i: number) => (setAt(i), setSeen((l) => (l.includes(i) ? l : [...l, i])));
  const [, Now] = PATH[at]!;
  const next = PATH[at + 1];
  return (
    <>
      <p className="voice mb-6 max-w-[62ch] text-[clamp(1rem,1.4vw,1.15rem)] text-ivory-300">{t("md.l.lead")}</p>
      <nav className="mdl-path night" aria-label={t("md.tab.learn")}>
        <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
          <path d={`M${PATH.map((_, i) => `${10 + i * 20} ${i % 2 ? 21 : 9}`).join("L")}`} pathLength="100" />
        </svg>
        <ol>
          {PATH.map(([k], i) => (
            <li key={k} data-low={i % 2 ? true : undefined}>
              <button aria-current={i === at || undefined} onClick={() => go(i)}>
                <Star sign={i === at ? "trained" : seen.includes(i) ? "ready" : "empty"} />
                <span>{t(`md.l.${k}` as MessageKey)}</span>
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div key={at} className="arrive mt-6">
        <Now />
      </div>
      <div className="mt-5 flex justify-end">
        <button className={next ? "pill-ivory" : "pill-line"} onClick={() => go(next ? at + 1 : 0)}>
          {next ? t("md.l.next", { s: t(`md.l.${next[0]}` as MessageKey) }) : t("md.l.first")}
        </button>
      </div>
    </>
  );
}

function Lesson({ k, children, side }: { k: string; children: ReactNode; side?: ReactNode }) {
  const t = useT();
  return (
    <section className="lab-plate lit night grid lg:min-h-[25rem] grid-cols-[minmax(0,1fr)] content-start gap-x-12 gap-y-7 !p-5 sm:!p-8 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <div>
        <h2 className="title text-[1.6rem] leading-tight text-ivory-50">{t(`md.l.${k}` as MessageKey)}</h2>
        <p className="mt-3 max-w-[56ch] text-[15px] leading-relaxed text-ivory-200">{t(`md.l.${k}Lead` as MessageKey)}</p>
        {side}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
function Knob({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block max-w-md">
      <span className="flex items-baseline justify-between gap-3 text-[14.5px] text-ivory-200">
        {label} <span className="num text-ivory-50">{value}</span>
      </span>
      <Slider min={min} max={max} step={1} value={value} label={label} onChange={onChange} />
    </label>
  );
}

/* ── A text becomes pieces ── */

const TEXT =
  "le serveur garde les notes et le modèle apprend les mots des notes. le petit modèle lit une phrase, puis une autre phrase, et il apprend la suite. les mots du serveur, les mots des cours, les mots du petit carnet : tout ce que tu écris devient un exemple. le modèle répond, tu corriges, le modèle apprend. redémarrer le serveur, relire les notes, ranger les dépenses, préparer les cours, écrire les messages. les conteneurs du serveur tournent la nuit et le petit modèle regarde les conteneurs.";
/** The merges of byte-pair encoding, on letters: the most frequent pair is glued, again and again. */
function learnMerges(text: string, most: number): string[] {
  const words = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[\p{L}]+|[^\s\p{L}]/gu) ?? []) words.set(` ${w}`, (words.get(` ${w}`) ?? 0) + 1);
  const list = [...words].map(([w, n]) => ({ p: [...w], n }));
  const out: string[] = [];
  while (out.length < most) {
    const pairs = new Map<string, number>();
    for (const { p, n } of list) for (let i = 0; i + 1 < p.length; i++) pairs.set(`${p[i]}\u0000${p[i + 1]}`, (pairs.get(`${p[i]}\u0000${p[i + 1]}`) ?? 0) + n);
    const best = [...pairs].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
    if (!best || best[1] < 2) break;
    out.push(best[0]);
    const [a, b] = best[0].split("\u0000") as [string, string];
    for (const w of list) w.p = glue(w.p, a, b);
  }
  return out;
}
function glue(p: string[], a: string, b: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < p.length; i++) {
    if (p[i] === a && p[i + 1] === b) (out.push(a + b), i++);
    else out.push(p[i]!);
  }
  return out;
}
function Pieces() {
  const t = useT();
  const merges = useMemo(() => learnMerges(TEXT, 140), []);
  const [text, setText] = useState<string>(t("md.l.tokText"));
  const [n, setN] = useState(60);
  const pieces = useMemo(() => {
    const words = (text.toLowerCase().match(/[\p{L}]+|[^\s\p{L}]/gu) ?? []).map((w) => [` ${w}`].flatMap((x) => [...x]));
    for (const m of merges.slice(0, n)) {
      const [a, b] = m.split("\u0000") as [string, string];
      words.forEach((w, i) => (words[i] = glue(w, a, b)));
    }
    return words.map((w) => w.filter((x) => x !== " "));
  }, [text, n, merges]);
  const last = merges[n - 1]?.split("\u0000");
  return (
    <Lesson k="tok">
      <input className="field w-full" aria-label={t("md.l.tokInput")} value={text} maxLength={120} onChange={(e) => setText(e.target.value)} />
      <div className="mt-6 flex min-h-[7.5rem] flex-wrap content-start gap-x-4 gap-y-2.5">
        {pieces.map((w, i) => (
          <span key={i} className="flex gap-[3px]">
            {w.map((p, j) => (
              <span key={j} className={`rounded-[3px] px-1.5 py-1 font-mono text-[16px] leading-tight ${w.length === 1 && p.trim().length > 1 ? "bg-crimson-500 text-ivory-50" : p.trim().length > 1 ? "bg-ivory-200 text-ink-950" : "border border-ivory-100/35 text-ivory-200"}`}>
                {p.trim()}
              </span>
            ))}
          </span>
        ))}
      </div>
      <p className="num mb-4 mt-4 text-[14.5px] text-ivory-200">
        {t("md.l.tokCount", { n: pieces.flat().length, c: text.length })}
        {last && <span className="ml-3 font-mono text-ivory-400">{`${last[0]!.replace(" ", "·")} + ${last[1]}`}</span>}
      </p>
      <Knob label={t("md.l.tokMerges")} min={0} max={merges.length} value={n} onChange={setN} />
    </Lesson>
  );
}

/* ── Which word looks at which ── */

const SAID = ["Le", "serveur", "chauffe", "car", "il", "travaille"];
/** Written by hand: what a layer of grammar, then one of meaning, would look at. */
const LOOK: Record<number, number[][]> = {
  2: [[1, 8, 1, 0, 0, 0], [5, 3, 4, 0, 0, 0], [1, 7, 3, 1, 0, 0], [0, 0, 6, 2, 1, 4], [0, 3, 1, 1, 2, 6], [0, 1, 0, 2, 7, 2]],
  3: [[0, 7, 1, 0, 1, 0], [0, 3, 4, 0, 1, 3], [0, 5, 2, 1, 1, 4], [0, 0, 4, 1, 0, 5], [0, 9, 1, 0, 1, 1], [0, 6, 3, 0, 2, 1]],
};
function Threads() {
  const t = useT();
  const [box, W] = useWidth();
  const [word, setWord] = useState(4);
  const [layer, setLayer] = useState(3);
  const raw = layer === 1 ? SAID.map((_, j) => Math.exp(-Math.abs(j - word) * 1.1)) : LOOK[layer]![word]!;
  const sum = raw.reduce((a, b) => a + b, 0);
  const w = raw.map((v) => v / sum);
  const small = W < 460;
  const size = small ? 13.5 : 19;
  const wide = SAID.map((s) => s.length * size * 0.56 + (small ? 8 : 22));
  const gap = (W - wide.reduce((a, b) => a + b, 0)) / (SAID.length - 1);
  const mid = SAID.map((_, i) => wide.slice(0, i).reduce((a, b) => a + b, 0) + gap * i + wide[i]! / 2);
  const H = small ? 170 : 230;
  return (
    <Lesson k="att">
      <div ref={box}>
        <svg width={W} height={H + 46} className="block" role="group" aria-label={t("md.l.att")}>
          {SAID.map((_, j) => {
            const [a, b] = [mid[word]!, mid[j]!];
            const up = j === word ? 40 : Math.min(H - 14, 30 + Math.abs(a - b) * 0.55);
            const d = j === word ? `M${a - 9} ${H} C${a - 26} ${H - up} ${a + 26} ${H - up} ${a + 9} ${H}` : `M${a} ${H} C${a} ${H - up * 1.25} ${b} ${H - up * 1.25} ${b} ${H}`;
            return <path key={j} d={d} fill="none" stroke={INK.main} strokeLinecap="round" className="transition-all duration-300 ease-night motion-reduce:transition-none" style={{ strokeWidth: 0.6 + w[j]! * 16, opacity: 0.18 + w[j]! * 0.82 }} />;
          })}
          {SAID.map((s, i) => (
            <g key={i} role="button" tabIndex={0} aria-pressed={i === word} aria-label={s} className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-ivory-50" onClick={() => setWord(i)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setWord(i))}>
              <rect x={mid[i]! - wide[i]! / 2} y={H + 2} width={wide[i]} height={42} rx="4" fill={i === word ? INK.plain : "#1d2c4e"} stroke="transparent" strokeWidth="2" />
              <text x={mid[i]} y={H + 23 + size * 0.34} textAnchor="middle" fontSize={size} fontWeight="600" fill={i === word ? "#0E0E10" : "#E6DFD1"}>
                {s}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Segmented label={t("md.l.attLayer")} value={layer} options={[1, 2, 3].map((n) => [n, `${t("md.l.attLayer")} ${n}`] as const)} onChange={setLayer} />
        <span className="text-[14px] text-ivory-400">{t("md.l.attPick")}</span>
      </div>
      <p className="mt-3 text-[13px] text-ivory-500">{t("md.l.attDrawn")}</p>
    </Lesson>
  );
}

/* ── The error is surprise ── */

const NEXT = ["restart", "run", "ps", "stop", "pull"];
const FROM = [-0.6, 1.4, 0.7, 0.2, 0.5];
function Surprise() {
  const t = useT();
  const [z, setZ] = useState(FROM);
  const soft = (l: number[]) => ((e) => e.map((v) => v / e.reduce((a, b) => a + b, 0)))(l.map(Math.exp));
  const p = soft(z);
  const [past, setPast] = useState<number[]>([-Math.log(soft(FROM)[0]!)]);
  const loss = -Math.log(p[0]!);
  // The real gradient of the error: what was said, minus what should have been.
  const step = () => {
    const next = z.map((v, i) => v - 0.9 * (p[i]! - (i === 0 ? 1 : 0)));
    setZ(next);
    setPast((l) => [...l, -Math.log(soft(next)[0]!)]);
  };
  return (
    <Lesson
      k="loss"
      side={
        <div className="mt-6 flex items-end gap-4 max-lg:hidden">
          <Person size={110} pose={loss < 0.35 ? "cheer" : loss < 1.2 ? "teach" : "think"} cloak="crimson" wise={p[0]!} hold={loss < 1.2 && loss >= 0.35 ? "pointer" : null} />
        </div>
      }
    >
      <p className="font-mono text-[15px] leading-relaxed text-ivory-200">
        {t("md.l.lossText")} <span className="border-b-2 border-crimson-500 px-1 font-semibold text-ivory-50">{NEXT[p.indexOf(Math.max(...p))]}</span>
      </p>
      <ul className="mt-5 grid max-w-xl gap-2">
        {NEXT.map((w, i) => (
          <li key={w} className="num grid grid-cols-[5rem_minmax(0,1fr)_3.2rem] items-center gap-3 text-[14.5px]">
            <span className={`font-mono ${i ? "text-ivory-400" : "font-semibold text-ivory-50"}`}>{w}</span>
            <span className="mdl-bar-rule">
              <span style={{ width: `${Math.max(0.6, p[i]! * 100)}%`, "--ink": i ? INK.plain : INK.main } as CSSProperties} />
            </span>
            <span className="text-right text-ivory-100">{percent(p[i]!)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[13px] text-ivory-400">{t("md.l.lossRight")}</p>
      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        <button className="pill-red" disabled={past.length > 24} onClick={step}>
          {t("md.l.lossStep")}
        </button>
        <button className="pill-ghost" disabled={past.length < 2} onClick={() => (setZ(FROM), setPast([-Math.log(soft(FROM)[0]!)]))}>
          {t("md.l.lossReset")}
        </button>
        <span className="figure num ml-2 text-[1.5rem] text-ivory-50" aria-live="polite">
          {t("md.l.lossNow", { n: fr(loss, 2) })}
        </span>
      </div>
      <div className="mt-5 max-w-xl">{past.length > 1 && <Lines height={150} label={t("md.l.loss")} digits={2} min={0} max={3} xText={(x) => `${t("md.ch.step")} ${Math.round(x)}`} xTicks={[0, past.length - 1]} series={[{ key: "l", label: "", color: INK.main, points: past.map((v, i) => [i, v]) }]} />}</div>
    </Lesson>
  );
}

/* ── Two narrow strips instead of the whole table ── */

const N = 18;
/** The correction to find: the crescent of the house, a little rough. */
const WANT = Array.from({ length: N }, (_, y) =>
  Array.from({ length: N }, (_, x) => {
    const [a, b] = [(x - 8) / 7.4, (y - 8.5) / 7.4];
    const moon = a * a + b * b < 1 && (a - 0.42) ** 2 + (b + 0.08) ** 2 > 0.72;
    return (moon ? 1 : -0.16) + 0.1 * Math.sin(x * 12.9 + y * 78.2);
  }),
);
/** The best strips of each width, found by turning the table on itself (power iteration). */
function strips(m: number[][], most: number) {
  const rest = m.map((r) => [...r]);
  const out: { u: number[]; v: number[] }[] = [];
  for (let k = 0; k < most; k++) {
    let v = Array.from({ length: N }, (_, i) => Math.sin(i * 1.7 + k + 1));
    let u: number[] = [];
    for (let i = 0; i < 60; i++) {
      u = rest.map((r) => r.reduce((s, x, j) => s + x * v[j]!, 0));
      const nu = Math.hypot(...u) || 1;
      u = u.map((x) => x / nu);
      v = v.map((_, j) => rest.reduce((s, r, y) => s + r[j]! * u[y]!, 0));
      const nv = Math.hypot(...v) || 1;
      if (i < 59) v = v.map((x) => x / nv);
    }
    out.push({ u, v });
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) rest[y]![x]! -= u[y]! * v[x]!;
  }
  return out;
}
/** Crimson above, ivory below, the blue of the glass in between. */
const shade = (v: number) => {
  const k = Math.min(1, Math.abs(v)) * (v >= 0 ? 1 : 0.7);
  const to = v >= 0 ? [215, 38, 61] : [230, 223, 209];
  return `rgb(${[27, 42, 74].map((c, i) => Math.round(c + (to[i]! - c) * k)).join(",")})`;
};
function Grid({ cells, x = 0, y = 0, c }: { cells: number[][]; x?: number; y?: number; c: number }) {
  return <g transform={`translate(${x} ${y})`}>{cells.map((r, i) => r.map((v, j) => <rect key={`${i}-${j}`} x={j * c} y={i * c} width={c - 1} height={c - 1} fill={shade(v)} />))}</g>;
}
function Strips() {
  const t = useT();
  const [box, W] = useWidth();
  const [r, setR] = useState(2);
  const all = useMemo(() => strips(WANT, 8), []);
  const used = all.slice(0, r);
  const got = WANT.map((row, y) => row.map((_, x) => used.reduce((s, k) => s + k.u[y]! * k.v[x]!, 0)));
  const total = WANT.flat().reduce((s, v) => s + v * v, 0);
  const left = WANT.flat().reduce((s, v, i) => s + (v - got.flat()[i]!) ** 2, 0);
  const row = W >= 560;
  // Side by side: the table, then the two strips in an angle with their product between them.
  const c = Math.floor(row ? Math.min(15, (W - 60) / (N * 2 + 9)) : Math.min(15, (W - 8) / (N + 9)));
  const big = N * c;
  const x0 = row ? big + 60 : 0;
  const y0 = row ? 0 : big + 44;
  const lane = 8 * c + 8;
  const A = Array.from({ length: N }, (_, y) => used.map((k) => k.u[y]! * 2.4));
  const B = used.map((k) => k.v.map((v) => v / 2.4));
  const word = { fontSize: 12.5, fill: INK.word } as const;
  return (
    <Lesson k="lora" side={<div className="mt-6"><Knob label={t("md.l.loraRank")} min={1} max={8} value={r} onChange={setR} /></div>}>
      <div ref={box}>
        <svg width={W} height={y0 + big + lane + 28} className="block" role="img" aria-label={`${t("md.l.lora")}. ${t("md.l.loraNote", { a: 2 * N * r, b: N * N, p: percent(1 - left / total) })}`}>
          <Grid cells={WANT} c={c} y={row ? lane : 0} />
          <text x={0} y={(row ? lane : 0) + big + 18} {...word}>
            {t("md.l.loraWant")}
          </text>
          <Grid cells={B} c={c} x={x0 + lane} y={y0 + lane - r * c - 6} />
          <Grid cells={A} c={c} x={x0 + lane - r * c - 6} y={y0 + lane} />
          <Grid cells={got} c={c} x={x0 + lane} y={y0 + lane} />
          <text x={x0 + lane} y={y0 + lane + big + 18} {...word}>
            {t("md.l.loraGot")}
          </text>
        </svg>
      </div>
      <p className="num mt-4 max-w-[60ch] text-[15.5px] leading-relaxed text-ivory-100" aria-live="polite">
        {t("md.l.loraNote", { a: 2 * N * r, b: N * N, p: percent(1 - left / total) })}
      </p>
    </Lesson>
  );
}

/* ── To understand or to recite ── */

const shape = (x: number) => 0.62 * Math.sin(x * 2.6 + 0.4) + 0.18 * x;
function points(seed: number) {
  let s = seed * 7919 + 13;
  const roll = () => ((s = (s * 48271) % 2147483647), s / 2147483647);
  const noise = () => (roll() + roll() + roll() - 1.5) * 0.36;
  const make = (n: number, off: number) => Array.from({ length: n }, (_, i) => ((x) => [x, shape(x) + noise()] as [number, number])(-0.97 + (1.94 * (i + off + (roll() - 0.5) * 0.5)) / (n - 1 + off * 2)));
  return { train: make(13, 0), test: make(11, 0.5) };
}
const chebs = (x: number, d: number) => {
  const out = [1, x];
  for (let i = 2; i <= d; i++) out.push(2 * x * out[i - 1]! - out[i - 2]!);
  return out.slice(0, d + 1);
};
/** Least squares, solved by elimination, with a hair of restraint so that it never breaks. */
function fit(data: [number, number][], d: number): (x: number) => number {
  const n = d + 1;
  const m = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  for (const [x, y] of data) {
    const b = chebs(x, d);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) m[i]![j]! += b[i]! * b[j]!;
      m[i]![n]! += b[i]! * y;
    }
  }
  for (let i = 0; i < n; i++) m[i]![i]! += 1e-7;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(m[k]![i]!) > Math.abs(m[p]![i]!)) p = k;
    [m[i], m[p]] = [m[p]!, m[i]!];
    for (let k = 0; k < n; k++) {
      if (k === i) continue;
      const f = m[k]![i]! / m[i]![i]!;
      for (let j = i; j <= n; j++) m[k]![j]! -= f * m[i]![j]!;
    }
  }
  const w = m.map((r, i) => r[n]! / r[i]!);
  return (x) => chebs(x, d).reduce((s, b, i) => s + b * w[i]!, 0);
}
function Supple() {
  const t = useT();
  const [box, W] = useWidth();
  const [d, setD] = useState(4);
  const [seed, setSeed] = useState(4);
  const data = useMemo(() => points(seed), [seed]);
  const err = (f: (x: number) => number, l: [number, number][]) => Math.sqrt(l.reduce((s, [x, y]) => s + (f(x) - y) ** 2, 0) / l.length);
  const marks = useMemo(() => Array.from({ length: 12 }, (_, i) => ((f) => ({ d: i + 1, train: err(f, data.train), test: Math.min(1.2, err(f, data.test)) }))(fit(data.train, i + 1))), [data]);
  const f = useMemo(() => fit(data.train, d), [data, d]);
  const best = marks.reduce((a, b) => (b.test < a.test ? b : a));
  const now = marks[d - 1]!;
  const mood = now.test <= best.test * 1.15 ? "good" : d < best.d ? "stiff" : "loose";
  const H = 270;
  const px = (x: number) => 8 + ((x + 1) / 2) * (W - 16);
  const py = (y: number) => H / 2 - y * (H / 2.6);
  const path = Array.from({ length: 160 }, (_, i) => -1 + (2 * i) / 159)
    .map((x, i) => `${i ? "L" : "M"}${px(x).toFixed(1)} ${Math.max(-60, Math.min(H + 60, py(f(x)))).toFixed(1)}`)
    .join("");
  return (
    <Lesson
      k="over"
      side={
        <div className="mt-6 grid gap-4">
          <Knob label={t("md.l.overFlex")} min={1} max={12} value={d} onChange={setD} />
          <button className="pill-line justify-self-start" onClick={() => setSeed(seed + 1)}>
            {t("md.l.overNoise")}
          </button>
        </div>
      }
    >
      <ul className="mb-2 flex flex-wrap gap-x-5 text-[13px] text-ivory-300">
        <li className="inline-flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-ivory-200" /> {t("md.l.seen")}
        </li>
        <li className="inline-flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-crimson-500" /> {t("md.l.held")}
        </li>
      </ul>
      <div ref={box} className="mdl-scene overflow-hidden bg-[#080d17]">
        <svg width={W} height={H} className="block" role="img" aria-label={t(`md.l.over.${mood}` as MessageKey)}>
          <path d={path} fill="none" stroke={INK.test} strokeWidth="2.5" strokeLinejoin="round" />
          {data.test.map(([x, y], i) => (
            <g key={i}>
              <line x1={px(x)} x2={px(x)} y1={py(y)} y2={Math.max(-60, Math.min(H + 60, py(f(x))))} stroke={INK.main} strokeWidth="1.2" strokeDasharray="2 3" />
              <circle cx={px(x)} cy={py(y)} r="5" fill={INK.main} stroke={INK.back} strokeWidth="2" />
            </g>
          ))}
          {data.train.map(([x, y], i) => (
            <circle key={i} cx={px(x)} cy={py(y)} r="5" fill={INK.plain} stroke={INK.back} strokeWidth="2" />
          ))}
        </svg>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <Person size={72} pose={mood === "good" ? "cheer" : mood === "stiff" ? "slump" : "sleep"} hold={null} cloak={mood === "good" ? "crimson" : "ivory"} />
        <p className="text-[15.5px] leading-relaxed text-ivory-100" aria-live="polite">
          {t(`md.l.over.${mood}` as MessageKey)}
        </p>
      </div>
      <div className="mt-6">
        <Lines
          height={190}
          label={t("md.l.over")}
          digits={2}
          min={0}
          hover={d}
          onHover={(x) => x !== null && setD(Math.max(1, Math.min(12, Math.round(x))))}
          xText={(x) => `${t("md.l.overFlex")} ${Math.round(x)}`}
          xTicks={[1, 12]}
          series={[
            { key: "a", label: t("md.l.overTrain"), color: INK.plain, points: marks.map((m) => [m.d, m.train]) },
            { key: "b", label: t("md.l.overTest"), color: INK.main, points: marks.map((m) => [m.d, m.test]) },
          ]}
        />
      </div>
    </Lesson>
  );
}

const PATH: [string, () => ReactNode][] = [
  ["tok", Pieces],
  ["att", Threads],
  ["loss", Surprise],
  ["lora", Strips],
  ["over", Supple],
];

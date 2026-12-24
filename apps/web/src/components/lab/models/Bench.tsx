import type { LabPlayPart, LabPlayStats, LabWord } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { LoadError, SectionTitle, Segmented, Skeleton } from "../../ui";
import { Balance } from "../Balance";
import { Person } from "../people";
import { percent, useLines, useOllama, usePaper } from "./api";
import { INK, Bars } from "./charts";
import "../lab.css";
import "./models.css";

interface Side {
  words: LabWord[];
  stats: LabPlayStats | null;
  error: string | null;
  busy: boolean;
}
const NONE: Side = { words: [], stats: null, error: null, busy: false };

/** What was preferred without knowing who spoke, on this device: "a|b" gives the votes of a, of b, and the ties. */
const KEPT = "nocturne.lab.blind";
type Votes = Record<string, [number, number, number]>;
const votes = (): Votes => {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? "{}") as Votes;
  } catch {
    return {};
  }
};
const bare = (name: string) => name.replace(/^nocturne-/, "").replace(/:latest$/, "");

type Mode = "one" | "two" | "blind";
/** Two models, the same question, word by word; under each word, how sure it was. Or without their names, to judge fairly. */
export function Bench() {
  const t = useT();
  const models = useOllama();
  const lines = useLines();
  const [names, setNames] = useState<[string, string]>(["", ""]);
  const [prompt, setPrompt] = useState("");
  const [system, setSystem] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("two");
  const [sides, setSides] = useState<[Side, Side]>([NONE, NONE]);
  const [look, setLook] = useState<[number, number] | null>(null);
  /** Who sits behind each glass once the question is asked blind. */
  const [seats, setSeats] = useState<[string, string] | null>(null);
  const [vote, setVote] = useState<0 | 1 | 2 | null>(null);
  const [tally, setTally] = useState(votes);
  const [wanted, setWanted] = useState<{ q: string; a: string } | null>(null);
  const stop = useRef<AbortController | null>(null);
  // Leaving the page stops the answer: the card would work for nobody.
  useEffect(() => () => stop.current?.abort(), []);
  const trained = lines.data?.lines.flatMap((l) => l.versions.filter((v) => v.installed).map((v) => ({ line: l, v }))) ?? [];
  const list = models.data?.filter((m) => !/embed/.test(m.name)) ?? [];
  const mine = list.find((m) => m.name.startsWith("nocturne-"));
  const pick = (i: 0 | 1) => list.find((m) => m.name === names[i])?.name ?? (i === 0 ? (mine ?? list[0])?.name : (list.find((m) => m !== (mine ?? list[0])) ?? list[0])?.name) ?? "";
  const known = trained.find((x) => [pick(0), pick(1)].includes(x.v.installed!)) ?? trained[0];
  const paper = usePaper(known?.v.runId, "bench");
  if (!models.data) return models.isError ? <LoadError onRetry={() => void models.refetch()} /> : <Skeleton className="h-80" />;
  if (!list.length)
    return (
      <div className="lab-plate night flex flex-wrap items-center gap-6">
        <Person size={96} pose="sleep" cloak="ink" />
        <p className="voice max-w-[40ch] text-[1.1rem] text-ivory-200">{t("lab.b.none")}</p>
      </div>
    );
  const busy = sides.some((s) => s.busy);
  const two = mode !== "one";
  const put = (i: 0 | 1, f: (s: Side) => Side) => setSides((o) => (i ? [o[0], f(o[1])] : [f(o[0]), o[1]]));
  /** Names stay hidden from the question to the vote. */
  const hidden = !!seats && vote === null;
  const both = sides.every((s) => s.stats || s.error);

  const run = async (i: 0 | 1, model: string, signal: AbortSignal) => {
    put(i, () => ({ ...NONE, busy: true }));
    try {
      const r = await fetch("/api/lab/play", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", signal, body: JSON.stringify({ model, prompt: prompt.trim(), ...(system?.trim() ? { system: system.trim() } : {}) }) });
      if (!r.ok || !r.body) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? t("common.error"));
      const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        rest += value;
        const parts = rest.split("\n");
        rest = parts.pop()!;
        for (const l of parts) {
          if (!l) continue;
          const p = JSON.parse(l) as LabPlayPart;
          put(i, (s) => ({ ...s, words: p.words ? [...s.words, ...p.words] : s.words, stats: p.stats ?? s.stats, error: p.error ?? s.error }));
        }
      }
    } catch (e) {
      if (!signal.aborted) put(i, (s) => ({ ...s, error: e instanceof Error ? e.message : "?" }));
    }
    put(i, (s) => ({ ...s, busy: false }));
  };
  const go = async () => {
    stop.current?.abort();
    const c = (stop.current = new AbortController());
    const who: [string, string] = mode === "blind" && Math.random() < 0.5 ? [pick(1), pick(0)] : [pick(0), pick(1)];
    setLook(null);
    setVote(null);
    setSeats(mode === "blind" ? who : null);
    setSides([NONE, NONE]);
    // One after the other: side by side they would slow each other down, and the speeds would lie.
    await run(0, who[0], c.signal);
    if (two && !c.signal.aborted) await run(1, who[1], c.signal);
  };
  const choose = (v: 0 | 1 | 2) => {
    if (!seats) return;
    setVote(v);
    const [a, b] = [...seats].sort() as [string, string];
    const at = v === 2 ? 2 : seats[v] === a ? 0 : 1;
    const next = votes();
    const was = next[`${a}|${b}`] ?? [0, 0, 0];
    next[`${a}|${b}`] = was.map((n, i) => (i === at ? n + 1 : n)) as [number, number, number];
    try {
      localStorage.setItem(KEPT, JSON.stringify(next));
    } catch {
      /* the count only lasts for this visit */
    }
    setTally(next);
  };
  const clear = () => (stop.current?.abort(), setSeats(null), setVote(null), setSides([NONE, NONE]), setLook(null));
  /** A question it never read, with the answer that was wanted. */
  const draw = () => {
    const rows = paper.data?.rows ?? [];
    const others = rows.filter((r) => r.prompt !== prompt);
    const r = others[Math.floor(Math.random() * others.length)] ?? rows[0];
    if (!r) return;
    clear();
    setPrompt(r.prompt);
    setWanted({ q: r.prompt, a: r.expected });
  };
  const line = trained.find((x) => [pick(0), pick(1)].includes(x.v.installed!))?.line;
  const counted = Object.entries(tally).filter(([, v]) => v[0] + v[1] + v[2] > 0);
  return (
    <section>
      <SectionTitle>{t("lab.b.title")}</SectionTitle>
      <p className="voice -mt-2 mb-6 max-w-[62ch] text-[clamp(1rem,1.4vw,1.15rem)] text-ivory-300">{t(mode === "blind" ? "md.b.blindLead" : "lab.b.lead")}</p>
      <form className="lab-plate lit night" onSubmit={(e) => (e.preventDefault(), prompt.trim() && !busy && void go())}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label={t("md.b.mode")}
            value={mode}
            options={[
              ["two", t("md.b.two")],
              ["blind", t("md.b.blind")],
              ["one", t("md.b.one")],
            ]}
            onChange={(m) => (clear(), setMode(m))}
          />
          {!!paper.data?.rows.length && (
            <button type="button" className="pill-line" disabled={busy} onClick={draw}>
              {t("md.b.draw")}
            </button>
          )}
        </div>
        <textarea className="field min-h-24 w-full py-3 text-[16px]" value={prompt} maxLength={8000} placeholder={t("lab.m.askHint")} aria-label={t("lab.m.askHint")} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), e.currentTarget.form?.requestSubmit())} />
        {system !== null && <textarea autoFocus className="field mt-2.5 min-h-20 w-full py-3" value={system} maxLength={8000} placeholder={t("lab.m.systemHint")} aria-label={t("lab.m.system")} onChange={(e) => setSystem(e.target.value)} />}
        <div className="mt-3 flex flex-wrap gap-2">
          {busy ? (
            <button type="button" className="pill-line" onClick={() => stop.current?.abort()}>
              {t("lab.m.stop")}
            </button>
          ) : (
            <button className="pill-red" disabled={!prompt.trim()}>
              {t("lab.m.ask")}
            </button>
          )}
          <button type="button" className="pill-ghost" onClick={() => setSystem(system === null ? "" : null)}>
            {t(system === null ? "lab.b.system" : "lab.b.noSystem")}
          </button>
        </div>
        {wanted && wanted.q === prompt && !hidden && sides[0].stats && (
          <p className="mt-4 border-t border-ivory-100/15 pt-3 text-[14.5px] text-ivory-300">
            {t("lab.d.expected")} <span className="whitespace-pre-line font-semibold text-ivory-50">{wanted.a}</span>
          </p>
        )}
      </form>
      <div className={`mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 ${two ? "lg:grid-cols-2" : ""}`}>
        {(two ? ([0, 1] as const) : ([0] as const)).map((i) => {
          const s = sides[i];
          const w = look && look[0] === i ? s.words[look[1]] : null;
          return (
            <div key={i} className="lab-plate lit night" data-won={vote === i || undefined}>
              <div className="flex items-end gap-4">
                <Person size={84} pose={s.busy ? (s.words.length ? "teach" : "think") : vote === i ? "cheer" : s.stats ? "idle" : s.error ? "slump" : "sit"} cloak={hidden ? "ink" : i ? "ivory" : "crimson"} dir={i ? -1 : 1} seed={i * 3} />
                {seats ? (
                  <span key={String(hidden)} className={`mdl-seat ${hidden ? "" : "arrive"}`} data-hidden={hidden || undefined}>
                    {hidden ? t(i ? "md.b.right" : "md.b.left") : bare(seats[i])}
                  </span>
                ) : (
                  <select className="field min-w-0 flex-1" aria-label={t("lab.b.model", { n: i + 1 })} disabled={busy} value={pick(i)} onChange={(e) => setNames((o) => (i ? [o[0], e.target.value] : [e.target.value, o[1]]))}>
                    {list.map((m) => (
                      <option key={m.name} value={m.name}>
                        {m.name.replace(/^nocturne-/, "")} {m.params && `(${m.params})`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="mdl-answer mt-4 min-h-36 whitespace-pre-wrap break-words text-[16px] leading-[1.9] text-ivory-50" aria-live="polite" aria-busy={s.busy}>
                {s.words.map((x, k) =>
                  x.p === undefined ? (
                    x.t
                  ) : (
                    <span
                      key={k}
                      role="button"
                      // Those worth a look are reached by keyboard; all of them would be an endless walk.
                      tabIndex={x.p < 0.9 && x.t.trim() ? 0 : -1}
                      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), e.currentTarget.click())}
                      onClick={() => setLook(look?.[0] === i && look[1] === k ? null : [i, k])}
                      className={`cursor-pointer rounded-sm ${look?.[0] === i && look[1] === k ? "bg-ivory-100 text-ink-950" : "hover:bg-ivory-100/10"}`}
                      // The less sure it was, the redder and thicker the line under the word.
                      style={{ boxShadow: x.p < 0.9 && x.t.trim() ? `inset 0 ${-1 - (1 - x.p) * 2.5}px 0 rgb(215 38 61 / ${0.35 + (1 - x.p) * 0.65})` : undefined }}
                    >
                      {x.t}
                    </span>
                  ),
                )}
                {s.busy && <span className="ml-1 inline-block h-[1.1em] w-[3px] translate-y-[3px] animate-pulse bg-crimson-500 motion-reduce:animate-none" aria-hidden="true" />}
                {s.error && <span className="text-[15px] text-crimson-300">{s.error}</span>}
              </div>
              {w?.alt && (
                <div className="arrive mt-4 border-t border-ivory-100/15 pt-3">
                  <p className="mb-2 text-[13px] text-ivory-300">{t("lab.b.hesitated")}</p>
                  <Bars max={1} text={(p) => (p < 0.01 ? "< 1 %" : percent(p))} rows={w.alt.map(([word, p]) => ({ key: word, label: word.trim() ? word : JSON.stringify(word), value: p, color: word === w.t ? INK.main : INK.plain }))} />
                </div>
              )}
              {s.stats && !hidden && (
                <p className="num mt-3 text-[13px] text-ivory-400">
                  {t("lab.b.speed", { n: s.stats.tokens, s: (s.stats.evalMs ? s.stats.tokens / (s.stats.evalMs / 1000) : 0).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) })}
                  {s.stats.loadMs > 1000 && ` ${t("lab.b.load", { t: Math.round(s.stats.loadMs / 1000) })}`}
                  {s.stats.cut && ` ${t("lab.b.cut")}`}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {hidden && both && !busy && (
        <div className="lab-plate night arrive mt-6 flex flex-wrap items-center justify-center gap-3" role="group" aria-label={t("md.b.which")}>
          <span className="voice w-full text-center text-[1.15rem] text-ivory-50">{t("md.b.which")}</span>
          <button className="pill-ivory" onClick={() => choose(0)}>
            {t("md.b.left")}
          </button>
          <button className="pill-line" onClick={() => choose(2)}>
            {t("md.b.tie")}
          </button>
          <button className="pill-ivory" onClick={() => choose(1)}>
            {t("md.b.right")}
          </button>
        </div>
      )}
      {(counted.length > 0 || mode === "blind") && (
        <section className="mt-14">
          <SectionTitle>{t("md.b.tally")}</SectionTitle>
          {counted.length ? (
            <ul className="grid gap-6 lg:grid-cols-2">
              {counted.map(([k, v]) => {
                const [a, b] = k.split("|") as [string, string];
                return (
                  <li key={k} className="lab-plate night versus">
                    {([a, b] as const).map((n, i) => (
                      <span key={n} className={`min-w-0 self-center ${i ? "order-3 text-right" : ""}`}>
                        <span className="figure num block text-[2.6rem] leading-none text-ivory-50">{v[i]}</span>
                        <span className="mt-1 block break-words text-[14px] text-ivory-200">{bare(n)}</span>
                      </span>
                    ))}
                    <span className="order-2">
                      <Balance lean={(v[1] - v[0]) / Math.max(1, v[0] + v[1])} />
                      <span className="num mt-1 block text-center text-[13px] text-ivory-400">{t("md.b.ties", { n: v[2] })}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="lab-plate night flex flex-wrap items-center gap-x-8 gap-y-4 opacity-90">
              <span className="w-40">
                <Balance lean={0} />
              </span>
              <p className="voice min-w-0 flex-1 basis-64 text-[1.05rem] text-ivory-300">{t("md.b.noTally")}</p>
            </div>
          )}
          {counted.length > 0 && (
            <button
              className="pill-ghost mt-3"
              onClick={() => {
                localStorage.removeItem(KEPT);
                setTally({});
              }}
            >
              {t("md.b.forget")}
            </button>
          )}
        </section>
      )}
      <p className="mt-8 max-w-[68ch] text-[13.5px] leading-relaxed text-ivory-400">
        {t("lab.b.how")} {line && t("lab.b.trained", { name: line.name })}
      </p>
    </section>
  );
}

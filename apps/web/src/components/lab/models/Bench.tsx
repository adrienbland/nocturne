import type { LabPlayPart, LabPlayStats, LabWord } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { LoadError, SectionTitle, Skeleton } from "../../ui";
import { Person } from "../people";
import { percent, useLines, useOllama } from "./api";

interface Side {
  words: LabWord[];
  stats: LabPlayStats | null;
  error: string | null;
  busy: boolean;
}
const NONE: Side = { words: [], stats: null, error: null, busy: false };

/** Two models, the same question, word by word; under each word, how sure it was. */
export function Bench() {
  const t = useT();
  const models = useOllama();
  const lines = useLines();
  const [names, setNames] = useState<[string, string]>(["", ""]);
  const [prompt, setPrompt] = useState("");
  const [system, setSystem] = useState<string | null>(null);
  const [two, setTwo] = useState(true);
  const [sides, setSides] = useState<[Side, Side]>([NONE, NONE]);
  const [look, setLook] = useState<[number, number] | null>(null);
  const stop = useRef<AbortController | null>(null);
  // Leaving the page stops the answer: the card would work for nobody.
  useEffect(() => () => stop.current?.abort(), []);
  if (!models.data) return models.isError ? <LoadError onRetry={() => void models.refetch()} /> : <Skeleton className="h-80" />;
  const list = models.data.filter((m) => !/embed/.test(m.name));
  if (!list.length) return <p className="text-[15px] text-ivory-300">{t("lab.b.none")}</p>;
  const mine = list.find((m) => m.name.startsWith("nocturne-"));
  const pick = (i: 0 | 1) => list.find((m) => m.name === names[i])?.name ?? (i === 0 ? (mine ?? list[0]!).name : (list.find((m) => m !== (mine ?? list[0])) ?? list[0]!).name);
  const busy = sides.some((s) => s.busy);
  const put = (i: 0 | 1, f: (s: Side) => Side) => setSides((o) => (i ? [o[0], f(o[1])] : [f(o[0]), o[1]]));

  const run = async (i: 0 | 1, signal: AbortSignal) => {
    put(i, () => ({ ...NONE, busy: true }));
    try {
      const r = await fetch("/api/lab/play", { method: "POST", headers: { "content-type": "application/json" }, credentials: "same-origin", signal, body: JSON.stringify({ model: pick(i), prompt: prompt.trim(), ...(system?.trim() ? { system: system.trim() } : {}) }) });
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
    setLook(null);
    setSides([NONE, NONE]);
    // One after the other: side by side they would slow each other down, and the speeds would lie.
    await run(0, c.signal);
    if (two && !c.signal.aborted) await run(1, c.signal);
  };
  const line = lines.data?.lines.find((l) => l.versions.some((v) => v.installed && [pick(0), pick(1)].includes(v.installed)));
  return (
    <section>
      <SectionTitle>{t("lab.b.title")}</SectionTitle>
      <p className="-mt-1 mb-5 max-w-[68ch] text-[14.5px] leading-relaxed text-ivory-400">{t("lab.b.lead")}</p>
      <form onSubmit={(e) => (e.preventDefault(), prompt.trim() && !busy && void go())}>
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
          <button type="button" className="pill-ghost" onClick={() => setTwo(!two)}>
            {t(two ? "lab.b.one" : "lab.b.two")}
          </button>
          <button type="button" className="pill-ghost" onClick={() => setSystem(system === null ? "" : null)}>
            {t(system === null ? "lab.b.system" : "lab.b.noSystem")}
          </button>
        </div>
      </form>
      <div className={`mt-9 grid gap-x-10 gap-y-10 ${two ? "lg:grid-cols-2" : ""}`}>
        {(two ? ([0, 1] as const) : ([0] as const)).map((i) => {
          const s = sides[i];
          const w = look && look[0] === i ? s.words[look[1]] : null;
          return (
            <div key={i} className="min-w-0">
              <div className="flex items-end gap-3">
                <Person size={64} pose={s.busy ? (s.words.length ? "teach" : "think") : s.stats ? "idle" : s.error ? "slump" : "sit"} cloak={i ? "ivory" : "crimson"} dir={i ? -1 : 1} seed={i * 3} />
                <select className="field min-w-0 flex-1" aria-label={t("lab.b.model", { n: i + 1 })} disabled={busy} value={pick(i)} onChange={(e) => setNames((o) => (i ? [o[0], e.target.value] : [e.target.value, o[1]]))}>
                  {list.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name.replace(/^nocturne-/, "")} {m.params && `(${m.params})`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mt-4 min-h-28 whitespace-pre-wrap break-words border-l-2 border-ink-600 pl-4 text-[16px] leading-[1.9] text-ivory-50" aria-live="polite" aria-busy={s.busy}>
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
                <div className="panel-quiet mt-4 rounded-lg px-4 py-3.5">
                  <p className="mb-2 text-[13px] text-ivory-400">{t("lab.b.hesitated")}</p>
                  <ul className="grid gap-1.5">
                    {w.alt.map(([word, p]) => (
                      <li key={word} className="num grid grid-cols-[7rem_1fr_3.2rem] items-center gap-3 text-[14px]">
                        <span className={`truncate ${word === w.t ? "font-semibold text-ivory-50" : "text-ivory-300"}`}>{word.trim() ? word : JSON.stringify(word)}</span>
                        <span className="h-2 overflow-hidden rounded-sm bg-ink-800">
                          <span className={`block h-full ${word === w.t ? "bg-crimson-500" : "bg-ivory-400"}`} style={{ width: `${Math.max(1, p * 100)}%` }} />
                        </span>
                        <span className="text-right text-ivory-300">{p < 0.01 ? "< 1 %" : percent(p)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {s.stats && (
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
      <p className="mt-8 max-w-[68ch] text-[13.5px] leading-relaxed text-ivory-400">
        {t("lab.b.how")} {line && t("lab.b.trained", { name: line.name })}
      </p>
    </section>
  );
}

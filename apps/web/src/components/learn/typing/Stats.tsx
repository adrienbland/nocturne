import type { KeyStat, TypingOverview, TypingProgress } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Choice } from "../Choice";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { usePrefs } from "../../../lib/prefs";
import { Empty, SectionTitle, Skeleton, Stat } from "../../ui";
import { byFinger } from "./advice";
import { book } from "./books";
import { COLOURS, FINGERS, KEY, strokesFor, type Finger } from "./keyboard";
import { Keyboard, type Tint } from "./Keyboard";
import { weaknesses } from "./lessons";
import { Pairs } from "./Pairs";
import { lessonName } from "./Path";
import { GAMES, type Game } from "./plans";
import { keyName } from "./Results";
import { fingersBefore } from "./progress";
import { CODE_LANGS, type CodeLang } from "./snippets";
import { Calendar, Goals, Weeks } from "./Weeks";

/** The characters added up on the key that types them ("e", "E", "ê" are three keys and one). */
function perKey(keys: KeyStat[]) {
  const m = new Map<string, { hits: number; misses: number; ms: number; timed: number }>();
  for (const k of keys) {
    const code = strokesFor(k.key).at(-1)?.code;
    if (!code) continue;
    const s = m.get(code) ?? { hits: 0, misses: 0, ms: 0, timed: 0 };
    s.hits += k.hits;
    s.misses += k.misses;
    s.ms += k.ms;
    s.timed += k.timed;
    m.set(code, s);
  }
  return m;
}

export function Stats({ data, onWeak, onPairs }: { data: TypingOverview; onWeak?: () => void; onPairs?: (pairs: string[]) => void }) {
  const t = useT();
  const { lang } = usePrefs();
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(lang, { day: "numeric", month: "short" });
  const progress = useQuery({ queryKey: ["learn", "typing", "progress"], queryFn: () => api<TypingProgress>("/api/learn/typing/progress"), staleTime: 60_000 }).data;
  const before = useMemo(() => (progress ? fingersBefore(progress.keys, Date.now()) : new Map<Finger, number>()), [progress]);
  const [by, setBy] = useState<"errors" | "latency">("errors");
  const keys = useMemo(() => perKey(data.keys), [data.keys]);
  const tint = useMemo(() => {
    const out = new Map<string, Tint>();
    const lat = [...keys.values()].filter((s) => s.timed > 2).map((s) => s.ms / s.timed).sort((a, b) => a - b);
    const [lo, hi] = [lat[Math.floor(lat.length * 0.1)] ?? 0, lat[Math.floor(lat.length * 0.95)] ?? 1];
    for (const [code, s] of keys) {
      const n = s.hits + s.misses;
      const rate = s.misses / n;
      const ms = s.timed ? s.ms / s.timed : null;
      const level = by === "errors" ? Math.min(1, rate / 0.2) : ms === null || hi <= lo ? 0 : Math.min(1, Math.max(0, (ms - lo) / (hi - lo)));
      const k = KEY.get(code)!;
      const name = k.label ?? (code === "Space" ? t("typing.space") : (k.base ?? ""));
      out.set(code, { level, title: t("typing.keyTitle", { key: name, rate: Math.round(rate * 100), ms: ms === null ? "–" : Math.round(ms), n }) });
    }
    return out;
  }, [keys, by, t]);
  if (!data.recent.length) return <Empty title={t("typing.noStats")}>{t("typing.noStatsLead")}</Empty>;
  const fingers = byFinger(data.keys);
  const weak = weaknesses(data.keys).slice(0, 6);
  const slowest = Math.max(1, ...fingers.map((f) => f.latency ?? 0), ...before.values());
  const best = Math.max(0, ...data.bests.filter((b) => b.mode !== "perfect").map((b) => b.wpm));
  const last = data.days[data.days.length - 1]!;
  return (
    <div className="space-y-14">
      <div className="flex flex-wrap gap-x-12 gap-y-6">
        <Stat value={best ? Math.round(best) : "–"} unit={t("typing.wpm")} label={t("typing.best")} />
        <Stat value={Math.round(last.wpm)} unit={t("typing.wpm")} label={t("typing.lastDay", { d: day(last.date) })} />
        <Stat value={data.streak} label={t(data.streak === 1 ? "typing.streak1" : "typing.streakN")} />
        <Stat value={data.bestStreak} label={t("typing.bestStreak")} />
        {data.fingers.answered > 0 && <Stat value={`${Math.round(data.fingers.kept * 100)} %`} label={t("typing.fingersKept", { n: data.fingers.answered })} />}
      </div>

      <Goals data={data} progress={progress} />
      {progress ? (
        <>
          <Weeks progress={progress} />
          <Calendar progress={progress} goal={data.goals.minutes} />
        </>
      ) : (
        <Skeleton className="h-64" />
      )}

      <section>
        <SectionTitle
          action={
            <Choice
              label={t("typing.heatmap")}
              value={by}
              options={[
                ["errors", t("typing.errors")],
                ["latency", t("typing.latency")],
              ]}
              onChange={setBy}
            />
          }
        >
          {t("typing.heatmap")}
        </SectionTitle>
        <div className="overflow-x-auto scrollbar-thin">
          <Keyboard tint={tint} label={t("typing.heatmap")} className="min-w-[620px] max-w-[900px]" />
        </div>
        <p className="mt-3 flex items-center gap-2 text-[13px] text-ivory-400">
          {t(by === "errors" ? "typing.fewErrors" : "typing.fast")}
          <span className="flex overflow-hidden rounded-[2px]" aria-hidden="true">
            {[0, 0.25, 0.5, 0.75, 1].map((v) => (
              <span key={v} className="h-3 w-6" style={{ background: `color-mix(in srgb, #D7263D ${v * 92}%, #17171A)` }} />
            ))}
          </span>
          {t(by === "errors" ? "typing.manyErrors" : "typing.slow")}
        </p>
        <h3 className="mb-1 mt-6 text-sm text-ivory-400">{t("typing.weakKeys")}</h3>
        {weak.length ? (
          <ul className="grid gap-x-12 sm:grid-cols-2">
            {weak.map((k) => (
              <li key={k.key} className="row num flex h-10 items-center gap-4 text-sm">
                <span className="w-14 font-mono text-[17px] text-ivory-50">{keyName(k.key, t)}</span>
                <span className="flex-1 text-ivory-300">{t("typing.missRate", { n: Math.round(k.missRate * 100) })}</span>
                <span className="text-ivory-400">{k.latency ? `${Math.round(k.latency)} ms` : ""}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ivory-500">{t("typing.notEnough")}</p>
        )}
        {onWeak && weak.length > 0 && (
          <button className="pill-line mt-4" onClick={onWeak}>
            {t("typing.trainWeak")}
          </button>
        )}
      </section>

      <Pairs stats={data.pairs} onTrain={onPairs} />

      <section>
        <SectionTitle>{t("typing.byFinger")}</SectionTitle>
        <ul className="grid gap-x-12 md:grid-cols-2 md:grid-flow-col md:grid-rows-4">
          {FINGERS.filter((f) => f[1] !== "t").map((f) => {
            const s = fingers.find((x) => x.finger === f);
            return (
              <li key={f} className="flex items-center gap-3 py-2">
                <span className="size-3 shrink-0 rounded-full" style={{ background: COLOURS[f].screen }} />
                <span className="w-32 shrink-0 text-sm text-ivory-200">{t(`typing.finger.${f}`)}</span>
                <span className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-r-[4px]">
                  <span className="hatch absolute inset-0 text-ink-600" />
                  <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ background: COLOURS[f].screen, width: `${(100 * (s?.latency ?? 0)) / slowest}%` }} />
                  {before.has(f) && <span className="absolute inset-y-0 w-[3px] bg-ivory-50 shadow-[0_0_0_1px_#0E0E10]" title={t("typing.fingerBefore", { ms: Math.round(before.get(f)!) })} style={{ left: `calc(${(100 * before.get(f)!) / slowest}% - 3px)` }} />}
                </span>
                <span className="num w-28 shrink-0 text-right text-[13px] text-ivory-300">
                  {s?.latency ? t("typing.fingerLine", { ms: Math.round(s.latency), e: Math.round((100 * s.misses) / s.strokes) }) : "–"}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[13px] text-ivory-500">{t("typing.byFingerNote")}{before.size > 0 && ` ${t("typing.byFingerBefore")}`}</p>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-2">
        <section>
          <SectionTitle>{t("typing.bests")}</SectionTitle>
          {data.bests.length ? (
            <ul>
              {data.bests.map((b) => (
                <li key={`${b.mode}${b.lang}${b.goal}`} className="row num flex h-11 items-center gap-4 text-sm">
                  <span className="min-w-0 flex-1 truncate text-ivory-200">{runName(b, t)}</span>
                  <span className="text-ivory-50">{b.score === b.wpm ? t("typing.wpmN", { n: Math.round(b.wpm) }) : t("typing.charsN", { n: b.score })}</span>
                  <span className="w-12 text-right text-ivory-400">{Math.floor(b.accuracy)} %</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ivory-400">{t("typing.noBests")}</p>
          )}
        </section>
        <section>
          <SectionTitle>{t("typing.recent")}</SectionTitle>
          <ul>
            {data.recent.slice(0, 10).map((r) => (
              <li key={r.id} className="row num flex h-11 items-center gap-4 text-sm">
                <span className="w-14 shrink-0 text-ivory-500">{day(r.date)}</span>
                <span className="min-w-0 flex-1 truncate text-ivory-200">{runName(r, t)}</span>
                <span className="text-ivory-50">{t("typing.wpmN", { n: Math.round(r.wpm) })}</span>
                <span className="w-12 text-right text-ivory-400">{Math.floor(r.accuracy)} %</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function runName(r: { mode: string; lang: string | null; goal: string; lesson?: string | null }, t: ReturnType<typeof useT>): string {
  if (r.mode === "course") return t("typing.runCourse", { l: lessonName(r.lesson ?? "", t) });
  const goal = r.goal.endsWith("w") ? t("typing.wordsN", { n: r.goal.slice(0, -1) }) : r.goal.endsWith("s") ? `${r.goal.slice(0, -1)} s` : "";
  if (r.mode === "code") return r.goal === "own" ? t("typing.ownCode") : t("typing.runCode", { l: CODE_LANGS[r.lang as CodeLang] ?? "" });
  if (r.mode === "book") return book(r.goal)?.title ?? t("typing.books");
  if (r.mode === "pair") return `${t("typing.pairs")}, ${goal}`;
  if (r.mode === "numbers") return `${t("typing.numbers")}, ${goal}`;
  const f = /^([lr][prmi])-/.exec(r.goal);
  if (r.mode === "finger" && f) return t("typing.runFinger", { f: t(`typing.finger.${f[1] as Finger}`) });
  if ((GAMES as readonly string[]).includes(r.mode)) return `${t(`typing.game.${r.mode as Game}`)}${r.goal.startsWith("rhythm-") ? `, ${r.goal.slice(7)}` : ""}${r.lang === "en" ? ` (${t("typing.english")})` : ""}`;
  if (r.goal === "own") return t("typing.own");
  if (r.mode === "weak") return `${t("typing.tab.weak")}, ${goal}`;
  return `${t(r.lang === "en" ? "typing.english" : "typing.french")}, ${goal}`;
}

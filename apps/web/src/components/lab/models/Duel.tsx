import type { LabExamRow, LabRun } from "@nocturne/shared";
import { useEffect, useState } from "react";
import { useT } from "../../../i18n";
import { calm } from "../api";
import { Person, type Pose } from "../people";

/** Before and after, question by question, on the examples it never read. */
export function Duel({ rows, run }: { rows: LabExamRow[]; run: LabRun }) {
  const t = useT();
  const both = rows.filter((r) => r.said.base && r.said.lora);
  const [i, setI] = useState(0);
  const [play, setPlay] = useState(false);
  const [all, setAll] = useState(false);
  const at = Math.min(i, both.length - 1);
  useEffect(() => {
    if (!play) return;
    const id = setInterval(() => setI((n) => (n + 1 >= both.length ? (setPlay(false), n) : n + 1)), calm() ? 3200 : 2200);
    return () => clearInterval(id);
  }, [play, both.length]);
  const r = both[at];
  if (!r) return <p className="text-[15px] text-ivory-400">{t(run.rows.test ? "lab.d.soon" : "lab.d.noTest")}</p>;
  const [a, b] = [r.said.base!, r.said.lora!];
  const pose = (mine: number, other: number): Pose => (mine > other ? "cheer" : mine < other ? "slump" : mine >= 0.99 ? "cheer" : "think");
  const won = (k: "base" | "lora") => both.slice(0, at + 1).filter((x) => x.said[k]!.score >= 0.99 || x.said[k]!.score > x.said[k === "base" ? "lora" : "base"]!.score).length;
  const step = (d: number) => (setPlay(false), setI(Math.max(0, Math.min(both.length - 1, at + d))));
  return (
    <div>
      <div className="panel px-5 pb-6 pt-6 sm:px-8" onKeyDown={(e) => (e.key === "ArrowLeft" ? step(-1) : e.key === "ArrowRight" && step(1))}>
        <p className="num text-[13px] text-ivory-400">{t("lab.d.question", { n: at + 1, m: both.length })}</p>
        <p className="voice mt-1.5 line-clamp-4 min-h-[2.6em] whitespace-pre-line break-words text-[clamp(17px,2.2vw,22px)] leading-snug text-ivory-50">{r.prompt}</p>
        <p className="mt-2 text-[14px] text-ivory-400">
          {t("lab.d.expected")} <span className="whitespace-pre-line font-semibold text-ivory-100">{r.expected}</span>
        </p>
        <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
          {(
            [
              ["base", t("lab.m.before"), a, pose(a.score, b.score), "ivory"],
              ["lora", t("lab.m.after"), b, pose(b.score, a.score), "crimson"],
            ] as const
          ).map(([k, label, said, p, cloak]) => (
            <div key={k} className="flex min-w-0 gap-4">
              <Person size={84} pose={p} cloak={cloak} dir={k === "base" ? 1 : -1} wise={said.score} seed={k === "base" ? 1 : 4} className="max-sm:-ml-2" />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline justify-between gap-3 text-[13px] text-ivory-400">
                  {label}
                  <span className="figure num text-[1.6rem] text-ivory-50">{won(k)}</span>
                </p>
                <p className={`mt-1 line-clamp-5 min-h-[3em] whitespace-pre-line break-words text-[15px] leading-relaxed ${said.score >= 0.99 ? "text-ivory-50" : "text-ivory-300"}`}>{said.text || "–"}</p>
                <p className={`mt-1 text-[13px] ${said.score >= 0.99 ? "text-sage-400" : said.score > 0 ? "text-ivory-300" : "text-crimson-300"}`}>{said.score >= 0.99 ? t("lab.d.right") : said.score > 0 ? t("lab.d.close", { p: Math.round(said.score * 100) }) : t("lab.d.wrong")}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className="pill-ivory" onClick={() => (at === both.length - 1 && !play && setI(0), setPlay(!play))}>
          {t(play ? "lab.d.pause" : at === both.length - 1 ? "lab.d.again" : "lab.d.play")}
        </button>
        <button className="pill-line" disabled={!at} onClick={() => step(-1)}>
          {t("lab.d.prev")}
        </button>
        <button className="pill-line" disabled={at >= both.length - 1} onClick={() => step(1)}>
          {t("lab.d.next")}
        </button>
        <button className="pill-ghost" aria-expanded={all} onClick={() => setAll(!all)}>
          {t(all ? "lab.m.less" : "lab.d.all")}
        </button>
      </div>
      {all && (
        <ul className="mt-4">
          {both.map((x, k) => (
            <li key={k} className="row">
              <button className="grid w-full gap-x-6 gap-y-1 py-3 text-left text-[14px] sm:grid-cols-[minmax(0,1.4fr)_1fr_1fr]" onClick={() => (setPlay(false), setI(k), setAll(false))}>
                <span className="line-clamp-2 break-words text-ivory-100">{x.prompt}</span>
                {(["base", "lora"] as const).map((w) => (
                  <span key={w} className={`line-clamp-2 min-w-0 break-words ${x.said[w]!.score >= 0.99 ? "text-ivory-50" : "text-ivory-500"}`}>
                    <span aria-hidden="true">{x.said[w]!.score >= 0.99 ? "✓ " : "✗ "}</span>
                    {x.said[w]!.text || "–"}
                  </span>
                ))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

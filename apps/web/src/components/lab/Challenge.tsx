import type { LabChallenge } from "@nocturne/shared";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { useRecords } from "./api";
import { lapse, scoreText } from "./Brains";
import { useCurves } from "./Panels";
import type { WorkerSource } from "./source";

const short = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" });
export const worldName = (t: ReturnType<typeof useT>, w: string) => t(`lab.w.${w}` as MessageKey);

/** At the top of the gallery: the world of the day, and what the last days gave. */
export function ChallengeBand() {
  const t = useT();
  const { data } = useRecords();
  const c = data?.challenge;
  if (!c) return null;
  return (
    <section className="mb-12 flex flex-wrap items-end justify-between gap-x-10 gap-y-6 border-y border-ivory-50/10 py-6">
      <div className="min-w-0 max-w-[60ch] flex-1 basis-72">
        <h2 className="title text-[1.45rem] leading-tight text-ivory-50">{t("lab.defi.title", { name: worldName(t, c.world) })}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-ivory-300">{t("lab.defi.lead", { n: t(`lab.defi.${c.world === "labyrinthe" ? "tries" : c.world === "equilibre" ? "lessons" : "generations"}`, { n: c.generations }) })}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Link href={`/simulations/${c.world}?defi=1`} className="pill-red">
            {t(c.best ? "lab.defi.again" : "lab.defi.go")}
          </Link>
          {c.best && <span className="text-sm text-ivory-200">{t("lab.defi.today", { s: scoreText(c.world, c.best.score) })}</span>}
        </div>
      </div>
      {c.past.length > 0 && (
        <ol className="flex flex-wrap gap-x-7 gap-y-3" aria-label={t("lab.defi.past")}>
          {c.past.slice(0, 5).map((p) => (
            <li key={p.day} className="text-[13px] leading-snug text-ivory-400">
              <span className="num block text-base text-ivory-100">{scoreText(p.world, p.score)}</span>
              {worldName(t, p.world)}
              <span className="block text-ivory-500">{short(p.day)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export interface Outcome {
  score: number;
  best: boolean;
  previous: number | null;
  xp: number;
  /** The result could not be kept. */
  lost?: boolean;
}

/** Under the picture during a challenge: how far it is, then what it gave. */
export function ChallengeBar({ c, source, outcome, onAgain }: { c: LabChallenge; source: WorkerSource | null; outcome: Outcome | null; onAgain: () => void }) {
  const t = useT();
  const { x } = useCurves(source);
  const n = outcome ? c.generations : Math.min(c.generations, x.at(-1) ?? 0);
  const best = Math.max(c.best?.score ?? -Infinity, outcome?.previous ?? -Infinity);
  return (
    <div className="panel-quiet mt-4 rounded-lg px-4 py-4" role="status">
      <div className="relative h-2 w-full overflow-hidden rounded-[2px]" aria-hidden="true">
        <span className="hatch absolute inset-0 text-ink-600" />
        <span className="absolute inset-0 origin-left bg-ivory-100 transition-transform duration-300" style={{ transform: `scaleX(${n / c.generations})` }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        {outcome ? (
          <p className="min-w-0 max-w-[60ch] text-[15px] leading-relaxed text-ivory-100">
            <span className="figure mr-2 text-[1.75rem] text-ivory-50">{scoreText(c.world, outcome.score)}</span>
            {outcome.lost ? t("lab.defi.lost") : outcome.previous === null ? t("lab.defi.first") : outcome.best ? t("lab.defi.better", { s: scoreText(c.world, outcome.previous) }) : t("lab.defi.worse", { s: scoreText(c.world, outcome.previous) })}
            {outcome.xp > 0 && ` ${t("lab.xp", { n: outcome.xp })}`}
          </p>
        ) : (
          <p className="text-sm text-ivory-200">
            {t(lapse(c.world), { n: `${n} / ${c.generations}` })}
            {Number.isFinite(best) && <span className="ml-4 text-ivory-400">{t("lab.defi.today", { s: scoreText(c.world, best) })}</span>}
          </p>
        )}
        <button className={outcome ? "pill-red" : "pill-line"} onClick={onAgain}>
          {t("lab.defi.again")}
        </button>
      </div>
      {!outcome && <p className="mt-2 max-w-[68ch] text-[13px] leading-relaxed text-ivory-400">{t("lab.defi.same")}</p>}
    </div>
  );
}

import type { BossFight, RpgEvent } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, type ReactNode } from "react";
import { useT } from "../../../../i18n";
import { api } from "../../../../lib/api";
import { fmtShortDate } from "../../../../lib/date";
import { SectionTitle } from "../../../ui";
import { BEASTS, beastOf } from "./index";
import { trophy } from "./trophies";

function Piece({ boss }: { boss: BossFight }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const kind = BEASTS[beastOf(boss.id, boss.stat)].trophy;
  useEffect(() => {
    const c = ref.current!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    c.width = c.height = 132 * dpr;
    const g = c.getContext("2d")!;
    g.scale(c.width / 200, c.width / 200);
    trophy(g, kind);
  }, [kind]);
  return <canvas ref={ref} className="size-[132px] shrink-0" aria-hidden="true" />;
}

/** The wall of the defeated: what is left of each, when it fell, in how many steps. */
export function Trophies({ bosses, steps, menu }: { bosses: BossFight[]; steps: (b: BossFight) => ReactNode; menu: (b: BossFight) => ReactNode }) {
  const t = useT();
  // The day it fell is in the journal of essence; when it is no longer there, nothing is said of it.
  const { data } = useQuery({ queryKey: ["rpg", "events", "slain"], queryFn: () => api<RpgEvent[]>("/api/rpg/events?limit=100"), staleTime: 60_000 });
  const fell = (b: BossFight) => data?.find((e) => e.source === "boss_defeated" && e.label === b.title && e.deltaXp > 0)?.createdAt;
  return (
    <section aria-labelledby="h-trophies" className="pt-8 [column-span:all]">
      <SectionTitle>
        <span id="h-trophies">{t("beast.wall")}</span>
      </SectionTitle>
      <p className="voice -mt-2 mb-6 text-[15px] text-ivory-400">{t("beast.wallLead")}</p>
      <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
        {bosses.map((b) => {
          const when = fell(b);
          return (
            <li key={b.id} className="trophy flex items-start gap-4">
              <Piece boss={b} />
              <div className="min-w-0 flex-1 pt-3">
                <div className="flex items-start justify-between gap-1">
                  <h3 className="title text-[17px] leading-snug text-ivory-50 [overflow-wrap:anywhere]">{b.title}</h3>
                  {menu(b)}
                </div>
                <p className="mt-1 text-[13px] leading-snug text-ivory-400">
                  {t(`beast.${beastOf(b.id, b.stat)}`)}
                  {when && (
                    <>
                      <br />
                      {t("beast.fell", { date: fmtShortDate(when.includes("T") ? when : `${when.replace(" ", "T")}Z`) })}
                    </>
                  )}
                </p>
                {b.subtasks.length > 0 && (
                  <details className="mt-1.5">
                    <summary className="link tap inline-block cursor-pointer list-none text-[13px]" aria-label={t("beast.show", { title: b.title })}>
                      {t("beast.steps", { n: b.subtasks.length })}
                    </summary>
                    <div className="mt-2">{steps(b)}</div>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

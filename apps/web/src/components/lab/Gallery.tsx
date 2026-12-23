import type { LabBrain } from "@nocturne/shared";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { PageHeader, SectionTitle } from "../ui";
import { useBrains, useRecords, useStill } from "./api";
import { BrainList, scoreText } from "./Brains";
import { champion } from "./brains";
import { ChallengeBand } from "./Challenge";
import { SimCanvas } from "./SimCanvas";
import type { WorldId } from "./sim/core";
import { LocalSource } from "./source";

/** Each world has its own window: wide for those that run, square for those that think. */
const WALL: { world: WorldId; box: string; frame: string; skip: number }[] = [
  { world: "village", box: "md:col-span-12", frame: "aspect-[4/3] sm:aspect-[21/9]", skip: 18 },
  { world: "cachecache", box: "md:col-span-6", frame: "aspect-[8/5]", skip: 9 },
  { world: "football", box: "md:col-span-6", frame: "aspect-[8/5]", skip: 4 },
  { world: "marcheurs", box: "md:col-span-12", frame: "aspect-[4/3] sm:aspect-[21/9]", skip: 6 },
  { world: "circuit", box: "md:col-span-7", frame: "aspect-[5/3]", skip: 7 },
  { world: "labyrinthe", box: "md:col-span-5", frame: "aspect-[5/3] md:aspect-auto md:h-full", skip: 3 },
  { world: "equilibre", box: "md:col-span-5", frame: "aspect-[5/3] md:aspect-auto md:h-full", skip: 2 },
  { world: "chasse", box: "md:col-span-7", frame: "aspect-[5/3]", skip: 5 },
  { world: "ecosysteme", box: "md:col-span-12", frame: "aspect-[4/3] sm:aspect-[21/9]", skip: 8 },
];

/** A trained agent at work, small. */
function Preview({ world, skip, label }: { world: WorldId; skip: number; label: string }) {
  const still = useStill();
  const [source, setSource] = useState<LocalSource | null>(null);
  useEffect(() => {
    let on = true;
    void champion(world).then((brain) => {
      if (!on) return;
      const s = new LocalSource(world, { seed: 7, brain, replay: true });
      s.skip(skip);
      setSource(s);
    });
    return () => void (on = false);
  }, [world, skip]);
  return <SimCanvas world={world} source={source} mini still={still} label={label} />;
}

export function Gallery() {
  const t = useT();
  const brains = useBrains();
  const best = useRecords().data?.best;
  const name = (w: WorldId) => t(`lab.w.${w}` as MessageKey);
  return (
    <>
      <PageHeader title={t("nav.simulations")} lead={t("lab.simLead")} />
      <ChallengeBand />
      <ul className="grid grid-cols-1 gap-x-6 gap-y-10 md:grid-cols-12 md:gap-y-12">
        {WALL.map((c) => (
          <li key={c.world} className={`min-w-0 ${c.box}`}>
            <Link href={`/simulations/${c.world}`} className="group flex h-full flex-col rounded-lg" aria-label={t("lab.open", { name: name(c.world) })}>
              <div className={`min-h-0 flex-1 overflow-hidden rounded-lg bg-ink-950 shadow-[inset_0_0_0_1px_rgb(242_237_227/.09)] ${c.frame}`}>
                <Preview world={c.world} skip={c.skip} label={t("lab.canvas", { name: name(c.world) })} />
              </div>
              <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 className="title text-[1.45rem] leading-tight text-ivory-50 decoration-crimson-500 decoration-2 underline-offset-4 group-hover:underline">{name(c.world)}</h2>
                <span className="text-[13px] text-ivory-500">{t(`lab.by.${c.world}` as MessageKey)}</span>
              </div>
              <p className="mt-1.5 max-w-[52ch] text-[15px] leading-relaxed text-ivory-300">{t(`lab.lead.${c.world}` as MessageKey)}</p>
              {best?.filter((b) => b.world === c.world).map((b) => (
                <p key={b.world} className="mt-1.5 text-[13px] text-ivory-400">
                  {t("lab.record.yours", { s: scoreText(c.world, b.score) })}
                </p>
              ))}
            </Link>
          </li>
        ))}
      </ul>
      <section className="mt-16">
        <SectionTitle>{t("lab.saved")}</SectionTitle>
        <BrainList brains={brains.data as LabBrain[] | undefined} loading={brains.isLoading} error={brains.isError} onRetry={() => void brains.refetch()} />
      </section>
    </>
  );
}

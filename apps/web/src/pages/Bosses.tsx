import type { BossFight } from "@nocturne/shared";
import { lazy, Suspense, useEffect, useState } from "react";
import { MenuButton } from "../components/ContextMenu";
import { Steps } from "../components/Bosses";
import { Cells } from "../components/hall/arena/Cells";
import { EditBoss, NewBoss } from "../components/hall/arena/Dialogs";
import { Duel, type Victory } from "../components/hall/arena/Duel";
import { Won } from "../components/hall/arena/Won";
import { DEN_BOX, DENS } from "../components/hall/arena/dens";
import { Drawing } from "../components/hall/Drawing";
import { useItemMenus } from "../components/ItemMenus";
import { LoadError, PageHeader, PlusIcon, Skeleton } from "../components/ui";
import { useT } from "../i18n";
import { actions, useAction, useBosses } from "../lib/queries";
import "../components/hall/arena/arena.css";

const Trophies = lazy(() => import("../components/realm/spells/bosses/Trophies").then((m) => ({ default: m.Trophies })));

/** The one to fight now comes first: the closest date still ahead, then those without one, then those gone by. */
const rank = (b: BossFight) => (b.dueAt ? (Date.parse(b.dueAt) < Date.now() ? 1e15 : 0) + Date.parse(b.dueAt) : 9e14);
const asked = () => decodeURIComponent(location.hash.slice(1));

export function BossesPage() {
  const t = useT();
  const q = useBosses();
  const menus = useItemMenus();
  const pull = useAction(({ boss, step }: { boss: string; step: string }) => actions.toggleSubtask(boss, step));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [won, setWon] = useState<Victory | null>(null);
  const [id, setId] = useState(asked);
  useEffect(() => {
    const go = () => setId(asked());
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []);
  const alive = (q.data ?? []).filter((b) => !b.defeated).sort((a, b) => rank(a) - rank(b));
  const fallen = (q.data ?? []).filter((b) => b.defeated);
  const boss = alive.find((b) => b.id === id) ?? alive[0];
  const face = (to: string) => {
    setWon(null);
    setId(to);
    history.replaceState(history.state, "", `#${to}`);
  };
  const toWall = () => document.getElementById("wall")?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <>
      <PageHeader
        title={t("bosses.title")}
        lead={t("bosses.lead")}
        action={
          <button className="pill-red" onClick={() => setAdding(true)}>
            <PlusIcon />
            {t("bosses.add")}
          </button>
        }
      />
      {q.isError ? (
        <LoadError onRetry={() => void q.refetch()} />
      ) : q.isLoading ? (
        <Skeleton className="h-[30rem]" />
      ) : (
        <>
          {alive.length > 1 && <Cells bosses={alive} at={won ? "" : boss!.id} onPick={face} />}
          {won ? (
            <Won {...won} next={!!alive.length} onNext={() => face(alive[0]!.id)} onWall={toWall} />
          ) : boss ? (
            <Duel key={boss.id} boss={boss} onEdit={() => setEditing(true)} onWon={setWon} />
          ) : (
            <div className="foe foe-none" data-stat="dominion">
              <Drawing id="none" box={DEN_BOX} draw={DENS.dominion} className="foe-den" />
              <div className="foe-words">
                <h2 className="display text-[clamp(1.8rem,4vw,3.2rem)] !leading-[1.05]">{t("arena.emptyTitle")}</h2>
                <p className="voice mt-4 max-w-[34ch] text-[17px] text-ivory-200">{t("arena.emptyLead")}</p>
                <button className="pill-red mt-6" onClick={() => setAdding(true)}>
                  <PlusIcon />
                  {t("bosses.add")}
                </button>
              </div>
            </div>
          )}
          {fallen.length > 0 && (
            <div id="wall" className="mt-8 scroll-mt-24">
              <Suspense fallback={null}>
                <Trophies
                  bosses={fallen}
                  menu={(b) => <MenuButton build={() => menus.boss(b)} label={t("bosses.menu")} className="-mt-2" />}
                  steps={(b) => <Steps boss={b} list={b.subtasks} busy={pull.isPending} onHit={(step) => pull.mutate({ boss: b.id, step })} />}
                />
              </Suspense>
            </div>
          )}
        </>
      )}
      {adding && <NewBoss onClose={() => setAdding(false)} onMade={face} />}
      {editing && boss && <EditBoss boss={boss} onClose={() => setEditing(false)} />}
    </>
  );
}

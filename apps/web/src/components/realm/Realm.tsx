import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { useLocation } from "wouter";
import { onXp } from "../../lib/xp";
import { currentSpace } from "../nav";
import { useLife } from "./alive";
import { tell } from "./moments";

const part = (load: () => Promise<{ default: ComponentType }>) => lazy(load);
const Vine = part(() => import("./creatures/Vine").then((m) => ({ default: m.Vine })));
const Visitors = part(() => import("./creatures/Visitors").then((m) => ({ default: m.Visitors })));
const Spells = part(() => import("./spells/Spells").then((m) => ({ default: m.Spells })));
const Secrets = part(() => import("./secrets/Secrets").then((m) => ({ default: m.Secrets })));

/** Everything that lives over the pages, mounted once (App). It loads after them and never holds them back. */
export function Realm() {
  const alive = useLife();
  const [loc] = useLocation();
  useEffect(() => tell({ kind: "page", path: loc, space: currentSpace(loc)?.id ?? "" }), [loc]);
  useEffect(
    () =>
      onXp((c) => {
        if (c.stat) tell({ kind: "essence", stat: c.stat, delta: c.deltaXp });
        if (c.leveledUp) tell({ kind: "level", level: c.profile.level, rank: c.newRank, newRank: c.newRank !== c.previousRank });
      }),
    [],
  );
  return (
    <Suspense fallback={null}>
      {alive >= 1 && <Spells />}
      {alive >= 2 && <Vine />}
      {alive >= 2 && <Visitors />}
      <Secrets />
    </Suspense>
  );
}

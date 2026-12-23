import { useEffect, useState } from "react";
import { useT } from "../../../i18n";
import { moonPhase, moonPhaseName } from "../../../lib/moon";
import { PhaseDisc } from "../../MoonRing";
import { openNight } from "./overlays";

/** Tonight's moon in the top bar: it opens the night's page. On a phone it is in the menu of the tools, and on the home page. */
export function MoonButton() {
  const t = useT();
  const [phase, setPhase] = useState(moonPhase);
  useEffect(() => {
    const id = setInterval(() => setPhase(moonPhase()), 3_600_000);
    return () => clearInterval(id);
  }, []);
  const label = t("night.open", { phase: t(`moon.${moonPhaseName(phase)}`) });
  return (
    <button type="button" className="pill-ghost hidden size-10 px-0 text-ivory-200 md:inline-flex" onClick={openNight} aria-label={label} title={t(`moon.${moonPhaseName(phase)}`)}>
      <PhaseDisc phase={phase} className="size-[19px]" />
    </button>
  );
}

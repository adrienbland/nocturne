import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { useStill } from "./api";
import { useNear } from "./near";
import { SimCanvas } from "./SimCanvas";
import { SYSTEMS, type SystemId } from "./sim/core";
import { LocalSource } from "./source";
import { useW } from "./words";

/** Seconds already played when the slide is laid down: enough to show what it is about. */
const AHEAD: Record<SystemId, number> = { fourmis: 60, serveur: 20, epidemie: 24, reseau: 15, evacuation: 6, neurones: 2, planning: 3, ascenseur: 40 };

/** One system between two plates of glass: still, it lives while a hand is over it. */
function Slide({ id }: { id: SystemId }) {
  const t = useT();
  const { any } = useW();
  const still = useStill();
  const box = useRef<HTMLLIElement>(null);
  const near = useNear(box);
  const [touched, setTouched] = useState(false);
  const [source, setSource] = useState<LocalSource | null>(null);
  useEffect(() => {
    // Once the slide comes near the window, one after the other and never holding the page.
    let here = true;
    const eye = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        eye.disconnect();
        setTimeout(() => {
          if (!here) return;
          const s = new LocalSource(id, { seed: 7 });
          void s.ahead(AHEAD[id], () => here).then((ok) => ok && setSource(s));
        }, 600);
      },
      { rootMargin: "500px" },
    );
    eye.observe(box.current!);
    return () => ((here = false), eye.disconnect());
  }, [id]);
  // A finger does not hover: there the slides on screen live while somebody is there.
  const finger = typeof matchMedia === "function" && matchMedia("(hover: none)").matches;
  const name = any(`${id}.name`);
  return (
    <li ref={box} className="lab-slide-place min-w-0">
      <Link
        href={`/simulations/${id}`}
        className="lab-slide lit"
        aria-label={t("lab.open", { name })}
        onPointerEnter={() => setTouched(true)}
        onPointerLeave={() => setTouched(false)}
        onFocus={() => setTouched(true)}
        onBlur={() => setTouched(false)}
      >
        <span className="lab-slide-label">
          <span className="title block text-[1.12rem] leading-tight">{name}</span>
          <span className="mt-1 block text-[13px] opacity-75">{any(`${id}.by`)}</span>
          <span className="lab-slide-lead">{any(`${id}.lead`)}</span>
        </span>
        <span className="lab-slide-window">
          <SimCanvas world={id} source={source} mini still={still || !near || !(touched || finger)} label={t("lab.canvas", { name })} />
        </span>
      </Link>
    </li>
  );
}

/** The eight systems, laid on the light table: the lamp under the glass follows the hand. */
export function LightTable() {
  return (
    <ul className="table-light night">
      {SYSTEMS.map((id) => (
        <Slide key={id} id={id} />
      ))}
    </ul>
  );
}

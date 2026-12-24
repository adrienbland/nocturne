import { Component, useRef, useState, type ReactNode } from "react";
import { Plan } from "../components/hall/plan/Plan";
import type { Engine } from "../components/realm/sanctuary/engine";
import { Stage } from "../components/realm/sanctuary/Stage";
import { useCitadel } from "../components/realm/sanctuary/useCitadel";
import { ROOMS, type RoomId } from "../components/realm/sanctuary/world";
import { useT } from "../i18n";

/** The scene may fail (no canvas, a bad drawing): the rooms stay, in words. */
class Edge extends Component<{ children: ReactNode; onBroken: () => void }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch(e: unknown) {
    console.error(e);
    this.props.onBroken();
  }
  render() {
    return this.state.broken ? null : this.props.children;
  }
}

export function SanctuaryPage() {
  const t = useT();
  const citadel = useCitadel();
  const engine = useRef<Engine | null>(null);
  const walk = useRef<(id: RoomId) => void>(() => undefined);
  const [here, setHere] = useState<RoomId | null>("hall");
  const [broken, setBroken] = useState(false);
  const go = (id: RoomId) => {
    scrollTo({ top: 0, behavior: engine.current?.life === 0 ? "auto" : "smooth" });
    walk.current(id);
  };
  return (
    <>
      <h1 className={broken ? "display text-[clamp(2.4rem,6vw,4.5rem)]" : "sr-only"}>{t("nav.sanctuary")}</h1>
      {broken ? (
        <p className="voice my-6 text-ivory-300">{t("sanctuary.broken")}</p>
      ) : (
        <Edge onBroken={() => setBroken(true)}>
          <div className="sanct-bleed">
            <Stage citadel={citadel} engine={engine} walk={walk} onPlace={(p) => setHere(ROOMS.some((r) => r.id === p) ? (p as RoomId) : null)} onBroken={() => setBroken(true)} />
          </div>
        </Edge>
      )}
      <Plan citadel={citadel} engine={engine} here={broken ? null : here} onGo={broken ? null : go} />
    </>
  );
}

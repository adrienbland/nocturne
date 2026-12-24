import type { LightScene } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import { Switch } from "../../ui";
import { IRON } from "./pieces";

export const SCENES: LightScene[] = ["typing", "focus", "build", "alert", "deadline", "games", "realm", "mood"];
/** The light each one throws on the keys, and how tall its pipe stands. */
const PIPE: Record<LightScene, { c: string; h: number }> = {
  typing: { c: "#6fb3c2", h: 112 },
  focus: { c: "#f2ead8", h: 134 },
  build: { c: "#f6b75c", h: 154 },
  alert: { c: "#ee3b54", h: 172 },
  deadline: { c: "#ee8a3b", h: 172 },
  games: { c: "#7be3a6", h: 154 },
  realm: { c: "#d8273f", h: 134 },
  mood: { c: "#7c93e0", h: 112 },
};

/** Above the keys, a pipe for each thing that may light them. Pressed, it plays its light; its stop lets it speak or not. */
export function Organ({ scenes, now, onSee, onTurn }: { scenes: Record<LightScene, boolean>; now: LightScene | null; onSee: (s: LightScene) => void; onTurn: (s: LightScene, on: boolean) => void }) {
  const t = useT();
  const [at, setAt] = useState<LightScene>("typing");
  return (
    <div className="e-organ">
      <ul className="e-pipes">
        {SCENES.map((x) => (
          <li key={x} data-on={scenes[x] || undefined} data-now={now === x || undefined} style={{ "--glow": PIPE[x].c } as React.CSSProperties} onPointerEnter={() => setAt(x)} onFocus={() => setAt(x)}>
            <button type="button" className="e-pipe night" aria-label={t("lights.seeScene", { s: t(`lights.scene.${x}`) })} aria-describedby="e-organ-said" onClick={() => (setAt(x), onSee(x))}>
              <svg viewBox="0 0 70 180" aria-hidden="true">
                <g transform={`translate(0 ${176 - PIPE[x].h})`}>
                  <path d={`M14 6H56V${PIPE[x].h - 46}L42 ${PIPE[x].h}H28L14 ${PIPE[x].h - 46}Z`} fill={scenes[x] ? "url(#e-brass)" : "url(#e-iron)"} stroke={IRON.line} strokeWidth="2.600" strokeLinejoin="round" />
                  <path d={`M14 6H56V${PIPE[x].h - 46}L42 ${PIPE[x].h}H28L14 ${PIPE[x].h - 46}Z`} fill="url(#e-round)" />
                  <ellipse cx="35" cy="6" rx="21" ry="5" fill="#0f0d10" stroke={scenes[x] ? "#e4cf9f" : IRON.lit} strokeWidth="2" />
                  <path d={`M20 ${PIPE[x].h - 56}Q35 ${PIPE[x].h - 74} 50 ${PIPE[x].h - 56}L46 ${PIPE[x].h - 42}H24Z`} fill="#0f0d10" stroke={IRON.line} strokeWidth="2" />
                  <path className="e-pipe-voice" d={`M23 ${PIPE[x].h - 55}Q35 ${PIPE[x].h - 69} 47 ${PIPE[x].h - 55}L44 ${PIPE[x].h - 44}H26Z`} fill={PIPE[x].c} />
                </g>
              </svg>
            </button>
            <span className="e-pipe-name">{t(`lights.scene.${x}`)}</span>
            <Switch label={t(`lights.scene.${x}`)} checked={scenes[x]} onChange={(on) => onTurn(x, on)} />
          </li>
        ))}
      </ul>
      <p id="e-organ-said" className="e-organ-said">
        <b>{t(`lights.scene.${at}`)}.</b> {t(`lights.scene.${at}.hint`)}
      </p>
    </div>
  );
}

import { useT, type MessageKey } from "../../i18n";
import { SectionTitle, Segmented, SwitchRow } from "../ui";
import { PARAMS } from "./sim";
import type { WorldId } from "./sim/core";
import { Slider } from "./Slider";
import { num } from "./worlds";

const SWITCH = ["bodyEvolves", "ghosts"];

/** What can be turned while it learns. In a challenge the rules of the place are fixed: only the way of learning is left. */
export function Settings({
  world,
  shown,
  seed,
  fixed,
  onSlide,
  onChange,
  onSeed,
}: {
  world: WorldId;
  shown: Record<string, number>;
  seed: number;
  /** Challenge: the rules cannot be touched. */
  fixed: boolean;
  /** While the hand moves a slider that needs a fresh start. */
  onSlide: (id: string, v: number) => void;
  onChange: (id: string, v: number, reset?: boolean) => void;
  onSeed: (n: number) => void;
}) {
  const t = useT();
  return (
    <section className="min-w-0">
      <SectionTitle>{t("lab.settings")}</SectionTitle>
      {fixed && <p className="-mt-2 mb-2 max-w-[60ch] text-[13.5px] leading-relaxed text-ivory-400">{t("lab.defi.rules")}</p>}
      <div className="grid gap-x-10 sm:grid-cols-2">
        {PARAMS[world]
          .filter((p) => !(fixed && p.rule))
          .map((p) => {
            const label = t(`lab.p.${p.id}` as MessageKey);
            const hint = `${t(`lab.ph.${p.id}` as MessageKey)}${p.reset ? ` (${t("lab.resetNeeded")})` : ""}`;
            const v = shown[p.id] ?? p.value;
            if (SWITCH.includes(p.id)) return <SwitchRow key={p.id} label={label} hint={hint} checked={v > 0} onChange={(on) => onChange(p.id, on ? 1 : 0, p.reset)} />;
            if (p.choice)
              return (
                <div key={p.id} className="py-3">
                  <p className="mb-2 text-[15px] text-ivory-100">{label}</p>
                  <Segmented label={label} value={v} options={Array.from({ length: p.choice }, (_, i) => [p.min + i, t(`lab.o.${p.id}${p.min + i}` as MessageKey)] as const)} onChange={(n) => onChange(p.id, n, p.reset)} />
                  <p className="mt-2 text-[13px] leading-relaxed text-ivory-400">{hint}</p>
                </div>
              );
            return (
              <label key={p.id} className="block py-3">
                <span className="flex items-baseline justify-between gap-3 text-[15px] text-ivory-100">
                  {label}
                  <span className="num text-ivory-50">{num(v, p.step < 0.01 ? 3 : p.step < 0.1 ? 2 : p.step < 1 ? 1 : 0)}</span>
                </span>
                <Slider min={p.min} max={p.max} step={p.step} value={v} label={label} onChange={(n) => (p.reset ? onSlide(p.id, n) : onChange(p.id, n))} onCommit={(n) => p.reset && onChange(p.id, n, true)} />
                <span className="block text-[13px] leading-relaxed text-ivory-400">{hint}</span>
              </label>
            );
          })}
        {!fixed && (
          <label className="block py-3">
            <span className="flex items-center justify-between gap-3 text-[15px] text-ivory-100">
              {t("lab.seed")}
              <input
                className="field num w-28 text-right"
                inputMode="numeric"
                key={seed}
                defaultValue={seed}
                onBlur={(e) => {
                  const n = Math.max(1, Math.min(999999, Math.floor(Number(e.target.value)) || 1));
                  e.target.value = String(n);
                  if (n !== seed) onSeed(n);
                }}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              />
            </span>
            <span className="mt-1.5 block text-[13px] leading-relaxed text-ivory-400">{t("lab.seedHint")}</span>
          </label>
        )}
      </div>
    </section>
  );
}

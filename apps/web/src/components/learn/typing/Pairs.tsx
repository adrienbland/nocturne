import type { KeyStat } from "@nocturne/shared";
import { useMemo, useState, type KeyboardEvent } from "react";
import { useT } from "../../../i18n";
import { SectionTitle } from "../../ui";
import { Choice } from "../Choice";
import { pairMap, type Pair } from "./progress";

const MIN = 4;
const heat = (level: number) => `color-mix(in srgb, #D7263D ${Math.round(level * 92)}%, #26262B)`;

/** Every two letters in a row: the first down the side, the second along the top. */
export function Pairs({ stats, onTrain }: { stats: KeyStat[]; onTrain?: (pairs: string[]) => void }) {
  const t = useT();
  const [by, setBy] = useState<"latency" | "errors">("latency");
  const [at, setAt] = useState<[number, number] | null>(null);
  const { pairs, letters, median } = useMemo(() => pairMap(stats), [stats]);
  const known = [...pairs.values()].filter((p) => p.n >= MIN && p.ms !== null).sort((a, b) => b.ms! - a.ms!);
  if (known.length < 12)
    return (
      <section>
        <SectionTitle>{t("typing.pairs")}</SectionTitle>
        <p className="text-sm text-ivory-400">{t("typing.notEnough")}</p>
      </section>
    );
  const level = (p: Pair) => (by === "errors" ? Math.min(1, p.misses / 0.2) : p.ms === null ? 0 : Math.min(1, Math.max(0, (p.ms / median - 0.7) / 1.3)));
  const line = (p: Pair) => t("typing.pairLine", { p: p.key, ms: p.ms === null ? "–" : Math.round(p.ms), e: Math.round(p.misses * 100), n: p.n });
  const n = letters.length;
  const slow = [...known].sort((a, b) => level(b) - level(a) || b.ms! - a.ms!).slice(0, 6);
  const fast = known.slice(-6).reverse();
  const cell = at ? `${letters[at[0]]!}${letters[at[1]]!}` : null;
  const shown = cell ? pairs.get(cell) : slow[0];
  const keys = (e: KeyboardEvent) => {
    const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (d) {
      e.preventDefault();
      const [y, x] = at ?? [letters.indexOf(slow[0]!.key[0]!), letters.indexOf(slow[0]!.key[1]!)];
      setAt([(y + d[0]! + n) % n, (x + d[1]! + n) % n]);
    } else if (e.key === "Enter" && shown && onTrain) onTrain([shown.key]);
  };
  return (
    <section>
      <SectionTitle
        action={
          <Choice
            label={t("typing.pairs")}
            value={by}
            options={[
              ["latency", t("typing.latency")],
              ["errors", t("typing.errors")],
            ]}
            onChange={setBy}
          />
        }
      >
        {t("typing.pairs")}
      </SectionTitle>
      <p className="-mt-2 mb-5 max-w-[62ch] text-sm leading-relaxed text-ivory-400">{t("typing.pairsLead")}</p>
      <div className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]">
        <figure>
          <div
            role="img"
            aria-label={`${t("typing.pairs")}. ${shown ? line(shown) : ""}`}
            tabIndex={0}
            className="grid gap-px"
            style={{ gridTemplateColumns: `1.1rem repeat(${n}, minmax(0, 1fr))` }}
            onKeyDown={keys}
            onBlur={() => setAt(null)}
            onPointerLeave={() => setAt(null)}
          >
            <span />
            {letters.map((c, x) => (
              <span key={c} className={`pb-0.5 text-center font-mono text-[10px] leading-none sm:text-xs ${at?.[1] === x ? "text-ivory-50" : "text-ivory-500"}`}>
                {c}
              </span>
            ))}
            {letters.map((a, y) => [
              <span key={a} className={`self-center font-mono text-[10px] leading-none sm:text-xs ${at?.[0] === y ? "text-ivory-50" : "text-ivory-500"}`}>
                {a}
              </span>,
              ...letters.map((b, x) => {
                const p = pairs.get(a + b);
                const on = at ? at[0] === y && at[1] === x : false;
                return (
                  <span
                    key={a + b}
                    onPointerEnter={() => setAt([y, x])}
                    onClick={() => p && onTrain?.([a + b])}
                    className={`aspect-square rounded-[1.5px] ${on ? "relative z-[1] shadow-[0_0_0_1.5px_#F2EDE3]" : ""} ${p && onTrain ? "cursor-pointer" : ""}`}
                    style={{ background: p && p.n >= MIN ? heat(level(p)) : "#141416" }}
                  />
                );
              }),
            ])}
          </div>
          <figcaption className="num mt-3 min-h-5 text-[13px] text-ivory-300">{shown ? line(shown) : t("typing.pairNone", { p: cell ?? "" })}</figcaption>
        </figure>
        <div>
          <div className="grid grid-cols-2 gap-x-10">
            {(
              [
                [by === "errors" ? "typing.pairsMissed" : "typing.pairsSlow", slow],
                ["typing.pairsFast", fast],
              ] as const
            ).map(([title, list]) => (
              <div key={title}>
                <h3 className="mb-1 text-sm text-ivory-400">{t(title)}</h3>
                <ul>
                  {list.map((p) => (
                    <li key={p.key} className="row num flex h-10 items-center justify-between gap-3 text-sm">
                      <span className="font-mono text-[17px] text-ivory-50">{p.key}</span>
                      <span className="text-ivory-400">{by === "errors" && list === slow ? `${Math.round(p.misses * 100)} %` : `${Math.round(p.ms!)} ms`}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {onTrain && (
            <button className="pill-line mt-5" onClick={() => onTrain(slow.map((p) => p.key))}>
              {t("typing.trainPairs")}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

import type { ConstellationLayers, LayerKind } from "@nocturne/shared";
import { useMemo, useState } from "react";
import { useT } from "../../../i18n";
import { fmtAgo } from "../../../lib/date";
import { Icon } from "../../Icon";
import { Dialog, Segmented, Switch } from "../../ui";
import { Line, Side, Sign, StarField, StarRow, useWhere } from "./kit";
import { filtered, NO_FILTER, type Filters, type Mark, type Model } from "./model";

export const MARKS: Mark[] = ["hub", "revise", "progress", "mastered", "orphan", "plain"];
const LAYERS: LayerKind[] = ["repo", "service", "boss", "deadline"];
const flip = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);

const Choice = ({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button
    aria-pressed={on}
    onClick={onClick}
    className={`inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full px-3 text-[13.5px] transition-colors pointer-coarse:min-h-10 ${on ? "bg-ivory-100 font-semibold text-ink-950" : "text-ivory-300 shadow-[inset_0_0_0_1px_#3F3F46] hover:text-ivory-50"}`}
  >
    {children}
  </button>
);
const Head = ({ children }: { children: React.ReactNode }) => <h3 className="title mb-2 mt-6 text-[15px] first:mt-1">{children}</h3>;

export function FilterPanel({ model, value, shown, onChange, layers, onLayer, data, onClose }: { model: Model; value: Filters; shown: number; onChange: (f: Filters) => void; layers: ReadonlySet<LayerKind>; onLayer: (k: LayerKind) => void; data: ConstellationLayers | undefined; onClose: () => void }) {
  const t = useT();
  const tags = useMemo(() => {
    const n = new Map<string, number>();
    for (const s of model.stars) for (const x of s.tags) n.set(x, (n.get(x) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [model]);
  const top = tags.slice(0, 10).map((x) => x[0]);
  return (
    <Side title={t("sky.filters")} onClose={onClose}>
      <p className="mb-1 flex min-h-9 items-center justify-between gap-3 text-[13.5px] text-ivory-400">
        <span>{t("sky.f.shown", { n: shown, all: model.n })}</span>
        {filtered(value) > 0 && (
          <button className="link" onClick={() => onChange(NO_FILTER)}>
            {t("sky.f.clear")}
          </button>
        )}
      </p>
      <Head>{t("sky.f.states")}</Head>
      <div className="flex flex-wrap gap-1.5">
        {MARKS.map((m) => (
          <Choice key={m} on={value.states.includes(m)} onClick={() => onChange({ ...value, states: flip(value.states, m) })}>
            {!value.states.includes(m) && <Sign mark={m} size={16} />}
            {t(`sky.m.${m}`)}
          </Choice>
        ))}
      </div>
      <p className="mt-2 text-[12.5px] leading-relaxed text-ivory-500">{t("sky.legendHint")}</p>
      <Head>{t("sky.f.folders")}</Head>
      <div className="flex flex-wrap gap-1.5">
        {model.regions
          .filter((r) => r.path)
          .map((r) => (
            <Choice key={r.path} on={value.folders.includes(r.path)} onClick={() => onChange({ ...value, folders: flip(value.folders, r.path) })}>
              <span className="truncate">{r.name}</span>
              <span className="num opacity-60">{r.members.length}</span>
            </Choice>
          ))}
      </div>
      {tags.length > 0 && (
        <>
          <Head>{t("sky.f.tags")}</Head>
          <div className="flex flex-wrap gap-1.5">
            {[...top, ...value.tags.filter((x) => !top.includes(x))].map((x) => (
              <Choice key={x} on={value.tags.includes(x)} onClick={() => onChange({ ...value, tags: flip(value.tags, x) })}>
                <span className="truncate">{x}</span>
              </Choice>
            ))}
          </div>
          {tags.length > top.length && (
            <select className="field mt-2" value="" aria-label={t("sky.f.addTag")} onChange={(e) => e.target.value && onChange({ ...value, tags: [...new Set([...value.tags, e.target.value])] })}>
              <option value="">{t("sky.f.addTag")}</option>
              {tags.slice(top.length, 400).map(([x, n]) => (
                <option key={x} value={x}>
                  {x} ({n})
                </option>
              ))}
            </select>
          )}
        </>
      )}
      <Head>{t("sky.f.when")}</Head>
      <Segmented label={t("sky.f.when")} value={value.days} options={[[0, t("sky.f.any")], [7, t("sky.f.days", { n: 7 })], [30, t("sky.f.days", { n: 30 })], [90, t("sky.f.days", { n: 90 })]] as const} onChange={(days) => onChange({ ...value, days })} className="[&_button]:px-3" />
      <Head>{t("sky.l.title")}</Head>
      {LAYERS.map((k) => {
        const n = data?.items.filter((i) => i.kind === k).length;
        return (
          <div key={k} className="flex min-h-11 items-center gap-2.5">
            <Sign kind={k} mark={k as unknown as Mark} size={18} />
            <span className="flex-1 text-[14.5px] text-ivory-100">
              {t(`sky.l.${k}`)} {n !== undefined && <span className="num text-[13px] text-ivory-500">{n}</span>}
            </span>
            <Switch checked={layers.has(k)} onChange={() => onLayer(k)} label={t(`sky.l.${k}`)} />
          </div>
        );
      })}
      {layers.has("service") && data?.noAgent && <p className="mt-1 text-[13px] text-ember-400">{t("sky.l.noAgent")}</p>}
    </Side>
  );
}

type Todo = "revise" | "orphans" | "broken" | "stale";
export function TodoPanel({ model, onPick, onOpen, onClose }: { model: Model; onPick: (i: number) => void; onOpen: (i: number) => void; onClose: () => void }) {
  const t = useT();
  const where = useWhere();
  const [tab, setTab] = useState<Todo>("revise");
  const [most, setMost] = useState(40);
  const notes = useMemo(() => {
    const all = model.stars.slice(0, model.n).map((s, i) => ({ s, i }));
    const old = (a: { s: { modified: number } }, b: { s: { modified: number } }) => a.s.modified - b.s.modified;
    return { revise: all.filter((x) => x.s.state === 1).sort(old), orphans: all.filter((x) => x.s.orphan).sort(old) };
  }, [model]);
  const { broken, stale } = model.graph;
  const count = { revise: notes.revise.length, orphans: notes.orphans.length, broken: broken.length, stale: stale.length };
  const open = (i: number) => (
    <button className="pill-ghost size-10 shrink-0 px-0" onClick={() => onOpen(i)} title={t("sky.s.open")} aria-label={`${t("sky.s.open")} : ${model.stars[i]!.title}`}>
      <Icon name="note" className="size-[18px]" />
    </button>
  );
  const when = (i: number) => `${where(model.stars[i]!)}, ${fmtAgo(new Date(model.stars[i]!.modified * 1000).toISOString())}`;
  return (
    <Side title={t("sky.lists")} onClose={onClose}>
      <div role="group" aria-label={t("sky.lists")} className="mb-4 grid grid-cols-2 gap-2">
        {(["revise", "orphans", "broken", "stale"] as const).map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => (setTab(k), setMost(40))} className={`${tab === k ? "pill-ivory" : "pill"} h-10 justify-between px-3.5`}>
            <span className="truncate">{t(`sky.t.${k}`)}</span>
            <span className={`num text-[13px] font-normal ${tab === k ? "" : "text-ivory-500"}`}>{count[k]}</span>
          </button>
        ))}
      </div>
      <p className="mb-1 text-[13.5px] text-ivory-400">{count[tab] ? t(`sky.t.${tab}Lead`) : t("sky.t.nothing")}</p>
      <ul>
        {(tab === "revise" || tab === "orphans") && notes[tab].slice(0, most).map(({ s, i }) => <StarRow key={s.id} star={s} sub={when(i)} onPick={() => onPick(i)} end={open(i)} />)}
        {tab === "stale" && stale.slice(0, most).map(([i, n]) => <StarRow key={i} star={model.stars[i]!} sub={t("sky.t.changed", { n })} onPick={() => onPick(i)} end={open(i)} />)}
        {tab === "broken" &&
          broken.slice(0, most).map(([target, from]) => (
            <li key={target} className="row py-2.5">
              <p className="flex items-center gap-2 text-[14.5px] text-ivory-100">
                <Icon name="link" className="size-4 shrink-0 text-ember-400" />
                <span className="min-w-0 break-words">{target}</span>
              </p>
              <ul className="ml-6">
                {from.slice(0, 4).map((i) => (
                  <li key={i} className="flex items-center">
                    <button className="link tap min-w-0 flex-1 truncate py-1 text-left text-[13px]" onClick={() => onPick(i)}>
                      {t("sky.t.in", { title: model.stars[i]!.title })}
                    </button>
                    {open(i)}
                  </li>
                ))}
              </ul>
            </li>
          ))}
      </ul>
      {count[tab] > most && (
        <button className="link mt-3" onClick={() => setMost(most + 100)}>
          {t("sky.s.all", { n: count[tab] })}
        </button>
      )}
    </Side>
  );
}

export function PathPanel({ model, from, to, path, onFrom, onTo, onSwap, onPick, onClear, onClose }: { model: Model; from: number | null; to: number | null; path: number[] | null; onFrom: (i: number) => void; onTo: (i: number) => void; onSwap: () => void; onPick: (i: number) => void; onClear: () => void; onClose: () => void }) {
  const t = useT();
  const where = useWhere();
  return (
    <Side title={t("sky.path")} onClose={onClose}>
      <p className="mb-4 text-[14px] leading-relaxed text-ivory-300">{t("sky.p.lead")}</p>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 space-y-2">
          <StarField model={model} value={from} onPick={onFrom} label={t("sky.p.from")} notesOnly autoFocus={from === null} className="z-[2]" />
          <StarField key={from} model={model} value={to} onPick={onTo} label={t("sky.p.to")} notesOnly autoFocus={from !== null && to === null} />
        </div>
        <button className="pill-ghost size-10 shrink-0 px-0" onClick={onSwap} disabled={from === null && to === null} aria-label={t("sky.p.swap")} title={t("sky.p.swap")}>
          <Line name="swap" />
        </button>
      </div>
      {from !== null && to !== null && (
        <div className="mt-6" aria-live="polite">
          {path ? (
            <>
              <p className="flex items-baseline justify-between gap-3">
                <span className="voice text-[19px] text-ivory-100">{t("sky.p.steps", { n: path.length - 1 })}</span>
                <button className="link" onClick={onClear}>
                  {t("sky.p.clear")}
                </button>
              </p>
              <ol className="relative mt-2 before:absolute before:bottom-6 before:left-[8.5px] before:top-6 before:w-px before:bg-ember-400/70">
                {path.map((i) => (
                  <li key={i} className="relative list-none">
                    <button className="tap flex min-h-12 w-full items-center gap-3 text-left" onClick={() => onPick(i)}>
                      <span className="relative rounded-full bg-ink-950">
                        <Sign star={model.stars[i]!} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[14.5px] text-ivory-50">{model.stars[i]!.title}</span>
                        <span className="block truncate text-[12.5px] text-ivory-500">{where(model.stars[i]!)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <p className="voice text-[17px] text-ivory-200">{t("sky.p.nowhere")}</p>
          )}
        </div>
      )}
    </Side>
  );
}

/** The same sky as words: every constellation, its notes, how many links they have. */
export function TextList({ model, onPick, onOpen, onClose }: { model: Model; onPick: (i: number) => void; onOpen: (i: number) => void; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog title={t("sky.text")} onClose={onClose} wide>
      {model.regions.map((r) => (
        <details key={r.path} className="row group">
          <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3">
            <span className="title text-[16px]">{r.name || t("sky.root")}</span>
            <span className="num text-[13px] text-ivory-400">{t("sky.count", { n: r.members.length })}</span>
          </summary>
          <ul className="pb-3">
            {[...r.members]
              .sort((a, b) => model.stars[b]!.degree - model.stars[a]!.degree)
              .map((i) => {
                const s = model.stars[i]!;
                return (
                  <StarRow
                    key={s.id}
                    star={s}
                    sub={`${t(`sky.m.${s.hub ? "hub" : s.state === 1 ? "revise" : s.state === 3 ? "mastered" : s.orphan ? "orphan" : s.state === 2 ? "progress" : "plain"}`)}, ${t("sky.links", { n: s.degree })}`}
                    onPick={() => onPick(i)}
                    end={
                      <button className="pill-ghost size-10 shrink-0 px-0" onClick={() => onOpen(i)} aria-label={`${t("sky.s.open")} : ${s.title}`}>
                        <Icon name="note" className="size-[18px]" />
                      </button>
                    }
                  />
                );
              })}
          </ul>
        </details>
      ))}
    </Dialog>
  );
}

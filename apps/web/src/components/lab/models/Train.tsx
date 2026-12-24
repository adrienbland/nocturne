import type { LabHostState } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { bytes } from "../../server/admin";
import { Field, Meter, SectionTitle, Segmented } from "../../ui";
import { Slider } from "../Slider";
import { useClock } from "./Atelier";
import { goodSteps, slug, useAct, useDatasets, useLines, type Order } from "./api";

/** What is missing before the first training: one button, with its price. */
export function Setup({ host, admin }: { host: LabHostState; admin: boolean }) {
  const t = useT();
  const { env } = host;
  const go = useAct((_: void) => api("/api/lab/setup", { body: {} }));
  const stop = useAct((_: void) => api("/api/lab/stop", { body: {} }));
  return (
    <section className="panel p-6 sm:p-8">
      <h2 className="title text-[1.5rem] text-ivory-50">{t("lab.m.setup")}</h2>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{t("lab.m.setupLead")}</p>
      <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-5">
        {(
          [
            [bytes(env.download), "lab.m.toDownload"],
            [bytes(env.disk), "lab.m.onDisk"],
            [bytes(host.diskFree), "lab.m.free"],
          ] as [string, MessageKey][]
        ).map(([v, k]) => (
          <div key={k} className="flex flex-col-reverse">
            <dt className="mt-1 text-[13px] text-ivory-400">{t(k)}</dt>
            <dd className="figure num text-[2rem] text-ivory-50">{v}</dd>
          </div>
        ))}
      </dl>
      {env.installing ? (
        <div className="mt-7" role="status">
          <Meter value={env.progress} label={t("lab.m.setup")} className="h-2.5" />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="num min-w-0 truncate text-sm text-ivory-300">
              {Math.round(env.progress * 100)} %, {env.line}
            </p>
            <button className="pill-line" disabled={!admin || stop.isPending} onClick={() => stop.mutate()}>
              {t("lab.m.stop")}
            </button>
          </div>
        </div>
      ) : (
        <button className="pill-red mt-7" disabled={!admin || go.isPending} onClick={() => go.mutate()}>
          {t("lab.m.setupGo")}
        </button>
      )}
      {env.error && !env.installing && (
        <p role="alert" className="mt-4 text-sm text-crimson-300">
          {t("lab.m.setupFailed", { why: env.error })}
        </p>
      )}
    </section>
  );
}

/** What stands in the card's memory where this training would go: Ollama steps aside by itself, other programs do not. */
function roomFor(host: LabHostState, base: string) {
  const g = host.gpu;
  const need = host.bases.find((b) => b.id === base)?.vram ?? 0;
  if (!g || host.job || g.total - g.used >= need) return null;
  const others = g.by.filter((p) => p.kind === "other");
  const used = others.reduce((s, p) => s + p.used, 0);
  const tight = g.total - used < need;
  const names = tight ? others.map((p) => p.name).join(", ") : host.ollama.loaded.map((m) => m.name.replace(/:latest$/, "")).join(", ") || "Ollama";
  return { key: tight ? "tight" : "willFree", need: bytes(need), free: bytes(g.total - g.used), used: bytes(used), names };
}

const RATES = [5e-5, 1e-4, 2e-4, 5e-4] as const;

/** `order` is what a ready-made idea advises: everything stays open to change. */
export function TrainForm({ host, admin, order, onStarted, onQueued, onData }: { host: LabHostState; admin: boolean; order?: Order | null; onStarted: (id: string) => void; onQueued: () => void; onData: () => void }) {
  const t = useT();
  const clock = useClock();
  const advised = order?.settings;
  const sets = useDatasets();
  const usable = sets.data?.filter((d) => d.train >= 4) ?? [];
  const [chosen, setChosen] = useState(order?.dataset ?? "");
  const data = usable.find((d) => d.id === chosen) ?? usable[0];
  const [base, setBase] = useState(advised?.base ?? "qwen2.5-0.5b");
  const [named, setNamed] = useState<string | null>(null);
  const [steps, setSteps] = useState<number | null>(advised?.steps ?? null);
  const [lr, setLr] = useState<number>(advised?.lr ?? 2e-4);
  const [rank, setRank] = useState<number>(advised?.rank ?? 8);
  const lines = useLines();
  const taken = new Set(lines.data?.lines.map((l) => l.name));
  let auto = slug(data?.name ?? "") || "modele";
  for (let i = 2, root = auto.slice(0, 28); taken.has(auto); i++) auto = `${root}-${i}`;
  const name = named ?? auto;
  const n = steps ?? goodSteps(data?.train ?? 40);
  const wanted = () => ({ datasetId: data!.id, base, name, steps: n, lr, rank });
  const start = useAct(
    (_: void) => api<{ id: string }>("/api/lab/runs", { body: wanted() }),
    (r) => (setNamed(null), onStarted(r.id)),
  );
  const wait = useAct(
    (night: boolean) => api("/api/lab/queue", { body: { order: wanted(), night } }),
    () => (setNamed(null), toast(t("md.n.queued")), onQueued()),
  );
  // Seconds a step, from the last training of the same model.
  const past = host.runs.find((r) => r.base === base && r.pace && r.step >= 10);
  const about = past ? (past.pace!.seconds / past.step) * n : null;
  if (sets.data && !usable.length)
    return (
      <section>
        <SectionTitle>{t("lab.m.new")}</SectionTitle>
        <p className="mb-5 max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{t("lab.m.noData")}</p>
        <button className="pill-red" onClick={onData}>
          {t("lab.m.makeData")}
        </button>
      </section>
    );
  const passes = data ? (n * 4) / data.train : 0;
  const good = /^[a-z0-9][a-z0-9-]{0,31}$/.test(name);
  const why = !admin ? t("lab.m.needAdmin") : host.job ? t("lab.m.busy") : "";
  const room = roomFor(host, base);
  return (
    <section>
      <SectionTitle>{t("lab.m.new")}</SectionTitle>
      <form
        className="grid gap-x-12 gap-y-8 lg:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (data && good) start.mutate();
        }}
      >
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-medium text-ivory-200">{t("lab.m.base")}</legend>
          {host.bases.map((b) => (
            <label key={b.id} className="row flex cursor-pointer items-center gap-4 py-3.5">
              <input type="radio" name="base" className="peer sr-only" checked={base === b.id} onChange={() => setBase(b.id)} />
              <span className="grid size-5 shrink-0 place-items-center rounded-full border border-ivory-500 peer-checked:border-crimson-500 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ivory-100 [&>span]:opacity-0 peer-checked:[&>span]:opacity-100" aria-hidden="true">
                <span className="size-2.5 rounded-full bg-crimson-500" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ivory-50">{b.label}</span>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-ivory-400">{t(`lab.m.b.${b.id}` as MessageKey)}</span>
              </span>
              <span className="num shrink-0 text-right text-[13px] text-ivory-400">{b.cached ? t("lab.m.here") : t("lab.m.fetch", { s: bytes(b.download) })}</span>
            </label>
          ))}
          <p className="mt-3 text-[13px] leading-relaxed text-ivory-400">{t("lab.m.licence")}</p>
        </fieldset>

        <div className="grid min-w-0 content-start gap-5">
          <Field label={t("lab.m.data")}>
            <select className="field w-full" value={data?.id ?? ""} onChange={(e) => (setChosen(e.target.value), setSteps(null), setNamed(null))}>
              {usable.map((d) => (
                <option key={d.id} value={d.id}>
                  {t("lab.m.dataOption", { name: d.name, n: d.rows })}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("lab.m.name")}>
            <input className="field w-full" value={name} maxLength={32} aria-invalid={!good} onChange={(e) => setNamed(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} />
          </Field>
          <label className="block">
            <span className="flex items-baseline justify-between gap-3 text-[15px] text-ivory-100">
              {t("lab.m.steps")}
              <span className="num text-ivory-50">{n}</span>
            </span>
            <Slider min={20} max={1000} step={10} value={n} label={t("lab.m.steps")} onChange={setSteps} />
            <span className="block text-[13px] leading-relaxed text-ivory-400">{t("lab.m.stepsHint", { n: passes.toLocaleString("fr-FR", { maximumFractionDigits: passes < 10 ? 1 : 0 }) })}</span>
          </label>
          <div>
            <p className="mb-2 text-[15px] text-ivory-100">{t("lab.m.lr")}</p>
            <Segmented className="max-sm:[&_button]:px-2.5" label={t("lab.m.lr")} value={lr} options={RATES.map((r, i) => [r, t(`lab.m.lr.${i}` as MessageKey)] as const)} onChange={setLr} />
            <p className="mt-2 text-[13px] leading-relaxed text-ivory-400">{t("lab.m.lrHint")}</p>
          </div>
          <div>
            <p className="mb-2 text-[15px] text-ivory-100">{t("lab.m.rank")}</p>
            <Segmented label={t("lab.m.rank")} value={rank} options={[4, 8, 16, 32].map((r) => [r, String(r)] as const)} onChange={setRank} />
            <p className="mt-2 text-[13px] leading-relaxed text-ivory-400">{t("lab.m.rankHint")}</p>
          </div>
          {data && data.test === 0 && <p className="text-sm text-crimson-300">{t("lab.m.noTest")}</p>}
          {room && <p className="num border-l-2 border-ember-400 pl-3.5 text-[14px] leading-relaxed text-ivory-200">{t(`lab.g.${room.key}` as MessageKey, room)}</p>}
          {about !== null && <p className="num text-[14px] text-ivory-300">{t("md.a.about", { t: clock(about) })}</p>}
          <div className="flex flex-wrap items-center gap-2.5">
            <button className="pill-red" disabled={!data || !good || !!why || start.isPending}>
              {t(start.isPending ? "lab.m.starting" : "lab.m.start")}
            </button>
            <button type="button" className="pill-line" disabled={!data || !good || !admin || wait.isPending} onClick={() => wait.mutate(!host.job)}>
              {t(host.job ? "md.n.queueNext" : "md.n.queueNight")}
            </button>
            {why && <span className="text-sm text-ivory-400">{why}</span>}
          </div>
        </div>
      </form>
    </section>
  );
}

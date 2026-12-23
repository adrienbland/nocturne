import type { LabRow } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { askText, toast } from "../../../lib/menu";
import { MenuButton } from "../../ContextMenu";
import { Empty, Field, LoadError, SectionTitle, Segmented, Skeleton } from "../../ui";
import { Slider } from "../Slider";
import { useAct, useDataset, useDatasets, useRows, type DatasetFull, type Only } from "./api";

/** The examples: a question, the wanted answer. */
export function Data({ asked = "" }: { asked?: string }) {
  const t = useT();
  const sets = useDatasets();
  const [picked, setPicked] = useState(asked);
  useEffect(() => void (asked && setPicked(asked)), [asked]);
  const id = sets.data?.find((d) => d.id === picked)?.id ?? sets.data?.[0]?.id;
  const full = useDataset(id);
  const make = useAct(
    (name: string) => api<{ id: string }>("/api/lab/datasets", { body: { name } }),
    (d) => setPicked(d.id),
  );
  const create = () => void askText({ title: t("lab.m.newSet"), label: t("lab.m.setName"), value: "" }).then((n) => n?.trim() && make.mutate(n.trim()));
  if (sets.isLoading) return <Skeleton className="h-64" />;
  if (sets.isError) return <LoadError onRetry={() => void sets.refetch()} />;
  if (!sets.data?.length)
    return (
      <Empty
        title={t("lab.m.noSet")}
        action={
          <button className="pill-red" onClick={create}>
            {t("lab.m.newSet")}
          </button>
        }
      >
        {t("lab.m.noSetLead")}
      </Empty>
    );
  return (
    <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label={t("lab.m.sets")} className="min-w-0">
        <ul>
          {sets.data.map((d) => (
            <li key={d.id} className="row">
              <button className="flex w-full items-center gap-3 py-3 text-left" aria-current={d.id === id || undefined} onClick={() => setPicked(d.id)}>
                <span className={`h-9 w-[3px] shrink-0 rounded-full ${d.id === id ? "bg-crimson-500" : "bg-transparent"}`} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-ivory-50">{d.name}</span>
                  <span className="num mt-0.5 block text-[13px] text-ivory-400">{t("lab.m.examples", { n: d.rows })}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button className="pill-line mt-5" onClick={create}>
          {t("lab.m.newSet")}
        </button>
      </nav>
      {full.data && full.data.id === id ? <Editor key={id} d={full.data} /> : <Skeleton className="h-96" />}
    </div>
  );
}

function Editor({ d }: { d: DatasetFull }) {
  const t = useT();
  const url = `/api/lab/datasets/${d.id}`;
  const [system, setSystem] = useState(d.system);
  const [share, setShare] = useState(Math.round(d.testShare * 100));
  const change = useAct((b: { name?: string; system?: string; testShare?: number }) => api(url, { method: "PATCH", body: b }));
  const remove = useAct((_: void) => api(url, { method: "DELETE" }));
  const clean = useAct(
    (_: void) => api<{ removed: number }>(`${url}/rows/delete`, { body: { issues: true } }),
    (r) => toast(t("lab.m.removed", { n: r.removed })),
  );
  const c = d.checks;
  const wrong = ([["duplicates", c.duplicates], ["long", c.long], ["empty", c.empty]] as const).filter(([, n]) => n > 0);
  return (
    <div className="min-w-0">
      <div className="flex items-start justify-between gap-4">
        <h2 className="title min-w-0 break-words text-[1.6rem] leading-tight text-ivory-50">{d.name}</h2>
        <MenuButton
          label={t("lab.actions", { name: d.name })}
          build={() => [
            { label: t("lab.rename"), run: () => void askText({ title: t("lab.rename"), label: t("lab.m.setName"), value: d.name }).then((n) => n?.trim() && change.mutate({ name: n.trim() })) },
            d.rows > 0 && { label: t("lab.m.export"), run: () => window.location.assign(`${url}/export`) },
            { label: t("common.delete"), danger: true, run: () => confirm(t("lab.m.setDelete", { name: d.name })) && remove.mutate() },
          ]}
        />
      </div>

      <div className="mt-7 grid gap-x-10 gap-y-7 md:grid-cols-2">
        <div>
          <Field label={t("lab.m.system")} hint={t("common.optional")}>
            <textarea className="field py-2.5 min-h-[5.5rem] w-full" value={system} maxLength={4000} placeholder={t("lab.m.systemHint")} onChange={(e) => setSystem(e.target.value)} onBlur={() => system !== d.system && change.mutate({ system })} />
          </Field>
        </div>
        <label className="block">
          <span className="flex items-baseline justify-between gap-3 text-sm font-medium text-ivory-200">
            {t("lab.m.share")}
            <span className="num text-[15px] text-ivory-50">{share} %</span>
          </span>
          <Slider min={0} max={50} step={5} value={share} label={t("lab.m.share")} onChange={setShare} onCommit={(v) => v / 100 !== d.testShare && change.mutate({ testShare: v / 100 })} />
          <span className="block text-[13px] leading-relaxed text-ivory-400">{t("lab.m.shareHint", { a: d.train, b: d.test })}</span>
        </label>
      </div>

      {(wrong.length > 0 || (c.few && d.rows > 0)) && (
        <div className="panel-quiet mt-8 rounded-lg px-5 py-4" role="status">
          {c.few && d.rows > 0 && <p className="text-[15px] leading-relaxed text-ivory-200">{t("lab.m.few", { n: d.rows })}</p>}
          {wrong.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <ul className="text-[15px] leading-relaxed text-ivory-200">
                {wrong.map(([k, n]) => (
                  <li key={k}>{t(`lab.m.c.${k}` as MessageKey, { n })}</li>
                ))}
              </ul>
              <button className="pill-line" disabled={clean.isPending} onClick={() => clean.mutate()}>
                {t("lab.m.clean")}
              </button>
            </div>
          )}
        </div>
      )}

      <Add url={url} empty={d.rows === 0} />
      {d.rows > 0 && <Rows d={d} url={url} />}
    </div>
  );
}

type Way = "hand" | "paste" | "file" | "cards";
interface Added {
  added: number;
  skipped: number;
}

function Add({ url, empty }: { url: string; empty: boolean }) {
  const t = useT();
  const [way, setWay] = useState<Way>("hand");
  const [q, setQ] = useState("");
  const [a, setA] = useState("");
  const [text, setText] = useState("");
  const [over, setOver] = useState(false);
  const [units, setUnits] = useState<string[]>([]);
  const first = useRef<HTMLTextAreaElement>(null);
  const cards = useQuery({ queryKey: ["lab", "cards"], queryFn: () => api<{ unit: string; n: number }[]>("/api/lab/cards"), enabled: way === "cards" });
  const said = (r: Added) => toast(r.skipped ? t("lab.m.addedSkipped", { n: r.added, s: r.skipped }) : t("lab.m.added", { n: r.added }));
  const add = useAct((b: { text?: string; rows?: { prompt: string; answer: string }[] }) => api<Added>(`${url}/rows`, { body: b }), said);
  const take = useAct((u: string[]) => api<Added>(`${url}/cards`, { body: { units: u } }), said);
  const read = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 7_000_000) return toast(t("lab.m.tooBig"), { tone: "err" });
    add.mutate({ text: await f.text() });
  };
  return (
    <section className="mt-10">
      <SectionTitle>{t(empty ? "lab.m.addFirst" : "lab.m.add")}</SectionTitle>
      <Segmented
        className="max-sm:[&_button]:px-2.5"
        label={t("lab.m.add")}
        value={way}
        options={(["hand", "paste", "file", "cards"] as Way[]).map((w) => [w, t(`lab.m.way.${w}` as MessageKey)] as const)}
        onChange={setWay}
      />
      <div className="mt-5">
        {way === "hand" && (
          <form
            className="grid gap-4 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!q.trim() || !a.trim()) return;
              add.mutate({ rows: [{ prompt: q.trim(), answer: a.trim() }] }, { onSuccess: () => (setQ(""), setA(""), first.current?.focus()) });
            }}
          >
            <Field label={t("lab.m.q")}>
              <textarea ref={first} className="field py-2.5 min-h-[4.5rem] w-full" value={q} maxLength={8000} onChange={(e) => setQ(e.target.value)} />
            </Field>
            <Field label={t("lab.m.a")}>
              <textarea
                className="field py-2.5 min-h-[4.5rem] w-full"
                value={a}
                maxLength={8000}
                onChange={(e) => setA(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), e.currentTarget.form?.requestSubmit())}
              />
            </Field>
            <button className="pill-ivory justify-self-start" disabled={!q.trim() || !a.trim() || add.isPending}>
              {t("common.add")}
            </button>
          </form>
        )}
        {way === "paste" && (
          <>
            <Field label={t("lab.m.pasteLabel")}>
              <textarea className="field py-2.5 min-h-[9rem] w-full font-mono text-[13px]" value={text} placeholder={t("lab.m.pasteHint")} onChange={(e) => setText(e.target.value)} />
            </Field>
            <button className="pill-ivory mt-3" disabled={!text.trim() || add.isPending} onClick={() => add.mutate({ text }, { onSuccess: () => setText("") })}>
              {t("common.add")}
            </button>
          </>
        )}
        {way === "file" && (
          <label
            className={`grid min-h-40 cursor-pointer place-items-center rounded-lg border border-dashed px-6 py-8 text-center transition-colors ${over ? "border-crimson-500 bg-crimson-500/10" : "border-ivory-100/20 hover:border-ivory-100/40"}`}
            onDragOver={(e) => (e.preventDefault(), setOver(true))}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => (e.preventDefault(), setOver(false), void read(e.dataTransfer.files[0]))}
          >
            <span>
              <span className="block text-[15px] font-semibold text-ivory-50">{t("lab.m.drop")}</span>
              <span className="mx-auto mt-2 block max-w-[52ch] text-[13.5px] leading-relaxed text-ivory-400">{t("lab.m.dropHint")}</span>
            </span>
            <input type="file" accept=".csv,.tsv,.txt,.json,.jsonl" className="sr-only" onChange={(e) => (void read(e.target.files?.[0]), (e.target.value = ""))} />
          </label>
        )}
        {way === "cards" &&
          (cards.data?.length ? (
            <>
              <p className="mb-3 max-w-[60ch] text-[13.5px] leading-relaxed text-ivory-400">{t("lab.m.cardsLead")}</p>
              <ul className="max-h-72 overflow-y-auto pr-2">
                {cards.data.map((c) => (
                  <li key={c.unit} className="row">
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ivory-100">
                      <input type="checkbox" className="size-4 accent-crimson-500" checked={units.includes(c.unit)} onChange={(e) => setUnits((l) => (e.target.checked ? [...l, c.unit] : l.filter((x) => x !== c.unit)))} />
                      <span className="min-w-0 flex-1 truncate">{c.unit}</span>
                      <span className="num text-[13px] text-ivory-400">{c.n}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <button className="pill-ivory mt-4" disabled={!units.length || take.isPending} onClick={() => take.mutate(units, { onSuccess: () => setUnits([]) })}>
                {t("lab.m.cardsAdd", { n: cards.data.filter((c) => units.includes(c.unit)).reduce((s, c) => s + c.n, 0) })}
              </button>
            </>
          ) : (
            cards.data && <Empty compact>{t("lab.m.noCards")}</Empty>
          ))}
      </div>
    </section>
  );
}

function Rows({ d, url }: { d: DatasetFull; url: string }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<Only>("all");
  const [limit, setLimit] = useState(30);
  const [open, setOpen] = useState<number | null>(null);
  const rows = useRows(d.id, useDeferredValue(q.trim()), only, limit);
  useEffect(() => setLimit(30), [q, only]);
  const list = rows.data?.rows ?? [];
  return (
    <section className="mt-12">
      <SectionTitle>{t("lab.m.rows", { n: rows.data?.total ?? d.rows })}</SectionTitle>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input type="search" className="field min-w-0 flex-1 basis-56" placeholder={t("lab.m.search")} aria-label={t("lab.m.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        <Segmented
          label={t("lab.m.show")}
          value={only}
          options={(["all", "issues", "test"] as Only[]).map((o) => [o, t(`lab.m.only.${o}` as MessageKey)] as const)}
          onChange={setOnly}
        />
      </div>
      {!list.length && rows.data && <p className="py-6 text-[15px] text-ivory-400">{t(only === "issues" && !q ? "lab.m.allGood" : "lab.m.noRow")}</p>}
      <ul>
        {list.map((r) => (
          <Row key={r.id} r={r} url={url} open={open === r.id} onOpen={(v) => setOpen(v ? r.id : null)} />
        ))}
      </ul>
      {rows.data && rows.data.total > list.length && limit < 200 && (
        <button className="pill-line mt-5" onClick={() => setLimit(Math.min(200, limit + 50))}>
          {t("lab.m.moreRows", { n: Math.min(50, rows.data.total - list.length) })}
        </button>
      )}
      {rows.data && limit >= 200 && rows.data.total > 200 && <p className="mt-5 text-sm text-ivory-400">{t("lab.m.useSearch")}</p>}
    </section>
  );
}

function Row({ r, url, open, onOpen }: { r: LabRow; url: string; open: boolean; onOpen: (v: boolean) => void }) {
  const t = useT();
  const [q, setQ] = useState(r.prompt);
  const [a, setA] = useState(r.answer);
  const save = useAct(
    (_: void) => api(`${url}/rows/${r.id}`, { method: "PATCH", body: { prompt: q.trim(), answer: a.trim() } }),
    () => onOpen(false),
  );
  const del = useAct((_: void) => api(`${url}/rows/delete`, { body: { ids: [r.id] } }));
  if (open)
    return (
      <li className="row py-4">
        <form className="grid gap-3 md:grid-cols-2" onSubmit={(e) => (e.preventDefault(), save.mutate())} onKeyDown={(e) => e.key === "Escape" && onOpen(false)}>
          <textarea autoFocus className="field py-2.5 min-h-24 w-full" aria-label={t("lab.m.q")} value={q} maxLength={8000} onChange={(e) => setQ(e.target.value)} />
          <textarea className="field py-2.5 min-h-24 w-full" aria-label={t("lab.m.a")} value={a} maxLength={8000} onChange={(e) => setA(e.target.value)} />
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <button className="pill-ivory" disabled={!q.trim() || !a.trim() || save.isPending}>
              {t("common.save")}
            </button>
            <button type="button" className="pill-ghost" onClick={() => (setQ(r.prompt), setA(r.answer), onOpen(false))}>
              {t("common.cancel")}
            </button>
            <button type="button" className="pill-ghost ml-auto text-crimson-300" disabled={del.isPending} onClick={() => del.mutate()}>
              {t("common.delete")}
            </button>
          </div>
        </form>
      </li>
    );
  return (
    <li className="row">
      <button className="grid w-full gap-x-8 gap-y-1 py-3.5 text-left md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" onClick={() => onOpen(true)} title={t("common.edit")}>
        <span className="line-clamp-2 break-words text-[15px] text-ivory-50">{r.prompt || "–"}</span>
        <span className="min-w-0 text-[15px] text-ivory-300">
          <span className="line-clamp-2 break-words">{r.answer || "–"}</span>
          {(r.issues.length > 0 || r.split === "test") && (
            <span className="mt-1 block text-[13px] text-ivory-400">
              {r.issues.map((i) => (
                <span key={i} className="mr-3 text-crimson-300">
                  {t(`lab.m.i.${i}` as MessageKey)}
                </span>
              ))}
              {r.split === "test" && t("lab.m.isTest")}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

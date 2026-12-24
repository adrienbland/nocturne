import type { LabFlaw, LabFlawed, LabPair, LabQuality } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Dialog, Field, LoadError, Segmented, Skeleton } from "../../ui";
import { Person } from "../people";
import { useAct, useOllama, useQuality, type DatasetFull } from "./api";
import { Bars, INK } from "./charts";
import { Glass } from "./Glass";

const ORDER: LabFlaw[] = ["clash", "doubt", "private", "leak", "twin", "long", "empty"];

/** How healthy the examples are, what weighs on them, and the button that settles each thing. */
export function Care({ d }: { d: DatasetFull }) {
  const t = useT();
  const url = `/api/lab/datasets/${d.id}`;
  const q = useQuality(d.id);
  const [open, setOpen] = useState<LabFlaw | null>(null);
  const [reading, setReading] = useState(false);
  const [writing, setWriting] = useState(false);
  const fix = useAct(
    (flaw: LabFlaw) => api<{ changed: number }>(`${url}/repair`, { body: { flaw } }),
    (r) => toast(t("md.d.fixed", { n: r.changed })),
  );
  if (!d.rows)
    return (
      <div>
        <button className="pill-line" onClick={() => setWriting(true)}>
          {t("md.d.write")}
        </button>
        {writing && <Imagine d={d} onClose={() => setWriting(false)} />}
      </div>
    );
  if (!q.data) return q.isError ? <LoadError onRetry={() => void q.refetch()} /> : <Skeleton className="h-56" />;
  const c = q.data;
  const flaws = ORDER.filter((f) => c.counts[f] > 0);
  const word = c.rows < 40 && !flaws.length ? "md.d.small" : c.mark >= 85 ? "md.d.good" : c.mark >= 60 ? "md.d.fair" : "md.d.poor";
  const repair = (f: LabFlaw) => (f === "private" || confirm(t("md.d.fixSure", { n: c.counts[f] }))) && fix.mutate(f);
  return (
    <section className="lab-plate lit night">
      <h3 className="title mb-4 text-[1.15rem] text-ivory-50">{t("md.d.title")}</h3>
      <div className="grid gap-x-10 gap-y-7 sm:grid-cols-[9rem_minmax(0,1fr)]">
        <span role="img" aria-label={`${t("md.d.mark")} : ${c.mark}`}>
          <Glass score={c.mark / 100} className="mdl-glass-mid" />
        </span>
        <div className="min-w-0">
          <p className="max-w-[58ch] text-[15.5px] leading-relaxed text-ivory-100">{t(word)}</p>
          {flaws.length > 0 && (
            <ul className="mt-3">
              {flaws.map((f) => (
                <li key={f} className="row py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span className="figure num w-10 text-[1.5rem] text-ivory-50">{c.counts[f]}</span>
                    <span className="min-w-0 flex-1 basis-56">
                      <span className="block text-[15px] font-medium text-ivory-50">{t(`md.d.fl.${f}` as MessageKey)}</span>
                      <span className="block text-[13.5px] leading-relaxed text-ivory-400">{t(`md.d.fl.${f}.what` as MessageKey)}</span>
                    </span>
                    <span className="flex gap-1.5">
                      <button className="pill-ghost" aria-expanded={open === f} onClick={() => setOpen(open === f ? null : f)}>
                        {t(open === f ? "lab.m.less" : "md.d.see")}
                      </button>
                      {f !== "clash" && f !== "doubt" && (
                        <button className="pill-line" disabled={fix.isPending} onClick={() => repair(f)}>
                          {t(`md.d.fix.${f}` as MessageKey)}
                        </button>
                      )}
                    </span>
                  </div>
                  {open === f && <Flawed list={c.flawed.filter((x) => x.flaw === f)} url={url} />}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button className="pill-ivory" disabled={c.checked >= c.rows} onClick={() => setReading(true)}>
              {t("md.d.review")}
            </button>
            <button className="pill-line" onClick={() => setWriting(true)}>
              {t("md.d.write")}
            </button>
            <span className="num ml-1 text-[13px] text-ivory-400">{t("md.d.checked", { n: c.checked, m: c.rows })}</span>
          </div>
        </div>
      </div>
      <Shape c={c} />
      {reading && <Reading d={d} answers={c.answers?.map((a) => a.answer) ?? null} onClose={() => setReading(false)} />}
      {writing && <Imagine d={d} onClose={() => setWriting(false)} />}
    </section>
  );
}

/** How the answers and the lengths are spread. */
function Shape({ c }: { c: LabQuality }) {
  const t = useT();
  const top = c.answers?.[0];
  const most = Math.max(...c.lengths, 1);
  return (
    <div className="mt-9 grid gap-x-12 gap-y-9 md:grid-cols-2">
      {c.answers && top && c.answers.length > 1 && (
        <div className="min-w-0">
          <p className="mb-3 text-[14px] font-medium text-ivory-200">{t("md.d.answers")}</p>
          <Bars text={String} rows={c.answers.slice(0, 8).map((a, i) => ({ key: a.answer, label: a.answer, value: a.n, color: i === 0 && a.n / c.rows > 0.6 ? INK.main : INK.plain }))} />
          {top.n / c.rows > 0.6 && <p className="mt-3 text-[13.5px] leading-relaxed text-ivory-300">{t("md.d.answersLead", { a: top.answer })}</p>}
          {c.tooFew.length > 0 && <p className="mt-2 text-[13.5px] leading-relaxed text-ivory-400">{t("md.d.tooFew", { list: c.tooFew.slice(0, 6).join(", ") + (c.tooFew.length > 6 ? "…" : "") })}</p>}
        </div>
      )}
      <div className="min-w-0">
        <p className="mb-3 text-[14px] font-medium text-ivory-200">{t("md.d.lengths")}</p>
        <div className="mdl-week mdl-lengths" role="img" aria-label={t("md.d.lengths")}>
          {c.lengths.map((n, i) => (
            <span key={i} title={`${i * 64}${i === 8 ? "+" : `-${(i + 1) * 64}`} : ${n}`}>
              <span style={{ height: n ? `${Math.max(3, (n / most) * 100)}%` : 0, "--ink": i === 8 ? INK.main : INK.plain, animationDelay: `${i * 40}ms` } as CSSProperties} />
            </span>
          ))}
        </div>
        <p className="num mt-1.5 flex justify-between text-[12.5px] text-ivory-400">
          <span>0</span>
          <span>256</span>
          <span>512+</span>
        </p>
      </div>
    </div>
  );
}

function Flawed({ list, url }: { list: LabFlawed[]; url: string }) {
  const t = useT();
  const say = useAct((b: { row: number; answer?: string; drop?: boolean }) => api(`${url}/review`, { body: b }));
  return (
    <ul className="mt-3 border-l border-ivory-100/15 pl-4">
      {list.slice(0, 10).map((f) => (
        <li key={`${f.id}-${f.flaw}`} className="py-2.5 text-[14px]">
          <p className="line-clamp-3 whitespace-pre-line break-words text-ivory-100">{f.prompt || "–"}</p>
          {f.flaw === "clash" ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {/* Keeping one answer takes the other row out. */}
              {[
                { text: f.answer, drop: f.otherId },
                { text: f.other ?? "", drop: f.id },
              ].map((o, i) => (
                <button key={i} className="pill-line h-auto min-h-10 max-w-full whitespace-normal py-1.5 text-left" title={t("md.d.keepThis")} disabled={say.isPending || o.drop === null} onClick={() => say.mutate({ row: o.drop!, drop: true })}>
                  <span className="line-clamp-2 break-words">{o.text}</span>
                </button>
              ))}
            </div>
          ) : f.flaw === "doubt" ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-ivory-300">{f.answer}</span>
              <button className="pill-line" disabled={say.isPending} onClick={() => say.mutate({ row: f.id })}>
                {t("md.d.itIsRight")}
              </button>
              <button className="pill-line" disabled={say.isPending} onClick={() => say.mutate({ row: f.id, answer: f.other! })}>
                {t("md.d.change", { a: f.other ?? "" })}
              </button>
            </div>
          ) : (
            <p className="mt-0.5 line-clamp-2 break-words text-ivory-400">{f.flaw === "private" ? f.other : f.answer}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

interface Card {
  id: number;
  prompt: string;
  answer: string;
}
/** One example at a time: keep, correct or take out, without leaving the keyboard. */
function Reading({ d, answers, onClose }: { d: DatasetFull; answers: string[] | null; onClose: () => void }) {
  const t = useT();
  const url = `/api/lab/datasets/${d.id}/review`;
  const [list, setList] = useState<Card[] | null>(null);
  const [done, setDone] = useState(0);
  const [text, setText] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const more = () => void api<Card[]>(url).then(setList);
  useEffect(more, []);
  const now = list?.[0];
  const send = useAct((b: { row: number; answer?: string; drop?: boolean }) => api(url, { body: b }));
  const next = (b: { answer?: string; drop?: boolean }) => {
    if (!now || !list) return;
    // The next card is there before the server has answered.
    send.mutate({ row: now.id, ...b }, { onSuccess: () => list.length === 1 && more() });
    if (list.length > 1) setList(list.slice(1));
    ((setText(null), setDone(done + 1)), box.current?.focus());
  };
  useEffect(() => box.current?.focus(), [!!now]);
  const short = answers && answers.length <= 6 ? answers : null;
  return (
    <Dialog wide title={t("md.d.review")} onClose={onClose}>
      <p className="text-[14.5px] leading-relaxed text-ivory-400">{t("md.d.reviewLead")}</p>
      {!list ? (
        <Skeleton className="mt-6 h-64" />
      ) : !now ? (
        <div className="mt-8 flex items-center gap-5">
          <Person size={90} pose="cheer" cloak="crimson" />
          <p className="text-[16px] text-ivory-100">{t("md.d.reviewDone")}</p>
        </div>
      ) : (
        <div
          ref={box}
          tabIndex={-1}
          className="mt-6 outline-none"
          onKeyDown={(e) => {
            if (e.target !== box.current) return;
            const n = Number(e.key);
            if (e.key === "Enter") (e.preventDefault(), next({}));
            else if (e.key === "Delete" || e.key === "Backspace") (e.preventDefault(), next({ drop: true }));
            else if (short && n >= 1 && n <= short.length) next({ answer: short[n - 1]! });
            else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) setText(now.answer);
          }}
        >
          <p className="max-h-60 overflow-y-auto whitespace-pre-line break-words rounded-md bg-ivory-100 px-5 py-4 text-[16px] leading-relaxed text-ink-950">{now.prompt}</p>
          {text === null ? (
            <p className="mt-4 max-h-48 overflow-y-auto whitespace-pre-line break-words px-1 text-[17px] font-semibold leading-relaxed text-ivory-50">{now.answer}</p>
          ) : (
            <textarea
              ref={field}
              autoFocus
              className="field mt-4 min-h-24 w-full py-3 text-[16px]"
              aria-label={t("lab.m.a")}
              value={text}
              maxLength={8000}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), text.trim() && next({ answer: text.trim() }));
                if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), setText(null), box.current?.focus());
              }}
            />
          )}
          {short && text === null && (
            <div className="mt-4 flex flex-wrap gap-2">
              {short.map((a, i) => (
                <button key={a} className={a === now.answer ? "pill-ivory" : "pill-line"} onClick={() => next({ answer: a })}>
                  <span className="num mr-1.5 opacity-60">{i + 1}</span> {a}
                </button>
              ))}
            </div>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button className="pill-red" onClick={() => next(text?.trim() ? { answer: text.trim() } : {})}>
              {t("md.d.reviewKeep")}
            </button>
            {text === null && (
              <button className="pill-line" onClick={() => setText(now.answer)}>
                {t("md.d.reviewEdit")}
              </button>
            )}
            <button className="pill-ghost" onClick={() => next({ drop: true })}>
              {t("md.d.reviewDrop")}
            </button>
            <span className="num ml-auto text-[14px] text-ivory-400">{done}</span>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** New examples written by a bigger model: a local one, or a far one once the text that leaves was read. */
function Imagine({ d, onClose }: { d: DatasetFull; onClose: () => void }) {
  const t = useT();
  const url = `/api/lab/datasets/${d.id}`;
  const models = useOllama();
  const local = models.data?.filter((m) => !m.name.startsWith("nocturne-") && !/embed/.test(m.name)) ?? [];
  const [who, setWho] = useState<"local" | "far">("local");
  const [picked, setPicked] = useState("");
  const [wish, setWish] = useState("");
  const [asked, setAsked] = useState("");
  const [agree, setAgree] = useState(false);
  const [got, setGot] = useState<{ pairs: LabPair[]; model: string } | null>(null);
  const [out, setOut] = useState<ReadonlySet<number>>(new Set());
  const model = local.find((m) => m.name === picked)?.name ?? local.find((m) => m.size > 3e9 && m.size < 8e9)?.name ?? local[0]?.name;
  const letter = useQuery({ queryKey: ["lab", "letter", d.id, asked], queryFn: () => api<{ sent: string; gateway: boolean }>(`${url}/imagine`, { body: { wish: asked } }), enabled: who === "far", retry: false });
  const go = useAct(
    (_: void) => api<{ pairs: LabPair[]; model: string }>(`${url}/imagine`, { body: who === "far" ? { wish, agree: true } : { wish, model } }),
    (r) => (setGot(r), setOut(new Set())),
  );
  const keep = useAct(
    (rows: LabPair[]) => api<{ added: number }>(`${url}/rows`, { body: { rows } }),
    (r) => (toast(t("lab.m.added", { n: r.added })), onClose()),
  );
  const kept = got?.pairs.filter((_, i) => !out.has(i)) ?? [];
  const change = (i: number, b: Partial<LabPair>) => setGot((g) => g && { ...g, pairs: g.pairs.map((p, j) => (j === i ? { ...p, ...b } : p)) });
  // What is agreed to is what is shown: another wish, another agreement.
  const stale = who === "far" && asked !== wish;
  const ok = who === "local" ? !!model : agree && !stale && !!letter.data?.gateway;
  return (
    <Dialog
      wide
      title={t("md.d.write")}
      onClose={onClose}
      footer={
        got?.pairs.length ? (
          <button className="pill-red" disabled={!kept.length || keep.isPending} onClick={() => keep.mutate(kept)}>
            {t("md.d.keepN", { n: kept.length })}
          </button>
        ) : undefined
      }
    >
      <p className="max-w-[62ch] text-[14.5px] leading-relaxed text-ivory-300">{t("md.d.writeLead")}</p>
      <div className="mt-5 grid gap-5">
        <Field label={t("md.d.wish")} hint={t("common.optional")}>
          <input className="field w-full" value={wish} maxLength={600} placeholder={t("md.d.wishHint")} onChange={(e) => (setWish(e.target.value), setAgree(false))} onBlur={() => setAsked(wish)} />
        </Field>
        <Segmented
          className="max-sm:[&_button]:px-2.5"
          label={t("md.d.who")}
          value={who}
          options={[
            ["local", t("md.d.who.local")],
            ["far", t("md.d.who.far")],
          ]}
          onChange={(w) => (setWho(w), setAsked(wish))}
        />
        {who === "local" ? (
          model ? (
            <div>
              <select className="field w-full max-w-sm" aria-label={t("md.d.who.local")} value={model} onChange={(e) => setPicked(e.target.value)}>
                {local.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name} {m.params && `(${m.params})`}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-[13.5px] text-ivory-400">{t("md.d.localHint")}</p>
            </div>
          ) : (
            <p className="text-[14.5px] text-ivory-300">{t("md.d.noModel")}</p>
          )
        ) : letter.isError ? (
          <p className="text-[14.5px] text-crimson-300">{letter.error.message}</p>
        ) : !letter.data ? (
          <Skeleton className="h-40" />
        ) : !letter.data.gateway ? (
          <p className="text-[14.5px] text-ivory-300">{t("md.d.noGateway")}</p>
        ) : (
          <div>
            <p className="mb-2 max-w-[66ch] text-[14px] leading-relaxed text-ivory-300">{t("md.d.farHint")}</p>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-ivory-100 px-4 py-3 font-mono text-[12.5px] leading-relaxed text-ink-950">{letter.data.sent}</pre>
            <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ivory-100">
              <input type="checkbox" className="size-4 accent-crimson-500" checked={agree} disabled={stale} onChange={(e) => setAgree(e.target.checked)} />
              {t("md.d.agree")}
            </label>
          </div>
        )}
        <button className="pill-ivory justify-self-start" disabled={!ok || go.isPending} onClick={() => go.mutate()}>
          {t(go.isPending ? "md.d.imagining" : "md.d.imagine")}
        </button>
      </div>
      {got && (
        <div className="mt-8" aria-live="polite">
          <p className="mb-3 text-[14.5px] text-ivory-300">{got.pairs.length ? t("md.d.proposed", { m: got.model }) : t("md.d.none")}</p>
          <ul>
            {got.pairs.map((p, i) => (
              <li key={i} className={`row grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 py-3 md:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1fr)] ${out.has(i) ? "opacity-45" : ""}`}>
                <label className="grid size-10 cursor-pointer place-items-center">
                  <input type="checkbox" className="size-4 accent-crimson-500" aria-label={t("md.d.reviewKeep")} checked={!out.has(i)} onChange={() => setOut((o) => (o.has(i) ? new Set([...o].filter((x) => x !== i)) : new Set([...o, i])))} />
                </label>
                <textarea className="field min-h-11 w-full py-2 text-[14px]" rows={2} aria-label={t("lab.m.q")} value={p.prompt} onChange={(e) => change(i, { prompt: e.target.value })} />
                <textarea className="field min-h-11 w-full py-2 text-[14px] max-md:col-start-2" rows={2} aria-label={t("lab.m.a")} value={p.answer} onChange={(e) => change(i, { answer: e.target.value })} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  );
}

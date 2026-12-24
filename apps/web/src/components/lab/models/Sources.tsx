import type { LabSource, LabSourceId, LabSourcePreview } from "@nocturne/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { AdminBar, useAdmin } from "../../server/admin";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Dialog, LoadError, SectionTitle, Skeleton, SwitchRow } from "../../ui";
import { Person, type Held } from "../people";
import { percent, useAct, useSources } from "./api";

const HOLD: Record<LabSourceId, Held> = { budget: "sack", cards: "book", commits: "tablet", notes: "paper", events: "lantern", files: "crate", folders: "basket", names: "quill", mails: "paper", sheets: "book", quiz: "tablet", fixes: "tablet", commands: "lantern", rules: "tablet", receipts: "sack", english: "quill", replies: "quill", tasks: "pointer" };
/** Read behind the administrator's door. */
const CLOSED: LabSourceId[] = ["commits", "notes", "folders", "names", "fixes"];
const MADE: LabSourceId[] = ["commands", "rules", "receipts", "english"];

/** What the hub already knows and can turn into examples, without anything leaving the machine. */
export function Sources({ onMade }: { onMade: (set: string) => void }) {
  const t = useT();
  const sources = useSources();
  const [open, setOpen] = useState<LabSource | null>(null);
  const [every, setEvery] = useState(false);
  if (!sources.data) return sources.isError ? <LoadError onRetry={() => void sources.refetch()} /> : <Skeleton className="h-64" />;
  // What can be used at once comes first; the rest waits folded.
  const list = [...sources.data].sort((a, b) => Number(!!b.dataset) - Number(!!a.dataset) || Number(b.count !== 0) - Number(a.count !== 0));
  return (
    <section className="mb-14">
      <SectionTitle>{t("lab.x.title")}</SectionTitle>
      <p className="-mt-1 mb-4 max-w-[66ch] text-[14.5px] leading-relaxed text-ivory-400">{t("lab.x.lead")}</p>
      <ul className="grid gap-x-12 lg:grid-cols-2">
        {(every ? list : list.slice(0, 8)).map((s, i) => (
          <li key={s.id} className="row">
            <button className="flex w-full items-center gap-4 py-3.5 text-left" onClick={() => setOpen(s)}>
              <Person size={60} still pose="walk" hold={HOLD[s.id]} seed={i} cloak={i % 2 ? "crimson" : "ivory"} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15.5px] font-semibold text-ivory-50">{t(`lab.x.${s.id}` as MessageKey)}</span>
                <span className="mt-0.5 block text-[13.5px] leading-relaxed text-ivory-400">
                  {t(`lab.x.${s.id}.what` as MessageKey)} {MADE.includes(s.id) && <span className="text-ivory-500">({t("md.i.madeShort")})</span>}
                </span>
              </span>
              <span className="num shrink-0 text-right text-[13px] text-ivory-400">{s.dataset ? t("lab.x.made", { n: s.dataset.rows }) : s.count !== null ? t("lab.m.examples", { n: s.count }) : t("lab.x.look")}</span>
            </button>
          </li>
        ))}
      </ul>
      {list.length > 8 && (
        <button className="pill-line mt-4" aria-expanded={every} onClick={() => setEvery(!every)}>
          {every ? t("lab.m.less") : t("lab.m.moreRows", { n: list.length - 8 })}
        </button>
      )}
      {open && <Preview source={open} onClose={() => setOpen(null)} onMade={(id) => (setOpen(null), onMade(id))} />}
    </section>
  );
}

/** The rows before they become examples: take out, correct, then keep. */
function Preview({ source: s, onClose, onMade }: { source: LabSource; onClose: () => void; onMade: (id: string) => void }) {
  const t = useT();
  const [repo, setRepo] = useState("");
  const [assistant, setAssistant] = useState(false);
  const [drop, setDrop] = useState<ReadonlySet<string>>(new Set());
  const [fix, setFix] = useState<Record<string, string>>({});
  const [shown, setShown] = useState(40);
  const options = { ...(repo ? { repo } : {}), ...(assistant ? { assistant } : {}) };
  const admin = useAdmin();
  const p = useQuery({ queryKey: ["lab", "preview", s.id, repo, assistant, admin.open], queryFn: () => api<LabSourcePreview>(`/api/lab/sources/${s.id}/preview`, { body: options }), placeholderData: keepPreviousData, staleTime: 60_000, retry: false });
  const save = useAct(
    (into: string | undefined) => api<{ id: string; added: number }>(`/api/lab/sources/${s.id}`, { body: { ...options, name: t(`lab.x.${s.id}` as MessageKey), into, drop: [...drop], fix } }),
    (r) => (toast(t("lab.m.added", { n: r.added })), onMade(r.id)),
  );
  const d = p.data;
  const kept = d ? d.rows.length - d.rows.filter((r) => drop.has(r.key)).length : 0;
  // Few different answers: they are chosen from a list, not typed.
  const answers = d && d.answers <= 40 ? [...new Set(d.rows.map((r) => r.answer))].sort((a, b) => a.localeCompare(b)) : null;
  const flip = (k: string) => setDrop((o) => (o.has(k) ? new Set([...o].filter((x) => x !== k)) : new Set([...o, k])));
  return (
    <Dialog
      wide
      title={t(`lab.x.${s.id}` as MessageKey)}
      onClose={onClose}
      footer={
        d && (
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <span className="num text-sm text-ivory-300">{t("lab.x.kept", { n: kept })}</span>
            <span className="flex flex-wrap gap-2">
              {s.dataset && (
                <button className="pill-red" disabled={!d.fresh || save.isPending} onClick={() => save.mutate(s.dataset!.id)}>
                  {d.fresh ? t("lab.x.complete", { n: d.fresh }) : t("lab.x.nothingNew")}
                </button>
              )}
              <button className={s.dataset ? "pill-line" : "pill-red"} disabled={!kept || save.isPending} onClick={() => save.mutate(undefined)}>
                {t("lab.x.make")}
              </button>
            </span>
          </div>
        )
      }
    >
      <p className="max-w-[64ch] text-[14.5px] leading-relaxed text-ivory-300">
        {t(`lab.x.${s.id}.how` as MessageKey)} {t("lab.x.stays")}
      </p>
      {(s.id === "commits" || s.id === "fixes") && d && (
        <div className="mt-4 grid gap-1">
          <select className="field w-full sm:w-72" aria-label={t("lab.x.repo")} value={repo} onChange={(e) => (setRepo(e.target.value), setDrop(new Set()))}>
            <option value="">{t("lab.x.allRepos")}</option>
            {d.repos.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
          <SwitchRow label={t("lab.x.assistant")} hint={d.skipped.assistant ? t("lab.x.assistantN", { n: d.skipped.assistant }) : undefined} checked={assistant} onChange={setAssistant} />
        </div>
      )}
      {p.isError && !admin.open && CLOSED.includes(s.id) ? (
        <div className="mt-5">
          <AdminBar />
        </div>
      ) : p.isError ? (
        <LoadError onRetry={() => void p.refetch()} />
      ) : !d ? (
        <Skeleton className="mt-5 h-72" />
      ) : !d.rows.length ? (
        <p className="mt-8 text-[15px] text-ivory-200">{t("lab.x.none")}</p>
      ) : (
        <div className={p.isPlaceholderData ? "opacity-60" : ""}>
          <ul className="mt-5 grid gap-1 text-[14px] text-ivory-300">
            <li className="num">{t("lab.x.found", { n: d.rows.length, a: d.answers })}</li>
            {d.skipped.short + d.skipped.twice > 0 && <li className="num">{t("lab.x.skipped", { n: d.skipped.short + d.skipped.twice })}</li>}
            {!d.enough && <li className="text-ember-400">{t(d.answers < 2 ? "lab.x.oneAnswer" : "lab.x.few")}</li>}
            {d.top && d.answers > 1 && d.top.share > 0.5 && <li className="text-ember-400">{t("lab.x.uneven", { a: d.top.answer.split("\n")[0]!, p: percent(d.top.share) })}</li>}
          </ul>
          <ul className="mt-4">
            {d.rows.slice(0, shown).map((r) => {
              const out = drop.has(r.key);
              const value = fix[r.key] ?? r.answer;
              return (
                <li key={r.key} className={`row grid items-start gap-x-5 gap-y-2 py-3 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] ${out ? "opacity-40" : ""}`}>
                  <span className="line-clamp-4 whitespace-pre-line break-words text-[14px] leading-relaxed text-ivory-200">{r.prompt}</span>
                  {answers ? (
                    <select className="field w-full" disabled={out} aria-label={t("lab.m.a")} value={value} onChange={(e) => setFix((f) => ({ ...f, [r.key]: e.target.value }))}>
                      {answers.map((a) => (
                        <option key={a}>{a}</option>
                      ))}
                    </select>
                  ) : (
                    <textarea className="field min-h-[4.2rem] w-full py-2 text-[14px]" disabled={out} aria-label={t("lab.m.a")} value={value} maxLength={2000} rows={Math.min(3, value.split("\n").length)} onChange={(e) => setFix((f) => ({ ...f, [r.key]: e.target.value }))} />
                  )}
                  <button className="pill-ghost justify-self-start sm:justify-self-end" onClick={() => flip(r.key)}>
                    {t(out ? "lab.x.putBack" : "lab.x.takeOut")}
                  </button>
                </li>
              );
            })}
          </ul>
          {d.rows.length > shown && (
            <button className="pill-line mt-4" onClick={() => setShown(shown + 100)}>
              {t("lab.m.moreRows", { n: Math.min(100, d.rows.length - shown) })}
            </button>
          )}
        </div>
      )}
    </Dialog>
  );
}

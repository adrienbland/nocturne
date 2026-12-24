import type { GhJob, GhJobLog, GhRun, GhRunDetail, GhStep, GhWorkflow, GhWorkflowDetail } from "@nocturne/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtAgo } from "../../../lib/date";
import { toast } from "../../../lib/menu";
import { MenuButton } from "../../ContextMenu";
import { Icon } from "../../Icon";
import { bytes, useAdmin } from "../../server/admin";
import { Confirm } from "../../server/kit";
import { Dialog, Empty, Field, Skeleton, SwitchRow } from "../../ui";
import { Bars } from "../../charts";
import { CiMark, ciTone } from "../common";
import { BranchSelect, gk, hubLink, hubUrl, useHub, useRefs } from "./shared";

/** GitHub Actions: the runs with their steps and logs, run again, stopped, launched by hand. */

/** "42 s", "3 min 05", "1 h 12". */
export function lasted(from: string | null, to: string | null, now = Date.now()) {
  if (!from) return "";
  const s = Math.max(0, Math.round(((to ? Date.parse(to) : now) - Date.parse(from)) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${two(s % 60)}` : `${Math.floor(s / 3600)} h ${two(Math.floor((s % 3600) / 60))}`;
}
const moving = (r: { status: string }) => r.status !== "completed";

export function Actions({ slug, id }: { slug: string; id: number | null }) {
  return id ? <Run key={id} slug={slug} id={id} /> : <Runs slug={slug} />;
}

function Runs({ slug }: { slug: string }) {
  const t = useT();
  const admin = useAdmin();
  const [workflow, setWorkflow] = useState("");
  const [branch, setBranch] = useState("");
  const [launch, setLaunch] = useState(false);
  const flows = useQuery({ queryKey: gk.one(slug, "workflows"), queryFn: () => api<GhWorkflow[]>(hubUrl(slug, "workflows")), staleTime: 60_000, retry: false });
  const q = useInfiniteQuery({
    queryKey: gk.one(slug, "runs", workflow, branch),
    initialPageParam: 1,
    queryFn: ({ pageParam }) => api<{ total: number; runs: GhRun[] }>(`${hubUrl(slug, "runs")}?n=20&page=${pageParam}${workflow ? `&workflow=${workflow}` : ""}${branch ? `&branch=${encodeURIComponent(branch)}` : ""}`),
    getNextPageParam: (last, all) => (all.length * 20 < last.total && all.length < 20 ? all.length + 1 : undefined),
    refetchInterval: (x) => (x.state.data?.pages[0]?.runs.some(moving) ? 5000 : 60_000),
    retry: false,
  });
  const act = useHub(slug);
  const [, go] = useLocation();
  const one = flows.data?.find((w) => String(w.id) === workflow);
  // A run may show on two pages when a new one pushed the list down.
  const runs = [...new Map((q.data?.pages ?? []).flatMap((p) => p.runs).map((r) => [r.id, r])).values()];
  if (flows.data && !flows.data.length && !runs.length && !q.isPending) return <Empty title={t("forge.gh.noWorkflow")}>{t("forge.gh.noWorkflowLead")}</Empty>;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select className="field min-w-0 flex-1 basis-40 sm:max-w-xs" aria-label={t("forge.gh.workflow")} value={workflow} onChange={(e) => setWorkflow(e.target.value)}>
          <option value="">{t("forge.gh.allWorkflows")}</option>
          {flows.data?.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
              {w.state === "active" ? "" : ` (${t("forge.gh.disabled")})`}
            </option>
          ))}
        </select>
        <div className="min-w-0 flex-1 basis-40 sm:max-w-52">
          <BranchSelect slug={slug} value={branch} onChange={setBranch} label={t("git.branch")} all={t("forge.gh.allBranches")} />
        </div>
        <div className="flex items-center gap-2 sm:ml-auto">
          <button className="pill-red" disabled={!admin.open || !flows.data?.length} onClick={() => setLaunch(true)}>
            <Icon name="play" className="size-3.5" /> {t("forge.gh.launch")}
          </button>
          {one && (
            <MenuButton
              label={t("forge.gh.menu", { name: one.name })}
              build={() => [
                { label: t("forge.gh.seeFile"), icon: "external", run: () => window.open(one.url, "_blank", "noopener") },
                { label: t(one.state === "active" ? "forge.gh.disable" : "forge.gh.enable"), disabled: !admin.open, run: () => act.mutate({ action: one.state === "active" ? "workflow-disable" : "workflow-enable", id: one.id }) },
              ]}
            />
          )}
        </div>
      </div>
      {!admin.open && <p className="mb-3 text-[13px] text-ivory-500">{t("forge.needAdmin")}</p>}
      {q.isPending && <Skeleton className="h-48" />}
      {q.isError && <p className="text-sm text-ivory-300">{q.error.message.split("\n")[0]}</p>}
      <Pace runs={runs} onPick={(r) => go(hubLink(slug, "actions", r.id))} />
      <ul className="space-y-2">
        {runs.map((r) => (
          <li key={r.id} className="smith-line arrive" data-tone={ciTone(r)}>
            <Link href={hubLink(slug, "actions", r.id)} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2.5 pl-5 pr-3.5 hover:text-white">
              <CiMark run={r} label={false} />
              <span className="min-w-0">
                <span className="block break-words text-[15px] text-ivory-100">{r.title}</span>
                <span className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-ivory-400">
                  <span>
                    {r.workflow} {r.number}
                  </span>
                  <span className="break-all">{r.branch}</span>
                </span>
              </span>
              <span className="text-right text-[13px] text-ivory-500">
                <span className="block">{fmtAgo(r.createdAt)}</span>
                <span className="num mt-0.5 block">{lasted(r.startedAt, moving(r) ? null : r.updatedAt)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {q.data && !runs.length && <Empty compact>{t("forge.gh.noRun")}</Empty>}
      {q.hasNextPage && (
        <button className="link mt-2 min-h-10" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          {t("forge.gh.older")}
        </button>
      )}
      {launch && <Launch slug={slug} flows={flows.data ?? []} first={workflow} onClose={() => setLaunch(false)} />}
    </>
  );
}

/** The last runs side by side, by how long they took: what got slower, what broke. */
function Pace({ runs, onPick }: { runs: GhRun[]; onPick: (r: GhRun) => void }) {
  const t = useT();
  const done = runs.filter((r) => !moving(r) && r.startedAt && r.conclusion !== "skipped" && r.conclusion !== "cancelled").slice(0, 24).reverse();
  if (done.length < 4) return null;
  const min = (r: GhRun) => Math.max(0, Date.parse(r.updatedAt) - Date.parse(r.startedAt!)) / 60_000;
  const good = done.filter((r) => ciTone(r) === "ok");
  const mid = good.map(min).sort((a, b) => a - b)[good.length >> 1];
  return (
    <section className="chart mb-6">
      <p className="mb-2 flex flex-wrap items-baseline gap-x-5 text-sm text-ivory-300">
        <span className="text-[15px] font-semibold text-ivory-50">{t("smith.hub.passed", { n: good.length, all: done.length })}</span>
        {mid !== undefined && <span>{t("smith.hub.usual", { time: spell(mid) })}</span>}
      </p>
      <Bars label={t("smith.hub.pace")} height={120} say={spell} onPick={(i) => onPick(done[i]!)} points={done.map((r) => ({ at: String(r.number), v: min(r), bad: ciTone(r) === "failed", note: `${r.workflow}, ${fmtAgo(r.createdAt)}` }))} />
    </section>
  );
}
const spell = (min: number) => (min < 1 ? `${Math.round(min * 60)} s` : min < 10 && min % 1 ? `${min.toLocaleString(document.documentElement.lang || "fr", { maximumFractionDigits: 1 })} min` : `${Math.round(min)} min`);

/** The steps of a job laid end to end, each as long as it lasted. */
function StepBar({ steps, at, onPick }: { steps: GhStep[]; at: number | null; onPick: (n: number) => void }) {
  const t = useT();
  const long = (s: GhStep) => (s.startedAt && s.completedAt ? Math.max(0, Date.parse(s.completedAt) - Date.parse(s.startedAt)) / 1000 : 0);
  const kept = steps.filter((s) => s.conclusion !== "skipped" && long(s) > 0);
  if (kept.length < 2) return null;
  return (
    <div className="smith-steps mb-4" role="group" aria-label={t("smith.hub.steps")}>
      {kept.map((s) => {
        const name = `${s.name}, ${lasted(s.startedAt, s.completedAt)}`;
        return <button key={s.number} style={{ flexGrow: long(s) }} aria-label={name} title={name} aria-pressed={at === s.number} data-bad={ciTone(s) === "failed" || undefined} onClick={() => onPick(s.number)} />;
      })}
    </div>
  );
}

/** A workflow by hand: the branch, and the fields its file asks for. */
export function Launch({ slug, flows, first, onClose }: { slug: string; flows: GhWorkflow[]; first?: string; onClose: () => void }) {
  const t = useT();
  const refs = useRefs(slug);
  const active = flows.filter((w) => w.state === "active");
  const [id, setId] = useState(first || String(active[0]?.id ?? ""));
  const [picked, setRef] = useState("");
  const ref = picked || refs.data?.main || "";
  const [values, setValues] = useState<Record<string, string>>({});
  const w = useQuery({ queryKey: gk.one(slug, "workflow", id, ref), queryFn: () => api<GhWorkflowDetail>(`${hubUrl(slug, `workflows/${id}`)}?ref=${encodeURIComponent(ref)}`), enabled: Boolean(id && ref), retry: false });
  const start = useHub(slug, () => (toast(t("forge.gh.launched")), onClose()));
  const inputs = w.data?.inputs ?? [];
  const value = (name: string) => values[name] ?? inputs.find((i) => i.name === name)?.default ?? "";
  const set = (name: string, v: string) => setValues({ ...values, [name]: v });
  const missing = inputs.some((i) => i.required && i.type !== "boolean" && !(value(i.name) || i.options[0]));
  return (
    <Dialog
      title={t("forge.gh.launchTitle")}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <button className="pill-ghost" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            className="pill-red"
            disabled={!w.data?.inputs || missing || start.isPending}
            onClick={() => start.mutate({ action: "dispatch", id: Number(id), ref, inputs: Object.fromEntries(inputs.map((i) => [i.name, value(i.name) || i.options[0] || (i.type === "boolean" ? "false" : "")])) })}
          >
            {t("forge.gh.launch")}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <Field label={t("forge.gh.workflow")}>
          <select className="field" value={id} onChange={(e) => (setId(e.target.value), setValues({}))}>
            {active.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("git.branch")}>
          <BranchSelect slug={slug} value={ref} onChange={setRef} label={t("git.branch")} />
        </Field>
        {w.isFetching && !w.data && <Skeleton className="h-16" />}
        {w.isError && <p className="text-sm text-ivory-300">{w.error.message.split("\n")[0]}</p>}
        {w.data && !w.data.inputs && <p className="text-sm leading-relaxed text-ivory-300">{t(w.data.missing ? "forge.gh.notOnBranch" : "forge.gh.notByHand", { file: w.data.path })}</p>}
        {inputs.map((i) =>
          i.type === "boolean" ? (
            <SwitchRow key={i.name} label={i.description || i.name} checked={value(i.name) === "true"} onChange={(v) => set(i.name, String(v))} />
          ) : (
            <Field key={i.name} label={i.description || i.name} hint={i.required ? undefined : t("forge.gh.optional")}>
              {i.options.length ? (
                <select className="field" value={value(i.name) || i.options[0]} onChange={(e) => set(i.name, e.target.value)}>
                  {i.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input className="field" type={i.type === "number" ? "number" : "text"} step="any" value={value(i.name)} onChange={(e) => set(i.name, e.target.value)} />
              )}
            </Field>
          ),
        )}
      </div>
    </Dialog>
  );
}

function Run({ slug, id }: { slug: string; id: number }) {
  const t = useT();
  const [, go] = useLocation();
  const admin = useAdmin();
  const q = useQuery({
    queryKey: gk.one(slug, "run", id),
    queryFn: () => api<GhRunDetail>(hubUrl(slug, `runs/${id}`)),
    refetchInterval: (x) => (x.state.data && moving(x.state.data) ? 3000 : false),
    retry: false,
  });
  const act = useHub(slug, (_, b) => toast(t(b.action === "cancel" ? "forge.gh.cancelled" : "forge.gh.rerunAsked")));
  const drop = useHub(slug, () => (toast(t("forge.gh.deleted")), go(hubLink(slug, "actions"))));
  const [deleting, setDeleting] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const r = q.data;
  const job = r?.jobs.find((j) => j.id === open) ?? r?.jobs.find((j) => ciTone(j) === "failed") ?? r?.jobs.find((j) => ciTone(j) === "running") ?? r?.jobs[0];
  const back = (
    <Link href={hubLink(slug, "actions")} className="link inline-flex min-h-10 items-center gap-1.5 text-sm">
      <Icon name="back" className="size-4" /> {t("forge.gh.allRuns")}
    </Link>
  );
  if (!r) return <>{back}{q.isError ? <p className="text-sm text-ivory-300">{q.error.message.split("\n")[0]}</p> : <Skeleton className="mt-3 h-64" />}</>;
  const busy = moving(r);
  const again = (action: string, more = {}) => act.mutate({ action, id: r.id, ...more });
  return (
    <>
      {back}
      <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h3 className="title break-words text-xl text-ivory-50">{r.title}</h3>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ivory-400">
            <CiMark run={r} />
            <span>
              {r.workflow} {r.number}
              {r.attempt > 1 && `, ${t("forge.gh.attempt", { n: r.attempt })}`}
            </span>
            <span className="break-all">{r.branch}</span>
            <span className="num">{r.commit.slice(0, 7)}</span>
            <span>{fmtAgo(r.createdAt)}</span>
            <span className="num">{lasted(r.startedAt, busy ? null : r.updatedAt)}</span>
            {r.actor && <span>{r.actor}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {busy ? (
            <button className="pill-line" disabled={!admin.open || act.isPending} onClick={() => again("cancel")}>
              {t("forge.gh.cancel")}
            </button>
          ) : (
            <>
              {ciTone(r) === "failed" && (
                <button className="pill-red" disabled={!admin.open || act.isPending} onClick={() => again("rerun-failed")}>
                  {t("forge.gh.rerunFailed")}
                </button>
              )}
              <button className="pill-line" disabled={!admin.open || act.isPending} onClick={() => again("rerun")}>
                {t("forge.gh.rerun")}
              </button>
            </>
          )}
          <MenuButton
            label={t("forge.gh.menu", { name: r.title })}
            build={() => [
              { label: t("forge.gh.openThere"), icon: "external", run: () => window.open(r.url, "_blank", "noopener") },
              { label: t("forge.gh.rerunDebug"), disabled: !admin.open || busy, run: () => again("rerun", { debug: true }) },
              { label: t("forge.gh.delete"), icon: "trash", danger: true, disabled: !admin.open || busy, run: () => setDeleting(true) },
            ]}
          />
        </div>
      </div>

      <div className="mt-6 grid gap-x-8 gap-y-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <ul className="space-y-1.5" aria-label={t("forge.gh.jobs")}>
          {r.jobs.map((j) => (
            <li key={j.id} className="smith-line" data-tone={ciTone(j)}>
              <button aria-pressed={job?.id === j.id} onClick={() => setOpen(j.id)} className={`flex min-h-11 w-full items-center gap-2.5 py-2 pl-5 pr-3 text-left text-sm ${job?.id === j.id ? "font-semibold text-ivory-50" : "text-ivory-300 hover:text-white"}`}>
                <CiMark run={j} label={false} />
                <span className="min-w-0 flex-1 break-words">{j.name}</span>
                <span className="num text-xs text-ivory-500">{lasted(j.startedAt, j.completedAt)}</span>
              </button>
            </li>
          ))}
          {!r.jobs.length && <li className="text-sm text-ivory-400">{t("forge.previewQueued")}</li>}
        </ul>
        <div className="min-w-0">
          {job && <Job key={`${job.id}`} slug={slug} job={job} onRerun={busy || !admin.open ? null : () => act.mutate({ action: "rerun-job", id: job.id })} />}
          {r.artifacts.length > 0 && (
            <section className="mt-8">
              <h4 className="mb-1 text-[13px] text-ivory-500">{t("forge.gh.artifacts")}</h4>
              <ul>
                {r.artifacts.map((a) => (
                  <li key={a.id} className="row flex min-h-11 items-center gap-3 py-2 text-sm">
                    {a.expired ? (
                      <span className="min-w-0 flex-1 break-words text-ivory-500">{a.name}</span>
                    ) : (
                      <a className="link min-w-0 flex-1 break-words" href={`${r.url}/artifacts/${a.id}`} target="_blank" rel="noreferrer">
                        {a.name}
                      </a>
                    )}
                    <span className="text-[13px] text-ivory-500">{a.expired ? t("forge.gh.expired") : bytes(a.size)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      {deleting && (
        <Confirm title={t("forge.gh.delete")} action={t("common.delete")} onClose={() => setDeleting(false)} onYes={() => drop.mutate({ action: "run-delete", id: r.id })}>
          <p>{t("forge.gh.deleteLead")}</p>
        </Confirm>
      )}
    </>
  );
}

function Job({ slug, job, onRerun }: { slug: string; job: GhJob; onRerun: (() => void) | null }) {
  const t = useT();
  const admin = useAdmin();
  const done = job.status === "completed";
  const [at, setAt] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const log = useQuery({ queryKey: gk.one(slug, "log", job.id, job.status), queryFn: () => api<GhJobLog>(hubUrl(slug, `jobs/${job.id}`)), enabled: done && admin.open, staleTime: Infinity, retry: false });
  return (
    <section>
      <div className="mb-1 flex min-h-10 items-center gap-3">
        <h4 className="min-w-0 flex-1 break-words text-[15px] font-semibold text-ivory-50">{job.name}</h4>
        {onRerun && (
          <button className="link min-h-10 text-sm" onClick={onRerun}>
            {t("forge.gh.rerunJob")}
          </button>
        )}
      </div>
      {!done && <p className="mb-2 text-[13px] text-ivory-400">{t("forge.gh.logLater")}</p>}
      {done && !admin.open && <p className="mb-2 text-[13px] text-ivory-400">{t("forge.gh.logAdmin")}</p>}
      {log.data?.gone && <p className="mb-2 text-[13px] text-ivory-400">{t("forge.gh.logGone")}</p>}
      {log.isError && <p className="mb-2 text-[13px] text-ivory-300">{log.error.message.split("\n")[0]}</p>}
      <StepBar
        steps={job.steps}
        at={at}
        onPick={(n) => {
          setAt(n);
          list.current?.querySelector(`[data-step="${n}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
        }}
      />
      <ol ref={list}>
        {job.steps.map((s) => (
          <Step key={s.number} step={s} text={log.data?.steps[s.number]} loading={log.isLoading} asked={at === s.number} />
        ))}
      </ol>
    </section>
  );
}

function Step({ step: s, text, loading, asked }: { step: GhStep; text?: string; loading: boolean; asked: boolean }) {
  const failed = ciTone(s) === "failed" && s.status === "completed";
  const [open, setOpen] = useState(failed);
  useEffect(() => {
    if (failed) setOpen(true);
  }, [failed]);
  useEffect(() => {
    if (asked) setOpen(true);
  }, [asked]);
  const quiet = s.conclusion === "skipped" || s.status === "queued" || s.status === "pending";
  return (
    <li className={`row ${asked ? "bg-ivory-100/[.06]" : ""}`} data-step={s.number}>
      <button className="flex min-h-11 w-full items-center gap-2.5 py-2 text-left text-sm" aria-expanded={open} disabled={!text && !loading} onClick={() => setOpen(!open)}>
        {quiet ? <span className="mx-0.5 size-2.5 shrink-0 rounded-full shadow-[inset_0_0_0_1.5px_#54545C]" aria-hidden="true" /> : <CiMark run={s} label={false} />}
        <span className={`min-w-0 flex-1 break-words ${quiet ? "text-ivory-500" : failed ? "font-semibold text-ivory-50" : "text-ivory-200"}`}>{s.name}</span>
        <span className="num text-xs text-ivory-500">{quiet ? "" : lasted(s.startedAt, s.completedAt)}</span>
        {(text || loading) && <Icon name="next" className={`size-3.5 shrink-0 text-ivory-500 transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} />}
      </button>
      {open && text && <Log text={text} />}
      {open && !text && loading && <Skeleton className="mb-3 h-24" />}
    </li>
  );
}

/** Colours of a terminal are dropped; what GitHub marks as an error, a warning or a command is kept. */
function Log({ text }: { text: string }) {
  const box = useRef<HTMLPreElement>(null);
  const lines = useMemo(() => text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "").split("\n"), [text]);
  // The first error is what one came for.
  useEffect(() => {
    const el = box.current;
    const bad = el?.querySelector<HTMLElement>("[data-bad]");
    if (el && bad) el.scrollTop = bad.offsetTop - el.offsetTop - el.clientHeight / 2;
  }, [lines]);
  return (
    <pre ref={box} tabIndex={0} className="mb-3 max-h-[26rem] overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-ink-950 p-3 font-mono text-[12.5px] leading-relaxed text-ivory-300">
      {lines.map((l, n) => {
        const mark = /^##\[(\w+)\]/.exec(l)?.[1];
        const words = mark ? l.slice(mark.length + 4) : l;
        if (mark === "endgroup") return null;
        return (
          <div key={n} data-bad={mark === "error" || undefined} className={mark === "error" ? "text-crimson-400" : mark === "warning" ? "text-ember-400" : mark === "group" || mark === "command" || mark === "section" ? "text-ivory-50" : undefined}>
            {words || " "}
          </div>
        );
      })}
    </pre>
  );
}

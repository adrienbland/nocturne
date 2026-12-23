import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ServiceCheck, ServiceCommit, ServiceDraft, ServiceFiles, ServiceMeta, ServiceSaved, ServiceTemplate, ServiceVersion } from "@nocturne/shared";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Dialog, Empty, Field, LoadError, Skeleton, SwitchRow, Tabs } from "../../ui";
import { useAdmin } from "../admin";
import { Confirm, say, useAgo, useSend } from "../kit";
import { Diff, Line, Panel } from "./common";

/**
 * A service described in Git, edited here: its compose.yaml, its .env (hidden until asked) and what
 * the page says of it. Nothing is saved before Compose has checked it and the changes were shown.
 */

const CodeEditor = lazy(() => import("../../code/Editor").then((m) => ({ default: m.CodeEditor })));
type Tab = "file" | "env" | "about" | "history";
interface Draft {
  compose: string;
  /** null: hidden, not touched. */
  env: string | null;
  meta: ServiceMeta;
  message: string;
}
const EMPTY: ServiceMeta = { title: "", category: "", about: "", url: "", note: "" };
const url = (name: string) => `/api/server/docker/services/${name}`;

/* ── An existing service ── */

export function ServiceSheet({ name, swap, onClose }: { name: string; swap?: { from: string; to: string }; onClose: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["service", name], queryFn: () => api<ServiceFiles>(url(name)), enabled: admin.open, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, retry: false });
  if (q.data) return <Loaded key={q.data.base} files={q.data} swap={swap} onClose={onClose} />;
  return (
    <Panel title={name} onClose={onClose}>
      {!admin.open ? <Empty title={t("admin.gateTitle")}>{t("dk.gate")}</Empty> : q.isError ? <LoadError onRetry={() => void q.refetch()} /> : <Skeleton className="h-96" />}
    </Panel>
  );
}

/** "ghcr.io/a/b:1.2" with another tag, wherever the file names that image. */
const retag = (compose: string, from: string, to: string) => compose.split(from).join(from.replace(/:[^:/]+$/, `:${to}`));

function Loaded({ files, swap, onClose }: { files: ServiceFiles; swap?: { from: string; to: string }; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const start: Draft = { compose: swap ? retag(files.compose, swap.from, swap.to) : files.compose, env: null, meta: files.meta, message: swap && files.compose.includes(swap.from) ? t("dk.sv.msgTo", { name: files.meta.title, v: swap.to }) : "" };
  const [draft, setDraft] = useState(start);
  const [envBefore, setEnvBefore] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("file");
  const [gone, setGone] = useState(false);
  /** The editors keep their own text: a new number makes them start again from the draft. */
  const [gen, setGen] = useState(0);
  const dirty = draft.compose !== files.compose || (draft.env !== null && draft.env !== envBefore) || JSON.stringify(draft.meta) !== JSON.stringify(files.meta);
  const reveal = useSend(
    () => api<{ text: string }>(`${url(files.name)}/env`),
    [],
    (r) => (setEnvBefore(r.text), setDraft((d) => ({ ...d, env: r.text }))),
  );
  return (
    <Work
      title={files.meta.title || files.name}
      name={files.name}
      draft={draft}
      dirty={dirty}
      tab={tab}
      tabs={["file", "env", "about", "history"]}
      onTab={setTab}
      body={{ compose: draft.compose, ...(draft.env !== null && draft.env !== envBefore ? { env: draft.env } : {}), ...(JSON.stringify(draft.meta) !== JSON.stringify(files.meta) ? { meta: draft.meta } : {}), base: files.base }}
      metaChanged={JSON.stringify(draft.meta) !== JSON.stringify(files.meta)}
      running={files.enabled}
      onMessage={(message) => setDraft({ ...draft, message })}
      onSaved={() => {
        for (const k of ["service", "stacks", "server-jobs", "service-history"]) void qc.invalidateQueries({ queryKey: [k] });
        onClose();
      }}
      onClose={onClose}
      extra={
        <button className="pill-ghost text-crimson-400" onClick={() => setGone(true)}>
          {t("dk.sv.delete")}
        </button>
      }
    >
      {tab === "file" && (
        <>
          <Code key={`c${gen}`} path="compose.yaml" value={draft.compose} onChange={(compose) => setDraft((d) => ({ ...d, compose }))} />
          {files.others.length > 0 && <p className="mt-3 text-[13px] text-ivory-500">{t("dk.sv.others", { files: files.others.join(", ") })}</p>}
        </>
      )}
      {tab === "env" &&
        (draft.env === null ? (
          <div className="max-w-2xl">
            <p className="mb-4 text-[14.5px] leading-relaxed text-ivory-300">{t("dk.sv.envLead")}</p>
            {files.env.length > 0 && (
              <dl className="mb-6">
                {files.env.map((e) => (
                  <Line key={e.key} k={<span className="break-all font-mono text-[13px] text-ivory-200">{e.key}</span>}>
                    {e.set ? <span className="text-ivory-500">{t("dk.env.hidden")}</span> : <span className="text-ember-400">{t("dk.sv.envEmpty")}</span>}
                  </Line>
                ))}
              </dl>
            )}
            <button className="pill-line" disabled={reveal.isPending} onClick={() => reveal.mutate()}>
              {t(files.env.length ? "dk.sv.envShow" : "dk.sv.envAdd")}
            </button>
          </div>
        ) : (
          <>
            <Code key={`e${gen}`} path=".env" value={draft.env} onChange={(env) => setDraft((d) => ({ ...d, env }))} />
            <p className="mt-3 max-w-[70ch] text-[13px] leading-relaxed text-ivory-500">{t("dk.sv.envNote")}</p>
          </>
        ))}
      {tab === "about" && <About meta={draft.meta} onChange={(meta) => setDraft({ ...draft, meta })} />}
      {tab === "history" && (
        <History
          name={files.name}
          current={files.compose}
          onTake={(v, c) => {
            setDraft({
              ...draft,
              compose: v.compose ?? draft.compose,
              meta: v.meta ? { ...EMPTY, ...Object.fromEntries(Object.entries(v.meta).filter(([k, x]) => k in EMPTY && typeof x === "string")) } : draft.meta,
              message: t("dk.sv.msgBack", { hash: v.hash.slice(0, 7), subject: c.subject }).slice(0, 200),
            });
            setGen(gen + 1);
            setTab("file");
            toast(t("dk.sv.taken"));
          }}
        />
      )}
      {gone && <DeleteService files={files} onClose={() => setGone(false)} onDone={onClose} />}
    </Work>
  );
}

/* ── A new one ── */

const SCRATCH = (name: string) => `name: ${name}
services:
  ${name}:
    image: 
    container_name: ${name}
    restart: unless-stopped
    ports:
      - "\${BIND}:\${PORT}:80"
    volumes:
      - data:/data
    mem_limit: 512m
networks:
  default:
    ipam:
      config:
        - subnet: \${SUBNET}
volumes:
  data:
`;
/** The project keeps the name of its folder; its containers follow. */
const rename = (compose: string, from: string, to: string) =>
  compose
    .replace(/^name:.*$/m, `name: ${to}`)
    .replace(/^(\s+container_name:\s*)(\S+)\s*$/gm, (l, k: string, v: string) => (v === from || v.startsWith(`${from}-`) ? `${k}${to}${v.slice(from.length)}` : l));

export function NewService({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const list = useQuery({ queryKey: ["service-templates"], queryFn: () => api<ServiceTemplate[]>("/api/server/docker/templates"), staleTime: Infinity });
  const [pick, setPick] = useState<ServiceTemplate | null>(null);
  const [find, setFind] = useState("");
  if (pick) return <Create key={pick.id} from={pick} onBack={() => setPick(null)} onClose={onClose} onCreated={onCreated} />;
  const cats = [...new Set((list.data ?? []).map((x) => x.category))];
  const about = (x: ServiceTemplate) => t(`dk.tpl.${x.id}` as MessageKey);
  const match = (x: ServiceTemplate) => !find || `${x.title} ${x.category} ${about(x)}`.toLowerCase().includes(find.toLowerCase());
  return (
    <Panel title={t("dk.new")} lead={t("dk.new.lead")} onClose={onClose}>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <input className="field min-w-0 flex-1 basis-52 sm:max-w-xs" type="search" placeholder={t("dk.new.find")} aria-label={t("dk.new.find")} value={find} onChange={(e) => setFind(e.target.value)} />
        <button className="pill-line" disabled={!admin.open} onClick={() => setPick({ id: "", title: "", category: "", port: 4410, compose: SCRATCH("mon-service"), env: "BIND={bind}\nPORT={port}\nSUBNET={subnet}\n" })}>
          {t("dk.new.scratch")}
        </button>
        {!admin.open && <span className="text-[13px] text-ivory-500">{t("server.needAdmin")}</span>}
      </div>
      {!list.data ? (
        <Skeleton className="h-72" />
      ) : (
        <div className="gap-x-12 md:columns-2">
          {cats
            .filter((c) => list.data.some((x) => x.category === c && match(x)))
            .map((c) => (
              <section key={c} className="mb-7 break-inside-avoid">
                <h3 className="mb-1 text-sm font-medium text-ivory-400">{c}</h3>
                <ul>
                  {list.data
                    .filter((x) => x.category === c && match(x))
                    .map((x) => (
                      <li key={x.id} className="row">
                        <button className="group block w-full py-3 text-left disabled:opacity-60" disabled={!admin.open} onClick={() => setPick(x)}>
                          <span className="title block text-[17px] text-ivory-100 group-hover:text-ivory-50">{x.title}</span>
                          <span className="mt-0.5 block text-[14px] leading-relaxed text-ivory-400">{about(x)}</span>
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))}
        </div>
      )}
    </Panel>
  );
}

function Create({ from, onBack, onClose, onCreated }: { from: ServiceTemplate; onBack: () => void; onClose: () => void; onCreated: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const [name, setName] = useState(from.id || "mon-service");
  const [tab, setTab] = useState<Tab>("about");
  const [gen, setGen] = useState(0);
  const [draft, setDraft] = useState<Draft>({ compose: from.compose, env: from.env, message: "", meta: { ...EMPTY, title: from.title, category: from.category, about: from.id ? t(`dk.tpl.${from.id}` as MessageKey) : "" } });
  const free = useQuery({ queryKey: ["free-port", from.id], queryFn: () => api<{ port: number; bind: string; subnet: string }>(`/api/server/docker/free-port?near=${from.port}`), staleTime: 0, gcTime: 0, refetchOnWindowFocus: false, retry: false });
  const got = free.data;
  useEffect(() => {
    if (!got) return;
    setDraft((d) => ({
      ...d,
      env: (d.env ?? "").replace("{bind}", got.bind).replace("{port}", String(got.port)).replace("{subnet}", got.subnet),
      meta: { ...d.meta, url: d.meta.url || `http://${got.bind}:${got.port}` },
    }));
    setGen((g) => g + 1);
  }, [got]);
  const okName = /^[a-z0-9][a-z0-9-]{0,40}$/.test(name);
  if (free.isError)
    return (
      <Panel title={from.title || t("dk.new.scratch")} onClose={onClose}>
        <LoadError onRetry={() => void free.refetch()} />
      </Panel>
    );
  return (
    <Work
      create
      title={from.title || t("dk.new.scratch")}
      name={name}
      draft={draft}
      dirty
      quiet
      blocked={!okName || !got}
      tab={tab}
      tabs={["about", "file", "env"]}
      onTab={setTab}
      body={{ compose: draft.compose, env: draft.env ?? "", meta: { ...draft.meta, title: draft.meta.title || name } }}
      metaChanged={false}
      running={false}
      onMessage={(message) => setDraft({ ...draft, message })}
      onSaved={() => (void qc.invalidateQueries({ queryKey: ["stacks"] }), void qc.invalidateQueries({ queryKey: ["server-jobs"] }), onCreated())}
      onClose={onClose}
      extra={
        <button className="pill-ghost" onClick={onBack}>
          {t("dk.new.back")}
        </button>
      }
    >
      {tab === "about" && (
        <div className="space-y-5">
          <div className="max-w-2xl">
            <Field label={t("dk.sv.name")}>
              <input
                className="field font-mono text-[14px]"
                value={name}
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={!okName}
                onChange={(e) => {
                  const next = e.target.value.toLowerCase().replace(/[\s_]+/g, "-");
                  if (/^[a-z0-9][a-z0-9-]{0,40}$/.test(next)) setDraft((d) => ({ ...d, compose: rename(d.compose, /^name:\s*(\S+)/m.exec(d.compose)?.[1] ?? name, next) }));
                  setName(next);
                }}
              />
              <span className="mt-1.5 block text-[13px] text-ivory-500">{t(okName ? "dk.sv.nameHint" : "dk.sv.nameBad")}</span>
            </Field>
          </div>
          <About meta={draft.meta} onChange={(meta) => setDraft({ ...draft, meta })} />
        </div>
      )}
      {tab === "file" && <Code key={`c${gen}`} path="compose.yaml" value={draft.compose} onChange={(compose) => setDraft((d) => ({ ...d, compose }))} />}
      {tab === "env" && (
        <>
          <Code key={`e${gen}`} path=".env" value={draft.env ?? ""} onChange={(env) => setDraft((d) => ({ ...d, env }))} />
          <p className="mt-3 max-w-[70ch] text-[13px] leading-relaxed text-ivory-500">{t("dk.sv.envGenerate")}</p>
        </>
      )}
    </Work>
  );
}

/* ── The work: write, check, look at the changes, save ── */

interface WorkProps {
  title: string;
  name: string;
  draft: Draft;
  dirty: boolean;
  /** Leaving loses nothing worth a question. */
  quiet?: boolean;
  blocked?: boolean;
  create?: boolean;
  tab: Tab;
  tabs: Tab[];
  onTab: (t: Tab) => void;
  body: ServiceDraft;
  metaChanged: boolean;
  running: boolean;
  onMessage: (m: string) => void;
  onSaved: () => void;
  onClose: () => void;
  extra: ReactNode;
  children: ReactNode;
}
const TAB: Record<Tab, MessageKey> = { file: "dk.sv.tab.file", env: "dk.sv.tab.env", about: "dk.sv.tab.about", history: "dk.sv.tab.history" };

function Work({ title, name, draft, dirty, quiet, blocked, create = false, tab, tabs, onTab, body, metaChanged, running, onMessage, onSaved, onClose, extra, children }: WorkProps) {
  const t = useT();
  const admin = useAdmin();
  const [seen, setSeen] = useState<ServiceCheck | null>(null);
  const [apply, setApply] = useState(true);
  const [leave, setLeave] = useState(false);
  const check = useMutation({ mutationFn: () => api<ServiceCheck>(`${url(name)}/check`, { body: { ...body, base: undefined, ...(create ? { create } : {}) } }), onSuccess: setSeen, onError: say });
  const save = useMutation({
    mutationFn: async () => {
      const r = await api<ServiceSaved>(url(name), { method: create ? "POST" : "PUT", body: { ...body, message: draft.message.trim() || undefined, ...(running ? { apply } : {}) } });
      // Saved whatever happens next: a launch that fails is told apart.
      if (create && apply) await api("/api/server/stacks", { body: { name, action: "enable" } }).catch(say);
      return r;
    },
    onSuccess: () => (toast(t(create ? "dk.sv.created" : "dk.sv.saved", { name: title })), onSaved()),
    onError: say,
  });
  const close = () => (dirty && !quiet ? setLeave(true) : onClose());
  const envNames = seen && [
    ...seen.env.added.map((k) => t("dk.sv.envAdded", { k })),
    ...seen.env.changed.map((k) => t("dk.sv.envChanged", { k })),
    ...seen.env.removed.map((k) => t("dk.sv.envRemoved", { k })),
  ];
  return (
    <Panel
      title={title}
      lead={seen ? t(seen.ok ? "dk.sv.review" : "dk.sv.refused") : undefined}
      onClose={close}
      tabs={seen ? undefined : <Tabs label={title} value={tab} options={tabs.map((x) => [x, t(TAB[x])])} onChange={onTab} />}
      footer={
        seen ? (
          <>
            <button className="pill-ghost" onClick={() => setSeen(null)}>
              {t("dk.sv.back")}
            </button>
            <button className="pill-red ml-auto" disabled={!seen.ok || !admin.open || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? t("dk.doing") : t(create ? (apply ? "dk.sv.createRun" : "dk.sv.create") : "dk.sv.save")}
            </button>
          </>
        ) : (
          <>
            {extra}
            <button className="pill-red ml-auto" disabled={!dirty || blocked || !admin.open || check.isPending} onClick={() => check.mutate()}>
              {check.isPending ? t("dk.sv.checking") : t("dk.sv.check")}
            </button>
          </>
        )
      }
    >
      {seen ? (
        <div className="space-y-7">
          {seen.error && (
            <section>
              <h3 className="title mb-2 text-[17px] text-crimson-400">{t("dk.sv.invalid")}</h3>
              <pre className="panel-quiet whitespace-pre-wrap break-words p-4 font-mono text-xs leading-relaxed text-ivory-200">{seen.error}</pre>
            </section>
          )}
          {seen.problems.length > 0 && <Notes title={t("dk.sv.problems")} items={seen.problems} bad />}
          {seen.warnings.length > 0 && <Notes title={t("dk.sv.warnings")} items={seen.warnings} />}
          <section>
            <h3 className="title mb-2 text-[17px] text-ivory-50">{t(create ? "dk.sv.newFile" : "dk.sv.diff")}</h3>
            <Diff text={seen.diff} empty={t("dk.sv.noDiff")} />
            {(envNames!.length > 0 || metaChanged) && (
              <ul className="mt-3 space-y-1 text-[14.5px] text-ivory-300">
                {!create && envNames!.map((x) => <li key={x}>{x}</li>)}
                {create && envNames!.length > 0 && <li>{t("dk.sv.envKept", { names: seen.env.added.join(", ") })}</li>}
                {metaChanged && <li>{t("dk.sv.metaChanged")}</li>}
              </ul>
            )}
          </section>
          {seen.ok && (
            <section className="max-w-2xl">
              <Field label={t("dk.sv.message")} hint={t("server.optional")}>
                <input className="field" maxLength={200} value={draft.message} onChange={(e) => onMessage(e.target.value)} placeholder={t(create ? "dk.sv.msgAdd" : "dk.sv.msgEdit", { name: title })} />
              </Field>
              {(create || running) && (
                <div className="mt-4">
                  <SwitchRow label={t(create ? "dk.sv.runNow" : "dk.sv.applyNow")} hint={t(create ? "dk.sv.runNowHint" : "dk.sv.applyHint")} checked={apply} onChange={setApply} />
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        children
      )}
      {leave && (
        <Confirm title={t("dk.sv.leave")} action={t("dk.sv.leaveYes")} onYes={onClose} onClose={() => setLeave(false)}>
          <p>{t("dk.sv.leaveLead")}</p>
        </Confirm>
      )}
    </Panel>
  );
}

function Notes({ title, items, bad = false }: { title: string; items: ServiceCheck["problems"]; bad?: boolean }) {
  const t = useT();
  return (
    <section>
      <h3 className={`title mb-1 text-[17px] ${bad ? "text-crimson-400" : "text-ember-400"}`}>{title}</h3>
      <ul>
        {items.map((p, i) => (
          <li key={i} className="row py-2.5 text-[15px] leading-relaxed text-ivory-200">
            {t(`dk.chk.${p.code}`, p.vars)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Code({ path, value, onChange }: { path: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="panel-quiet min-h-[46vh] flex-1 overflow-hidden">
      <Suspense fallback={<Skeleton className="h-full" />}>
        <CodeEditor path={path} value={value} onChange={onChange} onRun={() => {}} />
      </Suspense>
    </div>
  );
}

function About({ meta, onChange }: { meta: ServiceMeta; onChange: (m: ServiceMeta) => void }) {
  const t = useT();
  const set = (k: keyof ServiceMeta) => ({ value: meta[k], onChange: (e: { target: { value: string } }) => onChange({ ...meta, [k]: e.target.value }) });
  return (
    <div className="grid max-w-2xl gap-5 sm:grid-cols-2">
      <Field label={t("dk.sv.title")}>
        <input className="field" maxLength={80} {...set("title")} />
      </Field>
      <Field label={t("dk.sv.category")}>
        <input className="field" maxLength={40} {...set("category")} />
      </Field>
      <div className="sm:col-span-2">
        <Field label={t("dk.sv.about")}>
          <textarea className="field min-h-20" maxLength={500} rows={2} {...set("about")} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label={t("dk.sv.url")} hint={t("server.optional")}>
          <input className="field" type="url" maxLength={300} placeholder="http://" {...set("url")} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label={t("dk.sv.note")} hint={t("server.optional")}>
          <textarea className="field min-h-16" maxLength={500} rows={2} {...set("note")} />
        </Field>
      </div>
    </div>
  );
}

/* ── History ── */

function History({ name, current, onTake }: { name: string; current: string; onTake: (v: ServiceVersion, c: ServiceCommit) => void }) {
  const t = useT();
  const ago = useAgo();
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["service-history", name], queryFn: () => api<ServiceCommit[]>(`${url(name)}/history`), retry: false });
  const v = useQuery({ queryKey: ["service-version", name, open], queryFn: () => api<ServiceVersion>(`${url(name)}/history/${open}`), enabled: !!open, staleTime: Infinity, retry: false });
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-64" />;
  return (
    <>
      <p className="mb-3 max-w-[70ch] text-[14px] leading-relaxed text-ivory-400">{t("dk.hi.lead")}</p>
      <ol>
        {q.data.map((c) => (
          <li key={c.hash} className="row">
            <button className="flex min-h-12 w-full items-baseline gap-4 py-2.5 text-left" aria-expanded={open === c.hash} onClick={() => setOpen(open === c.hash ? null : c.hash)}>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[15px] text-ivory-100">{c.subject}</span>
                <span className="block text-[13px] text-ivory-500">
                  <span className="font-mono text-xs">{c.hash.slice(0, 7)}</span> {c.author}
                </span>
              </span>
              <span className="num shrink-0 text-[13px] text-ivory-400">{t("server.ago", { t: ago(c.date) })}</span>
            </button>
            {open === c.hash && (
              <div className="pb-5">
                {v.isError ? (
                  <LoadError onRetry={() => void v.refetch()} />
                ) : !v.data ? (
                  <Skeleton className="h-32" />
                ) : (
                  <>
                    <Diff text={v.data.diff} empty={t("dk.hi.other")} />
                    {v.data.compose !== null &&
                      (v.data.compose === current ? (
                        <p className="mt-3 text-[14px] text-ivory-400">{t("dk.hi.same")}</p>
                      ) : (
                        <button className="pill-line mt-3" onClick={() => onTake(v.data, c)}>
                          {t("dk.hi.back")}
                        </button>
                      ))}
                  </>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

/* ── Deleting: the volumes stay, unless said twice ── */

function DeleteService({ files, onClose, onDone }: { files: ServiceFiles; onClose: () => void; onDone: () => void }) {
  const t = useT();
  const [volumes, setVolumes] = useState(false);
  const [sure, setSure] = useState(false);
  const del = useSend(
    () => api(url(files.name), { method: "DELETE", body: { confirm: files.name, volumes } }),
    ["stacks", "server-jobs", "containers", "docker-storage"],
    () => (toast(t("dk.del.done", { name: files.meta.title })), onDone()),
  );
  if (sure)
    return (
      <Confirm title={t("dk.del.volTitle")} action={t("dk.del.volYes")} typed={files.name} onYes={() => del.mutate()} onClose={onClose}>
        <p>{t("dk.del.volLead")}</p>
        <p className="break-words font-medium text-ivory-50">{files.volumes.join(", ")}</p>
      </Confirm>
    );
  return (
    <Dialog
      title={t("dk.del.title", { name: files.meta.title })}
      onClose={onClose}
      footer={
        <>
          <button className="pill-ghost" onClick={onClose}>
            {t("server.cancel")}
          </button>
          <button className="pill-red" disabled={del.isPending} onClick={() => (volumes ? setSure(true) : (del.mutate(), onClose()))}>
            {t(volumes ? "dk.del.next" : "dk.sv.delete")}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-[15px] leading-relaxed text-ivory-300">
        <p>{t("dk.del.lead")}</p>
        {files.volumes.length > 0 ? <SwitchRow label={t("dk.del.volumes")} hint={files.volumes.join(", ")} checked={volumes} onChange={setVolumes} /> : <p>{t("dk.del.noVolume")}</p>}
      </div>
    </Dialog>
  );
}

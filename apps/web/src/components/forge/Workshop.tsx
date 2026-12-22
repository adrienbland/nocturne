import type { ForgeBranch, ForgePreview, ForgePreviewConfig, ForgePreviews, ForgeProject, ForgeWorkspace } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo, relativeDays } from "../../lib/date";
import { copyText } from "../../lib/menu";
import { AdminBar, useAdmin } from "../server/admin";
import { Dialog, Field, SectionTitle, SwitchRow } from "../ui";
import { fk, sayError } from "./common";

/** Previews and the workspace: everything that starts something on the server. */
export function Workshop({ project, branches, config, dockerfiles }: { project: ForgeProject; branches: ForgeBranch[]; config: ForgePreviewConfig | null; dockerfiles: string[] }) {
  const t = useT();
  return (
    <section aria-labelledby="forge-workshop" className="panel p-5 sm:p-7">
      <SectionTitle>
        <span id="forge-workshop">{t("forge.workshop")}</span>
      </SectionTitle>
      <p className="-mt-1 mb-6 max-w-[60ch] text-sm text-ivory-400">{t("forge.workshopLead")}</p>
      <AdminBar />
      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Previews name={project.name} branches={branches} config={config} dockerfiles={dockerfiles} />
        <Workspace name={project.name} />
      </div>
    </section>
  );
}

const address = (host: string | null, port: number) => `http://${host ?? location.hostname}:${port}`;
/** "dans 47 h", "demain". */
const inTime = (iso: string) => {
  const h = (Date.parse(iso) - Date.now()) / 3_600_000;
  if (h > 24) return relativeDays(Math.round(h / 24));
  return new Intl.RelativeTimeFormat(document.documentElement.lang || "fr", { numeric: "always" }).format(h >= 1 ? Math.round(h) : Math.max(1, Math.round(h * 60)), h >= 1 ? "hour" : "minute");
};

const LOOK: Record<ForgePreview["state"], [MessageKey, string]> = {
  queued: ["forge.previewQueued", "text-ivory-400"],
  building: ["forge.previewBuilding", "text-ember-400"],
  running: ["forge.previewRunning", "text-sage-400"],
  failed: ["forge.previewFailed", "text-crimson-400"],
  stopped: ["forge.previewStopped", "text-ivory-500"],
};

function Previews({ name, branches, config, dockerfiles }: { name: string; branches: ForgeBranch[]; config: ForgePreviewConfig | null; dockerfiles: string[] }) {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const q = useQuery({
    queryKey: fk.previews,
    queryFn: () => api<ForgePreviews>("/api/forge/previews"),
    refetchInterval: (x) => (x.state.data?.items.some((p) => p.state === "queued" || p.state === "building") ? 1500 : 20_000),
  });
  const [settings, setSettings] = useState(false);
  const [log, setLog] = useState<string | null>(null);
  const [branch, setBranch] = useState("");
  const chosen = branch || (branches.find((b) => !b.main) ?? branches[0])?.branch || "";
  const opts = { onError: sayError, onSettled: () => qc.invalidateQueries({ queryKey: fk.previews }) };
  const start = useMutation({ mutationFn: (b: string) => api<{ id: string }>(`/api/forge/projects/${name}/previews`, { body: { branch: b } }), ...opts, onSuccess: (r) => setLog(r.id) });
  const stop = useMutation({ mutationFn: (id: string) => api(`/api/forge/previews/${id}/stop`, { method: "POST" }), ...opts });
  const mine = (q.data?.items ?? []).filter((p) => p.repo === name);
  const shown = [...mine.filter((p) => p.live || p.state !== "stopped"), ...mine.filter((p) => !p.live && p.state === "stopped").slice(0, 2)];
  const logged = mine.find((p) => p.id === log);
  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="title text-base text-ivory-100">{t("forge.previewTitle")}</h3>
        {config && (
          <button className="link min-h-10" onClick={() => setSettings(true)}>
            {t("forge.previewSettings")}
          </button>
        )}
      </div>
      {!config ? (
        <>
          <p className="max-w-[48ch] text-sm leading-relaxed text-ivory-400">{t("forge.previewNone")}</p>
          <button className="pill-line mt-4" disabled={!admin.open} onClick={() => setSettings(true)}>
            {t("forge.previewSetup")}
          </button>
        </>
      ) : (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => (e.preventDefault(), chosen && start.mutate(chosen))}>
          <select className="field min-w-0 flex-1 basis-48" aria-label={t("forge.previewBranch")} value={chosen} onChange={(e) => setBranch(e.target.value)}>
            {branches.map((b) => (
              <option key={b.branch}>{b.branch}</option>
            ))}
          </select>
          <button className="pill-red h-10" disabled={!admin.open || !chosen || start.isPending}>
            {t("forge.previewStart")}
          </button>
          {config.auto && <p className="basis-full text-[13px] text-ivory-400">{t("forge.previewAutoOn")}</p>}
        </form>
      )}
      <ul className="mt-4">
        {shown.map((p) => {
          const [word, tone] = LOOK[p.state];
          const head = branches.find((b) => b.branch === p.branch);
          const busy = p.state === "queued" || p.state === "building";
          return (
            <li key={p.id} className="row py-3.5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="min-w-0 break-words font-semibold text-ivory-50">{p.branch}</span>
                <span className={`text-[13px] ${tone}`}>
                  {t(word)}
                  {busy && <span className="ml-1.5 inline-block size-1.5 animate-breathe rounded-full bg-current" aria-hidden="true" />}
                </span>
                <span className="num text-[13px] text-ivory-500">{p.commit.slice(0, 7)}</span>
                {head && head.hash !== p.commit && <span className="text-[13px] text-ember-400">{t("forge.previewLate")}</span>}
              </div>
              {p.error && <p className="mt-1 break-words text-sm text-crimson-300">{p.error}</p>}
              <p className="mt-1 text-[13px] text-ivory-400">
                {p.live
                  ? [p.live.commit !== p.commit && t("forge.previewOlder", { commit: p.live.commit.slice(0, 7) }), t("forge.previewUntil", { when: inTime(p.live.expiresAt) })].filter(Boolean).join(", ")
                  : fmtAgo(p.finishedAt ?? p.queuedAt)}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {p.live && (
                  <a className="pill-ivory" href={address(q.data!.host, p.live.port)} target="_blank" rel="noreferrer">
                    {t("forge.previewOpen")} <span className="num font-normal">:{p.live.port}</span>
                  </a>
                )}
                {!busy && config && head && (
                  <button className="pill-line" disabled={!admin.open || start.isPending} onClick={() => start.mutate(p.branch)}>
                    {t("forge.previewRebuild")}
                  </button>
                )}
                <button className="pill-ghost" onClick={() => setLog(p.id)}>
                  {t("forge.previewLog")}
                </button>
                {(p.live || busy) && (
                  <button className="pill-ghost" disabled={!admin.open || stop.isPending} onClick={() => stop.mutate(p.id)}>
                    {t("forge.previewStop")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {settings && <PreviewSettings name={name} config={config} dockerfiles={dockerfiles} onClose={() => setSettings(false)} />}
      {log && <Log id={log} busy={!logged || logged.state === "queued" || logged.state === "building"} title={`${t("forge.previewLog")}, ${logged?.branch ?? ""}`} onClose={() => setLog(null)} />}
    </div>
  );
}

/** The build's output, followed while it is being written. */
function Log({ id, busy, title, onClose }: { id: string; busy: boolean; title: string; onClose: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["forge", "log", id, busy], queryFn: () => api<{ text: string }>(`/api/forge/previews/${id}/log`), refetchInterval: busy ? 1000 : false, placeholderData: (p) => p });
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [q.data?.text]);
  return (
    <Dialog title={title} onClose={onClose} wide>
      <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-ivory-300" aria-live="off">
        {/* Colours and cursor moves written for a terminal. */}
        {q.data?.text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "") || t("forge.previewLogEmpty")}
      </pre>
      <div ref={end} />
    </Dialog>
  );
}

const toLines = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join("\n");
/** "A=1" per line; the first line that is not one is given back. */
function parseVars(text: string): { vars: Record<string, string>; bad: string | null } {
  const vars: Record<string, string> = {};
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = /^([A-Za-z_][A-Za-z0-9_]{0,63})=(.*)$/.exec(line);
    if (!m) return { vars, bad: line };
    vars[m[1]!] = m[2]!;
  }
  return { vars, bad: null };
}

function PreviewSettings({ name, config, dockerfiles, onClose }: { name: string; config: ForgePreviewConfig | null; dockerfiles: string[]; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const [c, setC] = useState(config ?? { dockerfile: dockerfiles[0] ?? "Dockerfile", context: ".", port: 8080, memory: 512, buildArgs: {}, env: {}, auto: false });
  const [args, setArgs] = useState(toLines(c.buildArgs));
  const [env, setEnv] = useState(toLines(c.env));
  const bad = parseVars(args).bad ?? parseVars(env).bad;
  const save = useMutation({
    mutationFn: (next: ForgePreviewConfig | null) => api(`/api/forge/projects/${name}/preview`, { method: "PUT", body: { config: next } }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: fk.project(name) }), onClose()),
    onError: sayError,
  });
  return (
    <Dialog
      title={t("forge.previewSetup")}
      onClose={onClose}
      footer={
        <>
          {config && (
            <button className="pill-ghost mr-auto" disabled={!admin.open || save.isPending} onClick={() => save.mutate(null)}>
              {t("forge.previewRemove")}
            </button>
          )}
          <button form="forge-preview" className="pill-red" disabled={!admin.open || Boolean(bad) || save.isPending}>
            {t("common.save")}
          </button>
        </>
      }
    >
      <form id="forge-preview" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate({ ...c, buildArgs: parseVars(args).vars, env: parseVars(env).vars }))}>
        <Field label={t("forge.previewDockerfile")}>
          <input className="field" list="forge-dockerfiles" required value={c.dockerfile} onChange={(e) => setC({ ...c, dockerfile: e.target.value })} />
        </Field>
        <datalist id="forge-dockerfiles">
          {dockerfiles.map((d) => (
            <option key={d} value={d} />
          ))}
        </datalist>
        <Field label={t("forge.previewContext")}>
          <input className="field" required value={c.context} onChange={(e) => setC({ ...c, context: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("forge.previewPort")}>
            <input className="field num" type="number" min={1} max={65535} required value={c.port || ""} onChange={(e) => setC({ ...c, port: Number(e.target.value) })} />
          </Field>
          <Field label={t("forge.previewMemory")}>
            <input className="field num" type="number" min={64} max={4096} required value={c.memory || ""} onChange={(e) => setC({ ...c, memory: Number(e.target.value) })} />
          </Field>
        </div>
        {(
          [
            ["forge.previewArgs", args, setArgs],
            ["forge.previewEnv", env, setEnv],
          ] as const
        ).map(([label, value, set]) => (
          <Field key={label} label={t(label)}>
            <textarea className="field h-auto min-h-20 resize-y py-2.5 font-mono text-[13px]" spellCheck={false} value={value} placeholder="NODE_ENV=production" onChange={(e) => set(e.target.value)} />
          </Field>
        ))}
        <p className={`text-[13px] ${bad ? "text-crimson-300" : "text-ivory-400"}`} role={bad ? "alert" : undefined}>
          {bad ? t("forge.previewVarsBad", { line: bad }) : t("forge.previewVarsHint")}
        </p>
        <SwitchRow label={t("forge.previewAuto")} hint={t("forge.previewAutoHint")} checked={c.auto} onChange={(auto) => setC({ ...c, auto })} />
        <p className="text-[13px] leading-relaxed text-ivory-400">{t("forge.previewLimits")}</p>
      </form>
    </Dialog>
  );
}

function Workspace({ name }: { name: string }) {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const q = useQuery({
    queryKey: fk.workspace(name),
    queryFn: () => api<ForgeWorkspace>(`/api/forge/projects/${name}/workspace`),
    enabled: admin.open,
    gcTime: 0,
    refetchInterval: (x) => (x.state.data?.state === "starting" ? 1500 : 30_000),
  });
  const act = useMutation({
    mutationFn: (method: "POST" | "DELETE") => api(`/api/forge/projects/${name}/workspace`, { method }),
    onError: sayError,
    onSettled: () => qc.invalidateQueries({ queryKey: fk.workspace(name) }),
  });
  const w = admin.open ? q.data : undefined;
  return (
    <div className="min-w-0">
      <h3 className="title mb-3 text-base text-ivory-100">{t("forge.workspace")}</h3>
      <p className="max-w-[44ch] text-sm leading-relaxed text-ivory-400">{t("forge.workspaceLead")}</p>
      {w?.state === "running" && w.port ? (
        <div className="mt-4 space-y-3">
          <div className="panel-quiet flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-ivory-400">{t("forge.workspacePassword")}</p>
              <p className="select-all break-all font-mono text-sm text-ivory-50">{w.password}</p>
            </div>
            <button className="pill-line" onClick={() => void copyText(w.password ?? "", t("forge.copied"))}>
              {t("forge.copy")}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <a className="pill-ivory" href={address(w.host, w.port)} target="_blank" rel="noreferrer">
              {t("forge.workspaceGo")} <span className="num font-normal">:{w.port}</span>
            </a>
            <button className="pill-ghost" disabled={act.isPending} onClick={() => act.mutate("DELETE")}>
              {t("forge.workspaceStop")}
            </button>
            {w.expiresAt && <span className="text-[13px] text-ivory-400">{t("forge.previewUntil", { when: inTime(w.expiresAt) })}</span>}
          </div>
        </div>
      ) : (
        <>
          {w?.error && <p className="mt-3 break-words text-sm text-crimson-300">{w.error}</p>}
          <button className="pill-line mt-4" disabled={!admin.open || act.isPending || w?.state === "starting"} onClick={() => act.mutate("POST")}>
            {t("forge.workspaceOpen")}
          </button>
          {(w?.state === "starting" || act.isPending) && (
            <p className="mt-3 text-[13px] text-ivory-400" role="status">
              {t("forge.workspaceStarting")}
            </p>
          )}
        </>
      )}
    </div>
  );
}

import type { ForgeBranch, ForgePreview, ForgePreviewConfig, ForgePreviews } from "@nocturne/shared";
import { rtf } from "../../lib/intl";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { Logo } from "../Logo";
import { api } from "../../lib/api";
import { fmtAgo, relativeDays } from "../../lib/date";
import { toast, type MenuEntry } from "../../lib/menu";
import { MenuButton } from "../ContextMenu";
import { AdminBar, bytes, useAdmin } from "../server/admin";
import { Dialog, Empty, Field, Skeleton, SwitchRow } from "../ui";
import { fk, LogDialog, PhoneDialog, useForge } from "./common";

/** Branches built and put online: on a project's page, and all of them together. */

export const address = (host: string | null, port: number) => `http://${host ?? location.hostname}:${port}`;
/** "dans 47 h", "demain". */
export const inTime = (iso: string) => {
  const h = (Date.parse(iso) - Date.now()) / 3_600_000;
  if (h > 24) return relativeDays(Math.round(h / 24));
  return rtf(document.documentElement.lang || "fr", { numeric: "always" }).format(h >= 1 ? Math.round(h) : Math.max(1, Math.round(h * 60)), h >= 1 ? "hour" : "minute");
};

const LOOK: Record<ForgePreview["state"], [MessageKey, string]> = {
  queued: ["forge.previewQueued", "text-ivory-400"],
  building: ["forge.previewBuilding", "text-ember-400"],
  running: ["forge.previewRunning", "text-sage-400"],
  failed: ["forge.previewFailed", "text-crimson-400"],
  stopped: ["forge.previewStopped", "text-ivory-500"],
};
export const usePreviews = () =>
  useQuery({
    queryKey: fk.previews,
    queryFn: () => api<ForgePreviews>("/api/forge/previews"),
    refetchInterval: (x) => (x.state.data?.items.some((p) => p.state === "queued" || p.state === "building") ? 1500 : 20_000),
  });
const isBusy = (p?: ForgePreview) => !p || p.state === "queued" || p.state === "building";
const EXTEND = [24, 72, 168, 336];

/** Its page in small. The server takes a moment to draw it; nothing is shown when it cannot. */
function Shot({ url, src, name }: { url: string; src: string; name: string }) {
  const [state, setState] = useState<"wait" | "ok" | "none">("wait");
  if (state === "none") return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden="true" className="hatch relative mt-1 block aspect-[8/5] w-24 shrink-0 overflow-hidden rounded-[4px] text-ink-700 sm:w-36">
      <img src={src} alt={name} loading="lazy" className={`size-full object-cover object-top transition-opacity duration-300 motion-reduce:transition-none ${state === "ok" ? "" : "opacity-0"}`} onLoad={() => setState("ok")} onError={() => setState("none")} />
    </a>
  );
}

/** One preview: its state, what its page answers, how long it stays, and what can be done. */
function PreviewRow({ p, host, head, canBuild, named, onRoot }: { p: ForgePreview; host: string | null; head?: ForgeBranch; canBuild: boolean; named?: string; onRoot?: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const [show, setShow] = useState<"log" | "output" | "phone" | null>(null);
  const start = useForge(() => api(`/api/forge/projects/${p.repo}/previews`, { body: { branch: p.branch } }));
  const stop = useForge(() => api(`/api/forge/previews/${p.id}/stop`, { method: "POST" }));
  const extend = useForge((hours: number) => api<{ expiresAt: string }>(`/api/forge/previews/${p.id}/extend`, { body: { hours } }), (r) => toast(t("forge.extended", { when: inTime(r.expiresAt) })));
  const [word, tone] = LOOK[p.state];
  const busy = isBusy(p);
  const live = p.live;
  const url = live && address(host, live.port);
  const facts = live
    ? [
        live.commit !== p.commit && t("forge.previewOlder", { commit: live.commit.slice(0, 7) }),
        t("forge.previewSince", { ago: fmtAgo(live.startedAt) }),
        t("forge.previewUntil", { when: inTime(live.expiresAt) }),
        live.size ? bytes(live.size) : null,
      ].filter(Boolean)
    : [fmtAgo(p.finishedAt ?? p.queuedAt)];
  const silent = live && live.status === 0;
  const odd = live && (live.status ?? 0) >= 500;
  const menu = (): MenuEntry[] => [
    { label: t("forge.previewLog"), icon: "note", disabled: !admin.open, run: () => setShow("log") },
    live && { label: t("forge.previewOutput"), icon: "terminal", disabled: !admin.open, run: () => setShow("output") },
    live && { label: t("forge.phone"), icon: "external", run: () => setShow("phone") },
    live && { label: t("forge.extend"), disabled: !admin.open, children: EXTEND.map((h) => ({ label: t(`forge.extend.${h}` as MessageKey), run: () => extend.mutate(h) })) },
    (live || busy) && "sep",
    (live || busy) && { label: t("forge.previewStop"), icon: "stop", danger: true, disabled: !admin.open, run: () => stop.mutate() },
  ];
  return (
    <li className="smith-line arrive py-4 pl-5 pr-4">
      <div className="flex items-start gap-3">
        {url && live.status != null && !silent && <Shot url={url} src={`/api/forge/previews/${p.id}/shot?at=${encodeURIComponent(live.startedAt)}`} name={p.branch} />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {named && (
              <Link href={`/projects/${p.repo}?t=workshop`} className="title inline-flex items-center gap-2 text-ivory-50 hover:text-white">
                <Logo kind="project" name={p.repo} size={24} />
                {named}
              </Link>
            )}
            <span className={`min-w-0 break-words ${named ? "text-ivory-200" : "font-semibold text-ivory-50"}`}>{p.branch}</span>
            <span className={`text-[13px] ${tone}`}>
              {t(word)}
              {busy && <span className="ml-1.5 inline-block size-1.5 animate-breathe rounded-full bg-current" aria-hidden="true" />}
            </span>
            <span className="num text-[13px] text-ivory-500">{p.commit.slice(0, 7)}</span>
            {head && head.hash !== p.commit && <span className="text-[13px] text-ember-400">{t("forge.previewLate")}</span>}
          </div>
          <p className="mt-1 text-[13px] text-ivory-400">{facts.join(", ")}</p>
          {live && live.status != null && (
            <p className={`mt-1 text-[13px] ${silent || odd ? "text-ember-400" : "text-ivory-500"}`}>
              {silent ? t("forge.previewSilent") : t("forge.previewAnswers", { status: live.status, ms: live.ms ?? 0 })}
            </p>
          )}
          {p.error && <p className="mt-1.5 break-words text-sm text-crimson-300">{p.error}</p>}
          {p.hint && <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-ivory-300">{t(`forge.hint.${p.hint}`)}</p>}
        </div>
        <MenuButton build={menu} label={t("forge.previewMenu", { name: p.branch })} />
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {url && (
          <a className="pill-ivory" href={url} target="_blank" rel="noreferrer">
            {t("forge.previewOpen")} <span className="num font-normal">:{live.port}</span>
          </a>
        )}
        {p.hint === "root" && p.state === "failed" && onRoot && (
          <button className="pill-red" disabled={!admin.open} onClick={onRoot}>
            {t("forge.hint.rootDo")}
          </button>
        )}
        {!busy && canBuild && (
          <button className="pill-line" disabled={!admin.open || start.isPending} onClick={() => start.mutate()}>
            {t("forge.previewRebuild")}
          </button>
        )}
        {(busy || p.state === "failed") && (
          <button className="pill-ghost" disabled={!admin.open} onClick={() => setShow("log")}>
            {t("forge.previewLog")}
          </button>
        )}
      </div>
      {show === "log" && <LogDialog url={`/api/forge/previews/${p.id}/log`} busy={busy} title={`${t("forge.previewLog")}, ${p.branch}`} onClose={() => setShow(null)} />}
      {show === "output" && <LogDialog url={`/api/forge/previews/${p.id}/output`} busy title={`${t("forge.previewOutput")}, ${p.branch}`} onClose={() => setShow(null)} />}
      {show === "phone" && url && <PhoneDialog url={url} onClose={() => setShow(null)} />}
    </li>
  );
}

/** The previews of one project. */
export function Previews({ name, branches, config, dockerfiles }: { name: string; branches: ForgeBranch[]; config: ForgePreviewConfig | null; dockerfiles: string[] }) {
  const t = useT();
  const admin = useAdmin();
  const q = usePreviews();
  const [settings, setSettings] = useState(false);
  const [log, setLog] = useState<string | null>(null);
  const [branch, setBranch] = useState("");
  const chosen = branch || (branches.find((b) => !b.main) ?? branches[0])?.branch || "";
  const start = useForge((b: string) => api<{ id: string }>(`/api/forge/projects/${name}/previews`, { body: { branch: b } }), (r) => setLog(r.id));
  const asRoot = useForge(async (b: string) => {
    await api(`/api/forge/projects/${name}/preview`, { method: "PUT", body: { config: { ...config!, root: true } } });
    return api(`/api/forge/projects/${name}/previews`, { body: { branch: b } });
  });
  const mine = (q.data?.items ?? []).filter((p) => p.repo === name);
  const shown = [...mine.filter((p) => p.live), ...mine.filter((p) => !p.live && p.state !== "stopped"), ...mine.filter((p) => !p.live && p.state === "stopped").slice(0, 2)];
  const logged = mine.find((p) => p.id === log);
  return (
    <section aria-labelledby="forge-previews" className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="forge-previews" className="title text-[19px] text-ivory-50">
          {t("forge.previewTitle")}
        </h2>
        {config && (
          <button className="link min-h-10" disabled={!admin.open || config.locked} onClick={() => setSettings(true)}>
            {t("forge.previewSettings")}
          </button>
        )}
      </div>
      {!config ? (
        <>
          <p className="max-w-[48ch] text-sm leading-relaxed text-ivory-400">{t(dockerfiles.length ? "forge.previewNone" : "forge.previewNoDockerfile")}</p>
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
          {config.auto && <p className="w-full text-[13px] text-ivory-400">{config.pattern ? t("forge.previewAutoFor", { pattern: config.pattern }) : t("forge.previewAutoOn")}</p>}
        </form>
      )}
      <ul className="mt-4">
        {shown.map((p) => {
          const head = branches.find((b) => b.branch === p.branch);
          return <PreviewRow key={p.id} p={p} host={q.data!.host} head={head} canBuild={Boolean(config && head)} onRoot={config && !config.locked && head ? () => asRoot.mutate(p.branch) : undefined} />;
        })}
      </ul>
      {settings && <PreviewSettings name={name} config={config} dockerfiles={dockerfiles} onClose={() => setSettings(false)} />}
      {log && <LogDialog url={`/api/forge/previews/${log}/log`} busy={isBusy(logged)} title={`${t("forge.previewLog")}, ${logged?.branch ?? ""}`} onClose={() => setLog(null)} />}
    </section>
  );
}

/** Everything online or recently built, over all the projects. */
export function AllPreviews({ titles }: { titles: Map<string, string> }) {
  const t = useT();
  const admin = useAdmin();
  const q = usePreviews();
  const clean = useForge(() => api<{ forgotten: number }>("/api/forge/previews/clean", { method: "POST" }), (r) => toast(t("forge.cleaned", { n: r.forgotten })));
  if (!q.data) return <Skeleton className="h-60" />;
  const items = q.data.items;
  const now = items.filter((p) => p.live || isBusy(p));
  const old = items.filter((p) => !now.includes(p));
  const list = (l: ForgePreview[]) => (
    <ul className="space-y-2">
      {l.map((p) => (
        <PreviewRow key={p.id} p={p} host={q.data!.host} canBuild={titles.has(p.repo)} named={titles.get(p.repo) ?? p.repo} />
      ))}
    </ul>
  );
  return (
    <>
      <AdminBar />
      <p className="mb-2 text-sm text-ivory-400">{t("forge.previewRoom", { n: items.filter((p) => p.live).length, max: q.data.max })}</p>
      {!items.length && <Empty title={t("forge.previewsNone")}>{t("forge.previewsNoneLead")}</Empty>}
      {list(now)}
      {old.length > 0 && (
        <section className="mt-12" aria-labelledby="forge-old">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-3">
            <h2 id="forge-old" className="title text-[19px] text-ivory-50">
              {t("forge.previewsOld")}
            </h2>
            <button className="pill-line" disabled={!admin.open || clean.isPending} onClick={() => clean.mutate()}>
              {t("forge.clean.do")}
            </button>
          </div>
          <p className="mb-2 max-w-[60ch] text-sm text-ivory-400">{t("forge.clean.lead")}</p>
          {list(old)}
        </section>
      )}
    </>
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
  const admin = useAdmin();
  const [c, setC] = useState<ForgePreviewConfig>(config ?? { dockerfile: dockerfiles[0] ?? "Dockerfile", context: ".", port: 8080, memory: 512, buildArgs: {}, env: {}, auto: false });
  const [args, setArgs] = useState(toLines(c.buildArgs));
  const [env, setEnv] = useState(toLines(c.env));
  const bad = parseVars(args).bad ?? parseVars(env).bad;
  const save = useForge((next: ForgePreviewConfig | null) => api(`/api/forge/projects/${name}/preview`, { method: "PUT", body: { config: next } }), onClose);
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
        <div>
          <SwitchRow label={t("forge.previewAuto")} hint={t("forge.previewAutoHint")} checked={c.auto} onChange={(auto) => setC({ ...c, auto })} />
          {c.auto && (
            <div className="pb-4 pt-1">
              <Field label={t("forge.previewPattern")}>
                <input className="field font-mono text-[13px]" value={c.pattern ?? ""} maxLength={300} pattern="[\w.\/*!, \-]*" placeholder="feat/*, !feat/essai-*" onChange={(e) => setC({ ...c, pattern: e.target.value })} />
              </Field>
              <p className="mt-2 text-[13px] leading-relaxed text-ivory-400">{t("forge.previewPatternHint")}</p>
            </div>
          )}
          <SwitchRow label={t("forge.previewNotify")} hint={t("forge.previewNotifyHint")} checked={Boolean(c.notify)} onChange={(notify) => setC({ ...c, notify })} />
          <SwitchRow label={t("forge.previewRoot")} hint={t("forge.previewRootHint")} checked={Boolean(c.root)} onChange={(root) => setC({ ...c, root })} />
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
        <p className="text-[13px] leading-relaxed text-ivory-400">{t("forge.previewLimits")}</p>
      </form>
    </Dialog>
  );
}

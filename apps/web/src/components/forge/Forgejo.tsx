import type { ForgejoRepo, ForgejoStatus, ForgeProject, ForgeProjectDetail } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { toast, type MenuEntry } from "../../lib/menu";
import { MenuButton } from "../ContextMenu";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { AdminBar, bytes, useAdmin } from "../server/admin";
import { Confirm } from "../server/kit";
import { Dialog, Empty, Field, SectionTitle, Skeleton, SwitchRow } from "../ui";
import { fk, useForge } from "./common";
import { Tree } from "./tree/Tree";

/** The Git server of the house: its repositories, and sending projects to it. */

const useStatus = () => useQuery({ queryKey: fk.forgejo, queryFn: () => api<ForgejoStatus>("/api/forge/forgejo") });
const useRepos = (on: boolean) => useQuery({ queryKey: fk.forgejoRepos, queryFn: () => api<ForgejoRepo[]>("/api/forge/forgejo/repos"), enabled: on, retry: false, staleTime: 30_000 });
const usePush = () => {
  const t = useT();
  return useForge((b: { project: string; slug: string }) => api("/api/forge/forgejo/push", { body: b }), () => toast(t("forge.fj.pushed")));
};

export function ForgejoPanel({ projects }: { projects: ForgeProject[] }) {
  const t = useT();
  const admin = useAdmin();
  const s = useStatus();
  const repos = useRepos(Boolean(s.data?.token));
  const [open, setOpen] = useState<"connect" | "publish" | "mirror" | "forget" | null>(null);
  const push = usePush();
  const sync = useForge((slug: string) => api("/api/forge/forgejo/sync", { body: { slug } }), () => toast(t("forge.fj.syncing")));
  const [, go] = useLocation();
  const shown = new URLSearchParams(useSearch()).get("repo");
  const forget = useForge(() => api("/api/forge/forgejo", { method: "DELETE" }));
  if (!s.data) return <Skeleton className="h-60" />;
  if (!s.data.token)
    return (
      <>
        <AdminBar />
        <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <h2 className="title text-[19px] text-ivory-50">{t("forge.fj.connect")}</h2>
            <p className="mb-6 mt-2 max-w-[52ch] text-[15px] leading-relaxed text-ivory-300">{t("forge.fj.lead")}</p>
            <Connect status={s.data} />
          </div>
          <HowTo />
        </div>
      </>
    );
  if (shown) {
    const page = `${s.data.url}/${shown}`;
    return (
      <>
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <Link href="/projects?t=forgejo" className="pill-ghost size-10 px-0" aria-label={t("git.all")}>
            <Icon name="back" className="size-[18px]" />
          </Link>
          <h2 className="title flex min-w-0 flex-1 items-center gap-3 break-words text-2xl text-ivory-50">
            <Logo kind="project" name={shown} size={32} pick />
            {shown.split("/")[1]}
          </h2>
          <a href={page} target="_blank" rel="noreferrer" className="link inline-flex min-h-10 items-center text-sm">
            {t("forge.fj.openThere")}
          </a>
        </div>
        <Tree key={shown} source={{ kind: "forgejo", name: shown, web: (h) => `${page}/commit/${h}` }} />
      </>
    );
  }
  const titles = new Map(projects.map((p) => [p.name, p.title]));
  const menu = (r: ForgejoRepo): MenuEntry[] => [
    !r.empty && { label: t("tree.commits"), icon: "branch", run: () => go(r.local ? `/git?repo=${encodeURIComponent(r.local)}` : `/projects?t=forgejo&repo=${encodeURIComponent(r.slug)}`) },
    r.local && { label: t("forge.fj.push"), disabled: !admin.open, run: () => push.mutate({ project: r.local!, slug: r.slug }) },
    r.mirror && { label: t("forge.fj.sync"), icon: "refresh", disabled: !admin.open, run: () => sync.mutate(r.slug) },
    { label: t("forge.fj.openThere"), icon: "external", run: () => window.open(r.url, "_blank", "noopener") },
  ];
  return (
    <>
      <AdminBar />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 basis-60 text-sm text-ivory-400 max-sm:order-1">
          {t("forge.fj.as", { login: s.data.login ?? "" })}{" "}
          <a className="link break-all" href={s.data.url!} target="_blank" rel="noreferrer">
            {s.data.url}
          </a>
        </p>
        <button className="pill-red max-sm:order-3" disabled={!admin.open} onClick={() => setOpen("publish")}>
          {t("forge.fj.publish")}
        </button>
        <button className="pill-line max-sm:order-3" disabled={!admin.open} onClick={() => setOpen("mirror")}>
          {t("forge.fj.mirror")}
        </button>
        <MenuButton
          className="max-sm:order-2"
          label={t("forge.fj.connection")}
          build={() => [
            { label: t("forge.fj.change"), icon: "settings", disabled: !admin.open, run: () => setOpen("connect") },
            "sep",
            { label: t("forge.fj.forget"), icon: "trash", danger: true, disabled: !admin.open, run: () => setOpen("forget") },
          ]}
        />
      </div>
      {repos.isError ? (
        <div role="alert" className="panel px-4 py-3 text-sm text-crimson-300">
          {(repos.error as Error).message}
        </div>
      ) : !repos.data ? (
        <Skeleton className="h-40" />
      ) : !repos.data.length ? (
        <Empty title={t("forge.fj.none")}>{t("forge.fj.noneLead")}</Empty>
      ) : (
        <ul className="space-y-2">
          {repos.data.map((r) => (
            <li key={r.slug} className="smith-line arrive flex items-start gap-3 py-3 pl-5 pr-3">
              <Logo kind="project" name={r.local ?? r.slug} size={32} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <a className="title break-words text-[17px] text-ivory-50 hover:text-white" href={r.url} target="_blank" rel="noreferrer">
                    {r.name}
                  </a>
                  <span className="text-[13px] text-ivory-500">{[t(r.private ? "forge.fj.private" : "forge.fj.public"), r.empty ? t("forge.fj.empty") : bytes(r.size), fmtAgo(r.updatedAt)].join(", ")}</span>
                </p>
                {r.description && <p className="mt-0.5 break-words text-sm text-ivory-300">{r.description}</p>}
                {r.mirror && <p className="mt-0.5 text-[13px] [overflow-wrap:anywhere] text-ivory-400">{r.mirroredAt ? t("forge.fj.mirrorOf", { url: r.mirrorOf ?? "?", ago: fmtAgo(r.mirroredAt) }) : t("forge.fj.mirrorNew", { url: r.mirrorOf ?? "?" })}</p>}
                {r.local && (
                  <p className="mt-0.5 text-[13px] text-ivory-400">
                    {t("forge.fj.local")}{" "}
                    <Link className="link" href={`/projects/${r.local}`}>
                      {titles.get(r.local) ?? r.local}
                    </Link>
                  </p>
                )}
              </div>
              <MenuButton label={t("forge.taskMenu", { name: r.name })} build={() => menu(r)} />
            </li>
          ))}
        </ul>
      )}
      {open === "publish" && <Publish projects={projects.filter((p) => p.repo?.last && !repos.data?.some((r) => r.local === p.name))} onClose={() => setOpen(null)} />}
      {open === "mirror" && <Mirror projects={projects} onClose={() => setOpen(null)} />}
      {open === "connect" && (
        <Dialog title={t("forge.fj.change")} onClose={() => setOpen(null)}>
          <Connect status={s.data} onDone={() => setOpen(null)} />
          <div className="mt-8">
            <HowTo />
          </div>
        </Dialog>
      )}
      {open === "forget" && (
        <Confirm title={t("forge.fj.forget")} action={t("forge.fj.forget")} onYes={() => forget.mutate()} onClose={() => setOpen(null)}>
          <p>{t("forge.fj.forgetLead")}</p>
        </Confirm>
      )}
    </>
  );
}

function Connect({ status, onDone }: { status: ForgejoStatus; onDone?: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const [url, setUrl] = useState(status.url ?? `http://${location.hostname}:4400`);
  const [token, setToken] = useState("");
  const save = useForge(() => api<ForgejoStatus>("/api/forge/forgejo", { method: "PUT", body: { url, ...(token.trim() ? { token: token.trim() } : {}) } }), (r) => (toast(t("forge.fj.connected", { login: r.login ?? "" })), onDone?.()));
  return (
    <form className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
      <Field label={t("forge.linkUrl")}>
        <input className="field" type="url" required value={url} pattern="https?://.+" onChange={(e) => setUrl(e.target.value)} />
      </Field>
      <Field label={t("forge.fj.token")} hint={status.token ? t("forge.fj.tokenKept") : undefined}>
        <input className="field font-mono" type="password" autoComplete="off" required={!status.token} value={token} onChange={(e) => setToken(e.target.value)} />
      </Field>
      <p className="text-[13px] leading-relaxed text-ivory-400">{t("forge.fj.secret")}</p>
      <button className="pill-red" disabled={!admin.open || save.isPending}>
        {t(save.isPending ? "forge.fj.trying" : "forge.fj.try")}
      </button>
    </form>
  );
}
function HowTo() {
  const t = useT();
  return (
    <section className="panel-quiet self-start p-5">
      <h3 className="title text-base text-ivory-100">{t("forge.fj.how")}</h3>
      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ivory-300 marker:text-ivory-500">
        {([1, 2, 3, 4] as const).map((n) => (
          <li key={n}>{t(`forge.fj.how.${n}`)}</li>
        ))}
      </ol>
    </section>
  );
}

function Publish({ projects, first, onClose }: { projects: ForgeProject[]; first?: ForgeProject; onClose: () => void }) {
  const t = useT();
  const start = first ?? projects[0];
  const [project, setProject] = useState(start?.name ?? "");
  const [name, setName] = useState(start?.name ?? "");
  const [hidden, setHidden] = useState(true);
  const save = useForge(
    () => api("/api/forge/forgejo/publish", { body: { project, name, private: hidden, description: projects.find((p) => p.name === project)?.goal.slice(0, 300) ?? "" } }),
    () => (toast(t("forge.fj.published", { name })), onClose()),
  );
  return (
    <Dialog
      title={t("forge.fj.publish")}
      onClose={onClose}
      footer={
        <button form="fj-publish" className="pill-red" disabled={!project || save.isPending}>
          {t(save.isPending ? "forge.fj.sending" : "forge.fj.publishDo")}
        </button>
      }
    >
      <form id="fj-publish" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        {!projects.length ? (
          <p className="text-sm text-ivory-400">{t("forge.fj.allThere")}</p>
        ) : (
          <>
            {!first && (
              <Field label={t("forge.fj.project")}>
                <select className="field" value={project} onChange={(e) => (setProject(e.target.value), setName(e.target.value))}>
                  {projects.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={t("forge.fj.name")}>
              <input className="field" required pattern="[\w.\-]{1,100}" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <SwitchRow label={t("forge.fj.keepPrivate")} checked={hidden} onChange={setHidden} />
            <p className="text-[13px] leading-relaxed text-ivory-400">{t("forge.fj.publishLead")}</p>
          </>
        )}
      </form>
    </Dialog>
  );
}

function Mirror({ projects, onClose }: { projects: ForgeProject[]; onClose: () => void }) {
  const t = useT();
  const [slug, setSlug] = useState("");
  const [hidden, setHidden] = useState(true);
  const clean = slug
    .trim()
    .replace(/^https?:\/\/github\.com\//, "")
    .replace(/(\.git)?\/?$/, "");
  const ok = /^[\w.-]+\/[\w.-]+$/.test(clean);
  const save = useForge(() => api("/api/forge/forgejo/mirror", { body: { github: clean, private: hidden } }), () => (toast(t("forge.fj.mirrored", { name: clean })), onClose()));
  return (
    <Dialog
      title={t("forge.fj.mirror")}
      onClose={onClose}
      footer={
        <button form="fj-mirror" className="pill-red" disabled={!ok || save.isPending}>
          {t(save.isPending ? "forge.fj.copying" : "forge.fj.mirrorDo")}
        </button>
      }
    >
      <form id="fj-mirror" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        <Field label={t("forge.fj.github")}>
          <input className="field" autoFocus list="fj-slugs" placeholder="owner/repo" value={slug} onChange={(e) => setSlug(e.target.value)} />
        </Field>
        <datalist id="fj-slugs">{projects.flatMap((p) => (p.repo?.slug ? [<option key={p.name} value={p.repo.slug} />] : []))}</datalist>
        <SwitchRow label={t("forge.fj.keepPrivate")} checked={hidden} onChange={setHidden} />
        <p className="text-[13px] leading-relaxed text-ivory-400">{t("forge.fj.mirrorLead")}</p>
      </form>
    </Dialog>
  );
}

/** On a project's page: there already, or one click away. */
export function OnForgejo({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const admin = useAdmin();
  const s = useStatus();
  const repos = useRepos(Boolean(s.data?.token));
  const [publishing, setPublishing] = useState(false);
  const push = usePush();
  const mine = repos.data?.find((r) => r.local === d.project.name);
  if (!s.data) return null;
  return (
    <section aria-labelledby="forge-fj">
      <SectionTitle
        action={
          <Link className="link" href="/projects?t=forgejo">
            {t("common.seeAll")}
          </Link>
        }
      >
        <span id="forge-fj">{t("forge.fj.on")}</span>
      </SectionTitle>
      {!s.data.token ? (
        <p className="max-w-[48ch] text-sm leading-relaxed text-ivory-400">{t("forge.fj.off")}</p>
      ) : repos.isError ? (
        <p className="text-sm text-crimson-300">{(repos.error as Error).message}</p>
      ) : !repos.data ? (
        <Skeleton className="h-12" />
      ) : (
        <>
          <p className="max-w-[48ch] text-sm text-ivory-400">
            {mine ? (
              <a className="inline-flex items-center gap-1.5 text-[15px] text-ivory-100 hover:text-white" href={mine.url} target="_blank" rel="noreferrer">
                {mine.slug} <Icon name="external" className="size-3.5" />
              </a>
            ) : (
              t("forge.fj.notThere")
            )}
          </p>
          {!admin.open && <p className="mt-2 text-[13px] text-ivory-500">{t("forge.needAdmin")}</p>}
          <button
            className="pill-line mt-3"
            disabled={!admin.open || push.isPending || !d.project.repo?.last}
            onClick={() => (mine ? push.mutate({ project: d.project.name, slug: mine.slug }) : setPublishing(true))}
          >
            {t(push.isPending ? "forge.fj.sending" : mine ? "forge.fj.push" : "forge.fj.publish")}
          </button>
        </>
      )}
      {publishing && <Publish projects={[d.project]} first={d.project} onClose={() => setPublishing(false)} />}
    </section>
  );
}

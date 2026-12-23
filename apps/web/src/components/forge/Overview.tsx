import type { FocusSession, ForgeCi, ForgeHealth, ForgeProjectDetail } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { fmtAgo } from "../../lib/date";
import { toast } from "../../lib/menu";
import { qk, useActiveFocus } from "../../lib/queries";
import { Icon } from "../Icon";
import { SectionTitle, Segmented, Stat } from "../ui";
import { Due, Tick, useMoveTask } from "./Board";
import { ciTone, fk, sayError, spent, useForge } from "./common";
import { hubLink } from "./github/shared";
import { address, usePreviews } from "./Previews";
import { Where } from "./Where";
import { useOpenWorkspace } from "./Workspace";

/** The first page of a project: pick up the work, what needs a look, what comes next, how it went. */
export function Overview({ detail: d, ci, onTab }: { detail: ForgeProjectDetail; ci?: ForgeCi | null; onTab: (t: "tasks" | "repo" | "workshop" | "notes") => void }) {
  return (
    <>
      {d.project.repo && <Resume detail={d} onTab={onTab} />}
      <div className="grid gap-x-14 gap-y-14 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <div className="min-w-0 max-lg:order-2">
          <Where detail={d} />
        </div>
        <div className="min-w-0 space-y-12 max-lg:order-1">
          <Next detail={d} onAll={() => onTab("tasks")} />
          {d.agent && <Health detail={d} ci={ci} onTab={onTab} />}
          <Time detail={d} />
        </div>
      </div>
    </>
  );
}

/* ── Where the work stopped, and every way back in ── */

function Resume({ detail: d, onTab }: { detail: ForgeProjectDetail; onTab: (t: "workshop") => void }) {
  const t = useT();
  const p = d.project;
  const r = p.repo!;
  const [, go] = useLocation();
  // Of the branch in progress: another one may have moved since.
  const last = d.branches.find((b) => b.branch === r.branch) ?? r.last;
  const { admin, w, open, waiting } = useOpenWorkspace(p.name);
  const previews = usePreviews();
  const online = previews.data?.items.find((x) => x.repo === p.name && x.live && (x.branch === r.branch || !previews.data!.items.some((y) => y.repo === p.name && y.live && y.branch === r.branch)));
  const doing = d.tasks.filter((x) => x.state === "doing").slice(0, 3);
  const recent = d.insight?.recent.slice(0, 5) ?? [];
  const working = recent.some((f) => !f.committed);
  return (
    <section aria-labelledby="forge-resume" className="panel mb-14 p-5 sm:p-7">
      <div className="grid gap-x-12 gap-y-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <h2 id="forge-resume" className="title text-[19px] text-ivory-50">
            {t("forge.resume")}
          </h2>
          <p className="mt-3 flex min-w-0 items-center gap-2 text-ivory-100">
            <Icon name="branch" className="size-4 shrink-0 text-ivory-500" />
            <span className="min-w-0 break-words font-semibold">{r.branch ?? t("forge.detached")}</span>
          </p>
          {last && (
            <p className="mt-1.5 text-[15px] leading-relaxed text-ivory-300">
              {last.subject} <span className="text-[13px] text-ivory-500">{fmtAgo(last.date)}</span>
            </p>
          )}
          {doing.length > 0 && (
            <ul className="mt-4 space-y-1.5 text-[15px] text-ivory-100">
              {doing.map((x) => (
                <li key={x.id} className="flex items-baseline gap-2.5">
                  <span className="h-3 w-1 shrink-0 translate-y-0.5 rounded-[1px] bg-crimson-500" aria-hidden="true" />
                  <span className="min-w-0 break-words">{x.title}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-6 flex flex-wrap gap-1.5">
            <button className="pill-red" disabled={waiting} onClick={() => (admin.open ? void open(w?.dir) : (toast(t("forge.resumeAdmin"), { tone: "info" }), onTab("workshop")))}>
              {t(waiting ? "forge.workspaceWait" : "forge.workspaceOpen")}
            </button>
            {online?.live && (
              <a className="pill-ivory" href={address(previews.data!.host, online.live.port)} target="_blank" rel="noreferrer">
                {t("forge.seePreview")}
              </a>
            )}
            <button className="pill-line" onClick={() => go(`/git?repo=${p.name}`)}>
              {t("forge.openGit")}
            </button>
            <button className="pill-line" onClick={() => go(`/code?repo=${p.name}`)}>
              {t("forge.openFiles")}
            </button>
            {r.slug && (
              <button className="pill-line" onClick={() => go(hubLink(r.slug!))}>
                GitHub
              </button>
            )}
          </div>
        </div>
        {recent.length > 0 && (
          <div className="min-w-0">
            <h3 className="text-[13px] text-ivory-500">{t(working ? "forge.recent.now" : "forge.recent.last")}</h3>
            <ul className="mt-1">
              {recent.map((f) => {
                const at = f.path.lastIndexOf("/") + 1;
                return (
                  <li key={f.path} className="row">
                    <Link href={`/code?repo=${p.name}&file=${encodeURIComponent(f.path)}`} className="flex min-h-10 items-center gap-3 py-1.5 text-sm text-ivory-200 hover:text-white" title={f.path}>
                      <span className="flex min-w-0 flex-1 items-baseline">
                        <span className="min-w-0 shrink truncate text-ivory-500">{f.path.slice(0, at)}</span>
                        <span className="shrink-0 max-sm:min-w-0 max-sm:shrink max-sm:truncate">{f.path.slice(at)}</span>
                      </span>
                      <span className={`shrink-0 text-[13px] ${f.committed ? "text-ivory-500" : "text-ember-400"}`}>{fmtAgo(f.at)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

/* ── What comes next ── */

function Next({ detail: d, onAll }: { detail: ForgeProjectDetail; onAll: () => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const move = useMoveTask(d.project.name);
  const add = useForge((text: string) => api(`/api/forge/projects/${d.project.name}/tasks`, { body: { title: text } }));
  const open = d.tasks.filter((x) => !x.done);
  const coming = d.milestones.find((m) => !m.doneAt);
  return (
    <section aria-labelledby="forge-next">
      <SectionTitle
        action={
          <button className="link" onClick={onAll}>
            {t("forge.board.open")}
          </button>
        }
      >
        <span id="forge-next">{t("forge.taskTitle")}</span>
      </SectionTitle>
      {coming && (
        <p className="mb-3 text-sm text-ivory-400">
          {coming.title}
          {coming.due && (
            <>
              , <Due day={coming.due} />
            </>
          )}
          , {t("forge.milestone.progress", { done: coming.tasksDone, n: coming.tasks })}
        </p>
      )}
      <form className="mb-2 flex gap-2" onSubmit={(e) => (e.preventDefault(), title.trim() && (add.mutate(title.trim()), setTitle("")))}>
        <input className="field" aria-label={t("forge.taskNew")} placeholder={t("forge.taskNew")} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className="pill-line h-10" disabled={!title.trim()}>
          {t("common.add")}
        </button>
      </form>
      <ul>
        {open.slice(0, 6).map((x) => (
          <li key={x.id} className="row flex min-h-11 items-start gap-1 py-0.5">
            <Tick task={x} disabled={move.isPending} onClick={() => move.mutate({ id: x.id, state: "done" })} />
            <span className="min-w-0 flex-1 break-words py-2.5 text-[15px] leading-snug text-ivory-100">
              {x.title}
              {(x.state === "doing" || x.due) && (
                <span className="ml-2 inline-flex gap-2 text-[13px]">
                  {x.state === "doing" && <span className="text-ivory-400">{t("forge.board.doing").toLowerCase()}</span>}
                  {x.due && <Due day={x.due} />}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {!open.length && <p className="py-3 text-sm text-ivory-400">{t("forge.taskEmpty")}</p>}
      {open.length > 6 && (
        <button className="link min-h-10" onClick={onAll}>
          {t("forge.board.rest", { n: open.length - 6 })}
        </button>
      )}
    </section>
  );
}

/** The run of GitHub, opened in Nocturne. */
const ciLink = (url: string) => {
  const [, slug = "", id] = /github\.com\/([^/]+\/[^/]+)\/actions\/runs\/(\d+)/.exec(url) ?? [];
  return hubLink(slug, "actions", Number(id));
};

/* ── Health: only what deserves a look, each with where to deal with it ── */

const TONE = { bad: "bg-crimson-500", warn: "bg-ember-400", note: "bg-ivory-500" };

function Health({ detail: d, ci, onTab }: { detail: ForgeProjectDetail; ci?: ForgeCi | null; onTab: (t: "tasks" | "repo" | "workshop") => void }) {
  const t = useT();
  const name = d.project.name;
  const failing = ci && ciTone(ci) === "failed";
  const line = (key: string, tone: keyof typeof TONE, text: string, names: string, action: ReactNode) => (
    <li key={key} className="row flex items-center gap-3 py-2">
      <span className={`h-6 w-1 shrink-0 rounded-[1px] ${TONE[tone]}`} aria-hidden="true" />
      <span className="min-w-0 flex-1 text-[15px] leading-snug text-ivory-100">
        {text}
        {names && <span className="block break-words text-[13px] text-ivory-500">{names}</span>}
      </span>
      {action}
    </li>
  );
  const link = "link inline-flex min-h-10 shrink-0 items-center";
  const act = (h: ForgeHealth) => {
    const tab = ({ late: "tasks", noRemote: "repo", outdated: "workshop" } as const)[h.id as "late"];
    if (tab)
      return (
        <button className={link} onClick={() => onTab(tab)}>
          {t("forge.health.see")}
        </button>
      );
    if (h.id === "gone") return null;
    const to = h.id === "down" ? `/server/containers?c=${encodeURIComponent(h.names[0] ?? "")}` : h.id === "noReadme" ? `/code?repo=${name}&file=README.md` : `/git?repo=${name}${h.id === "stash" ? "&t=aside" : h.id === "stale" || h.id === "merged" ? "&t=branches" : ""}`;
    return (
      <Link className={link} href={to}>
        {t(h.id === "noReadme" ? "forge.readme.write" : "forge.health.see")}
      </Link>
    );
  };
  return (
    <section aria-labelledby="forge-health">
      <SectionTitle>
        <span id="forge-health">{t("forge.health")}</span>
      </SectionTitle>
      {!d.health.length && !failing && <p className="text-sm text-ivory-400">{t("forge.health.ok")}</p>}
      <ul>
        {failing &&
          line(
            "ci",
            "bad",
            t("forge.ci.failed"),
            `${ci.workflow}, ${ci.branch}, ${fmtAgo(ci.at)}`,
            <Link className={link} href={ciLink(ci.url)}>
              {t("forge.health.see")}
            </Link>,
          )}
        {d.health.map((h) => line(h.id, h.tone, t(`forge.health.${h.id}${h.n === 1 ? "" : ".n"}` as MessageKey, { n: h.n }), h.names.join(", "), act(h)))}
      </ul>
    </section>
  );
}

/* ── Time ── */

function Time({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const qc = useQueryClient();
  const active = useActiveFocus();
  const [minutes, setMinutes] = useState<25 | 50>(25);
  const start = useForge(async () => {
    const s = await api<FocusSession>("/api/focus/start", { body: { minutes, stat: "forge" } }).catch((e: unknown) => {
      // One is already running: it can count for this project.
      if (e instanceof ApiError && e.status === 409 && active.data) return active.data;
      throw e;
    });
    await api(`/api/forge/projects/${d.project.name}/focus`, { body: { session: s.id } });
    void qc.invalidateQueries({ queryKey: qk.focus });
    toast(t("forge.time.started"));
  });
  const { week, month, total } = d.time;
  return (
    <section aria-labelledby="forge-time">
      <SectionTitle>
        <span id="forge-time">{t("forge.time")}</span>
      </SectionTitle>
      <div className="flex flex-wrap gap-x-10 gap-y-4">
        <Stat size="sm" value={spent(week.focus)} label={t("forge.time.week")} />
        <Stat size="sm" value={spent(month.focus)} label={t("forge.time.month")} />
        {total > month.focus && <Stat size="sm" value={spent(total)} label={t("forge.time.total")} />}
      </div>
      {month.commits > 0 && <p className="mt-3 max-w-[48ch] text-[13px] leading-relaxed text-ivory-400">{t("forge.time.commits", { week: spent(week.commits), month: spent(month.commits) })}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!active.data && <Segmented label={t("forge.time.length")} value={minutes} onChange={setMinutes} options={[[25, "25 min"], [50, "50 min"]] as const} />}
        <button className="pill-line" disabled={start.isPending} onClick={() => start.mutate()}>
          {t(active.data ? "forge.time.tie" : "forge.time.start")}
        </button>
      </div>
    </section>
  );
}

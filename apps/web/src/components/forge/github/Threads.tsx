import type { GhIssue, GhPull } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation } from "wouter";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtAgo } from "../../../lib/date";
import { toast } from "../../../lib/menu";
import { MenuButton } from "../../ContextMenu";
import { Icon } from "../../Icon";
import { useAdmin } from "../../server/admin";
import { DiffView } from "../../server/Git";
import { Dialog, Empty, Field, Segmented, Skeleton, SwitchRow } from "../../ui";
import { CiMark } from "../common";
import { BranchSelect, gk, hubLink, hubUrl, Prose, Talk, useHub, useRefs } from "./shared";

/** Pull requests and issues: listed, read, answered, opened, merged and closed. */

interface Row {
  number: number;
  title: string;
  state: string;
  isDraft?: boolean;
  headRefName?: string;
  updatedAt: string;
  author: { login: string } | null;
}
type Kind = "pulls" | "issues";

export function Threads({ slug, kind, id }: { slug: string; kind: Kind; id: number | null }) {
  if (id) return kind === "pulls" ? <Pull key={id} slug={slug} id={id} /> : <Issue key={id} slug={slug} id={id} />;
  return <List key={kind} slug={slug} kind={kind} />;
}

function List({ slug, kind }: { slug: string; kind: Kind }) {
  const t = useT();
  const admin = useAdmin();
  const [show, setShow] = useState<"open" | "closed">("open");
  const [writing, setWriting] = useState(false);
  const q = useQuery({ queryKey: gk.one(slug, kind), queryFn: () => api<Row[]>(`/api/github/${kind}?repo=${encodeURIComponent(slug)}`), retry: false });
  const rows = (q.data ?? []).filter((x) => (x.state === "OPEN") === (show === "open"));
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented label={t("forge.gh.show")} value={show} onChange={setShow} options={[["open", t("forge.gh.open")], ["closed", t("forge.gh.closed")]] as const} />
        <button className="pill-red ml-auto" disabled={!admin.open} onClick={() => setWriting(true)}>
          {t(kind === "pulls" ? "forge.gh.newPull" : "forge.gh.newIssue")}
        </button>
      </div>
      {q.isPending && <Skeleton className="h-40" />}
      {q.isError && <p className="text-sm text-ivory-300">{q.error.message.split("\n")[0]}</p>}
      <ul className="space-y-2">
        {rows.map((x) => (
          <li key={x.number} className="smith-line arrive" data-tone={x.state === "MERGED" ? "ok" : x.state === "OPEN" && !x.isDraft ? "running" : undefined}>
            <Link href={hubLink(slug, kind, x.number)} className="grid grid-cols-[2.6rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2.5 pl-5 pr-3.5 hover:text-white">
              <span className="num text-[13px] text-ivory-500">{x.number}</span>
              <span className="min-w-0">
                <span className="block break-words text-[15px] text-ivory-100">{x.title}</span>
                <span className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-ivory-400">
                  {x.isDraft && <span>{t("forge.gh.draft")}</span>}
                  {x.state === "MERGED" && <span className="text-sage-400">{t("forge.gh.merged")}</span>}
                  {x.headRefName && <span className="break-all">{x.headRefName}</span>}
                  <span>{x.author?.login}</span>
                </span>
              </span>
              <time className="text-[13px] text-ivory-500">{fmtAgo(x.updatedAt)}</time>
            </Link>
          </li>
        ))}
      </ul>
      {q.data && !rows.length && <Empty compact>{t(kind === "pulls" ? "forge.gh.noPull" : "forge.gh.noIssue")}</Empty>}
      {writing && (kind === "pulls" ? <NewPull slug={slug} onClose={() => setWriting(false)} /> : <NewIssue slug={slug} onClose={() => setWriting(false)} />)}
    </>
  );
}

const numberOf = (url?: string) => Number(/\/(\d+)$/.exec(url ?? "")?.[1]) || undefined;

export function NewPull({ slug, head: from = "", onClose }: { slug: string; head?: string; onClose: () => void }) {
  const t = useT();
  const [, go] = useLocation();
  const refs = useRefs(slug);
  const [head, setHead] = useState(from);
  const [into, setBase] = useState("");
  const base = into || refs.data?.main || "";
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [draft, setDraft] = useState(false);
  const send = useHub(slug, (r) => (toast(t("forge.gh.pullOpened")), onClose(), go(hubLink(slug, "pulls", numberOf(r.url)))));
  const ready = head && base && head !== base && title.trim();
  return (
    <Dialog
      title={t("forge.gh.newPull")}
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <button className="pill-red" disabled={!ready || send.isPending} onClick={() => send.mutate({ action: "pr-create", head, base, title, body, draft })}>
            {t("forge.gh.create")}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <Field label={t("forge.gh.from")}>
          <BranchSelect slug={slug} value={head} onChange={setHead} label={t("forge.gh.from")} all={t("forge.gh.pickBranch")} />
        </Field>
        <Field label={t("forge.gh.into")}>
          <BranchSelect slug={slug} value={base} onChange={setBase} label={t("forge.gh.into")} />
        </Field>
        <p className="text-[13px] text-ivory-400">{t("forge.gh.pushedOnly")}</p>
        <Field label={t("forge.gh.title")}>
          <input className="field" maxLength={250} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("forge.gh.body")} hint={t("forge.gh.optional")}>
          <textarea className="field h-auto min-h-28 resize-y py-2.5" maxLength={20_000} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <SwitchRow label={t("forge.gh.asDraft")} checked={draft} onChange={setDraft} />
      </div>
    </Dialog>
  );
}

function NewIssue({ slug, onClose }: { slug: string; onClose: () => void }) {
  const t = useT();
  const [, go] = useLocation();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const send = useHub(slug, (r) => (toast(t("forge.gh.issueOpened")), onClose(), go(hubLink(slug, "issues", numberOf(r.url)))));
  return (
    <Dialog
      title={t("forge.gh.newIssue")}
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <button className="pill-red" disabled={!title.trim() || send.isPending} onClick={() => send.mutate({ action: "issue-create", title, body })}>
            {t("forge.gh.create")}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <Field label={t("forge.gh.title")}>
          <input className="field" autoFocus maxLength={250} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("forge.gh.body")} hint={t("forge.gh.optional")}>
          <textarea className="field h-auto min-h-36 resize-y py-2.5" maxLength={20_000} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
      </div>
    </Dialog>
  );
}

function Head({ slug, kind, x, extra, actions }: { slug: string; kind: Kind; x: GhIssue; extra?: React.ReactNode; actions?: React.ReactNode }) {
  const t = useT();
  const state: MessageKey = x.state === "MERGED" ? "forge.gh.merged" : x.state === "OPEN" ? "forge.gh.isOpen" : "forge.gh.isClosed";
  return (
    <>
      <Link href={hubLink(slug, kind)} className="link inline-flex min-h-10 items-center gap-1.5 text-sm">
        <Icon name="back" className="size-4" /> {t(kind === "pulls" ? "forge.gh.allPulls" : "forge.gh.allIssues")}
      </Link>
      <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-72">
          <h3 className="title break-words text-xl text-ivory-50">
            <span className="num mr-2 text-ivory-500">{x.number}</span>
            {x.title}
          </h3>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ivory-400">
            <span className={x.state === "MERGED" ? "text-sage-400" : x.state === "OPEN" ? "text-ivory-100" : ""}>{t(state)}</span>
            {extra}
            {x.author && <span>{x.author}</span>}
            <span>{fmtAgo(x.createdAt)}</span>
            {x.labels.map((l) => (
              <span key={l} className="chip">
                {l}
              </span>
            ))}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
      {x.body.trim() && <Prose text={x.body} className="mt-5" />}
    </>
  );
}

function Issue({ slug, id }: { slug: string; id: number }) {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({ queryKey: gk.one(slug, "issue", id), queryFn: () => api<GhIssue>(hubUrl(slug, `issues/${id}`)), retry: false });
  const act = useHub(slug);
  if (!q.data) return q.isError ? <p className="text-sm text-ivory-300">{q.error.message.split("\n")[0]}</p> : <Skeleton className="h-64" />;
  const open = q.data.state === "OPEN";
  return (
    <>
      <Head
        slug={slug}
        kind="issues"
        x={q.data}
        actions={
          <>
            <button className="pill-line" disabled={!admin.open || act.isPending} onClick={() => act.mutate({ action: open ? "issue-close" : "issue-reopen", id })}>
              {t(open ? "forge.gh.close" : "forge.gh.reopen")}
            </button>
            <a className="pill-ghost" href={q.data.url} target="_blank" rel="noreferrer">
              {t("forge.gh.openThere")}
            </a>
          </>
        }
      />
      <Talk slug={slug} kind="issue" id={id} comments={q.data.comments} />
    </>
  );
}

function Pull({ slug, id }: { slug: string; id: number }) {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({
    queryKey: gk.one(slug, "pull", id),
    queryFn: () => api<GhPull>(hubUrl(slug, `pulls/${id}`)),
    // Checks still going, or GitHub still working out whether it can be merged.
    refetchInterval: (x) => (x.state.data?.state === "OPEN" && (x.state.data.mergeable === "UNKNOWN" || x.state.data.checks.some((c) => c.status !== "completed")) ? 6000 : false),
    retry: false,
  });
  const act = useHub(slug);
  const [merging, setMerging] = useState(false);
  const [diff, setDiff] = useState(false);
  const patch = useQuery({ queryKey: gk.one(slug, "diff", id, q.data?.updatedAt ?? ""), queryFn: () => api<{ text: string }>(hubUrl(slug, `diffs/${id}`)), enabled: diff && admin.open, retry: false });
  const p = q.data;
  if (!p) return q.isError ? <p className="text-sm text-ivory-300">{q.error.message.split("\n")[0]}</p> : <Skeleton className="h-64" />;
  const open = p.state === "OPEN";
  const conflict = p.mergeable === "CONFLICTING";
  return (
    <>
      <Head
        slug={slug}
        kind="pulls"
        x={p}
        extra={
          <>
            {p.draft && <span>{t("forge.gh.draft")}</span>}
            <span className="break-all">{t("forge.gh.route", { head: p.head, base: p.base })}</span>
          </>
        }
        actions={
          <>
            {open &&
              (p.draft ? (
                <button className="pill-red" disabled={!admin.open || act.isPending} onClick={() => act.mutate({ action: "pr-ready", id })}>
                  {t("forge.gh.ready")}
                </button>
              ) : (
                <button className="pill-red" disabled={!admin.open || conflict || act.isPending} onClick={() => setMerging(true)}>
                  {t("forge.gh.merge")}
                </button>
              ))}
            <MenuButton
              label={t("forge.gh.menu", { name: p.title })}
              build={() => [
                { label: t("forge.gh.openThere"), icon: "external", run: () => window.open(p.url, "_blank", "noopener") },
                open && { label: t("forge.gh.approve"), icon: "check", disabled: !admin.open, run: () => act.mutate({ action: "pr-review", how: "approve", id }) },
                p.state !== "MERGED" && { label: t(open ? "forge.gh.close" : "forge.gh.reopen"), danger: open, disabled: !admin.open, run: () => act.mutate({ action: open ? "pr-close" : "pr-reopen", id }) },
              ]}
            />
          </>
        }
      />
      {open && conflict && <p className="mt-4 text-sm text-crimson-400">{t("forge.gh.conflict", { base: p.base })}</p>}
      {p.checks.length > 0 && (
        <section className="mt-7">
          <h4 className="mb-1 text-[13px] text-ivory-500">{t("forge.gh.checks")}</h4>
          <ul>
            {p.checks.map((c, n) => {
              const run = /\/actions\/runs\/(\d+)/.exec(c.url ?? "")?.[1];
              const line = (
                <>
                  <CiMark run={c} label={false} />
                  <span className="min-w-0 flex-1 break-words">{c.name}</span>
                </>
              );
              const look = "flex min-h-10 items-center gap-2.5 py-2 text-sm text-ivory-200";
              return (
                <li key={n} className="row">
                  {run ? (
                    <Link className={`${look} hover:text-white`} href={hubLink(slug, "actions", Number(run))}>
                      {line}
                    </Link>
                  ) : c.url ? (
                    <a className={`${look} hover:text-white`} href={c.url} target="_blank" rel="noreferrer">
                      {line}
                    </a>
                  ) : (
                    <span className={look}>{line}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="mt-7">
        <div className="flex min-h-10 items-center gap-4">
          <h4 className="text-[13px] text-ivory-500">
            {t("forge.gh.files", { n: p.files.length })} <span className="num text-sage-400">+{p.additions}</span> <span className="num text-crimson-400">−{p.deletions}</span>
          </h4>
          <button className="link ml-auto min-h-10 text-sm" disabled={!admin.open} title={admin.open ? undefined : t("forge.needAdmin")} onClick={() => setDiff(!diff)}>
            {t(diff ? "forge.gh.hideDiff" : "forge.gh.seeDiff")}
          </button>
        </div>
        {diff ? (
          patch.data ? (
            <DiffView title={p.title} text={patch.data.text} onClose={() => setDiff(false)} />
          ) : (
            <Skeleton className="h-48" />
          )
        ) : (
          <ul className="text-sm">
            {p.files.slice(0, 40).map((f) => (
              <li key={f.path} className="flex items-baseline gap-3 py-1">
                <span className="min-w-0 flex-1 break-all text-ivory-300">{f.path}</span>
                <span className="num shrink-0 text-xs text-ivory-500">
                  +{f.added} −{f.deleted}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Talk slug={slug} kind="pr" id={id} comments={p.comments} />
      {merging && <Merge slug={slug} pull={p} onClose={() => setMerging(false)} />}
    </>
  );
}

function Merge({ slug, pull: p, onClose }: { slug: string; pull: GhPull; onClose: () => void }) {
  const t = useT();
  const [how, setHow] = useState<"squash" | "merge" | "rebase">("squash");
  const [clean, setClean] = useState(true);
  const waiting = p.checks.some((c) => c.status !== "completed" || (c.conclusion && !["success", "neutral", "skipped"].includes(c.conclusion)));
  const send = useHub(slug, () => (toast(t("forge.gh.mergeDone", { base: p.base })), onClose()));
  return (
    <Dialog
      title={t("forge.gh.mergeTitle", { base: p.base })}
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <button className="pill-red" disabled={send.isPending} onClick={() => send.mutate({ action: "pr-merge", id: p.number, how, deleteBranch: clean })}>
            {t("forge.gh.merge")}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {waiting && <p className="text-sm text-ember-400">{t("forge.gh.checksNotGreen")}</p>}
        <Segmented className="flex [&>button]:px-2" label={t("forge.gh.how")} value={how} onChange={setHow} options={[["squash", t("forge.gh.squash")], ["merge", t("forge.gh.mergeCommit")], ["rebase", t("forge.gh.rebase")]] as const} />
        <p className="text-[13px] leading-relaxed text-ivory-400">{t(`forge.gh.${how}Lead`)}</p>
        <SwitchRow label={t("forge.gh.deleteBranch")} checked={clean} onChange={setClean} />
      </div>
    </Dialog>
  );
}

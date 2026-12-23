import type { GitCommitDetail, GitState } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtAgo, fmtDateTime } from "../../lib/date";
import { askText, toast, type MenuEntry } from "../../lib/menu";
import { MenuButton } from "../ContextMenu";
import { Icon } from "../Icon";
import { useAdmin } from "../server/admin";
import { DiffView } from "../server/Git";
import { Confirm } from "../server/kit";
import { Empty, SectionTitle, Skeleton } from "../ui";

/** The Git page beyond files and graph: conflicts, one commit, branches, stashes, tags, remotes. */

export type GitAct = (b: { action: string } & Record<string, unknown>) => void;
export const gitUrl = (repo: string, what = "") => `/api/forge/git/${encodeURIComponent(repo)}${what && `/${what}`}`;
export const useGitState = (repo: string) => useQuery({ queryKey: ["git", repo, "state"], queryFn: () => api<GitState>(gitUrl(repo, "state")), refetchInterval: 30_000, retry: false });

const copy = (text: string, said: string) => void navigator.clipboard?.writeText(text).then(() => toast(said));

/* ── A merge or a rebase that stopped halfway ── */

export function Halted({ state, act, busy, onDiff }: { state: GitState; act: GitAct; busy: boolean; onDiff: (path: string) => void }) {
  const t = useT();
  const admin = useAdmin();
  const [leaving, setLeaving] = useState(false);
  const op = state.operation;
  if (!op && !state.conflicts.length) return null;
  const left = state.conflicts.length;
  return (
    <section className="mb-6 border-l-2 border-crimson-500 pl-4" aria-live="polite">
      <h3 className="title text-lg text-ivory-50">{t(op ? `forge.git.op.${op}` : "forge.git.op.none")}</h3>
      <p className="mt-1 max-w-[62ch] text-sm leading-relaxed text-ivory-300">{left ? t("forge.git.conflictLead") : t("forge.git.conflictDone")}</p>
      <ul className="mt-2">
        {state.conflicts.map((f) => (
          <li key={f} className="row flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <button className="min-h-10 min-w-0 flex-1 basis-48 break-all text-left text-sm text-crimson-400 hover:text-crimson-300" onClick={() => onDiff(f)}>
              {f}
            </button>
            <span className="flex flex-wrap gap-1.5">
              {/* During a rebase Git swaps the two: "ours" is the branch being rebased onto. */}
              <button className="pill-line" disabled={!admin.open || busy} onClick={() => act({ action: "resolve", path: f, side: op === "rebase" ? "theirs" : "ours" })}>
                {t("forge.git.mine")}
              </button>
              <button className="pill-line" disabled={!admin.open || busy} onClick={() => act({ action: "resolve", path: f, side: op === "rebase" ? "ours" : "theirs" })}>
                {t("forge.git.theirs")}
              </button>
              <button className="pill-ghost" disabled={!admin.open || busy} onClick={() => act({ action: "resolve", path: f })}>
                {t("forge.git.settled")}
              </button>
            </span>
          </li>
        ))}
      </ul>
      {op && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="pill-red" disabled={!admin.open || busy || left > 0} onClick={() => act({ action: "continue" })}>
            {t("forge.git.continue")}
          </button>
          <button className="pill-line" disabled={!admin.open || busy} onClick={() => setLeaving(true)}>
            {t("forge.git.abort")}
          </button>
        </div>
      )}
      {leaving && (
        <Confirm title={t("forge.git.abort")} action={t("forge.git.abort")} onClose={() => setLeaving(false)} onYes={() => act({ action: "abort" })}>
          <p>{t("forge.git.abortLead")}</p>
        </Confirm>
      )}
    </section>
  );
}

/* ── One commit ── */

export function CommitView({ repo, hash, act, onClose }: { repo: string; hash: string; act: GitAct; onClose: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["git", repo, "commit", hash], queryFn: () => api<GitCommitDetail>(gitUrl(repo, `commit?hash=${hash}`)), staleTime: Infinity, retry: false });
  const diff = useQuery({ queryKey: ["git", repo, "commit-diff", hash], queryFn: () => api<{ text: string }>(`/api/git/${repo}/diff?commit=${hash}`), enabled: admin.open, staleTime: Infinity, retry: false });
  const c = q.data;
  const [subject = "", ...rest] = (c?.message ?? "").split("\n");
  const name = async (title: string) => (await askText({ title, value: "" }))?.trim();
  return (
    <section>
      <button className="link inline-flex min-h-10 items-center gap-1.5 text-sm" onClick={onClose}>
        <Icon name="back" className="size-4" /> {t("git.backToGraph")}
      </button>
      {q.isError && <p className="text-sm text-ivory-300">{q.error.message}</p>}
      {!c ? (
        <Skeleton className="h-40" />
      ) : (
        <>
          <div className="mt-1 flex items-start gap-3">
            <h3 className="title min-w-0 flex-1 break-words text-lg text-ivory-50">{subject}</h3>
            <MenuButton
              label={t("forge.gh.menu", { name: subject })}
              build={() => [
                { label: t("forge.git.revert"), disabled: !admin.open, run: () => act({ action: "revert", hash: c.hash }) },
                { label: t("forge.git.cherryPick"), disabled: !admin.open, run: () => act({ action: "cherry-pick", hash: c.hash }) },
                "sep",
                { label: t("forge.git.branchHere"), icon: "branch", disabled: !admin.open, run: () => void name(t("forge.git.branchHere")).then((n) => n && act({ action: "branch", name: n, from: c.hash })) },
                { label: t("forge.git.tagHere"), disabled: !admin.open, run: () => void name(t("forge.git.tagHere")).then((n) => n && act({ action: "tag", name: n, hash: c.hash })) },
                { label: t("forge.git.copyHash"), run: () => copy(c.hash, t("forge.copied")) },
              ]}
            />
          </div>
          {rest.join("\n").trim() && <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ivory-300">{rest.join("\n").trim()}</p>}
          <p className="mt-2 flex flex-wrap gap-x-4 text-[13px] text-ivory-500">
            <span className="num">{c.hash.slice(0, 10)}</span>
            <span>{c.author}</span>
            <span>{fmtDateTime(c.date)}</span>
            {c.branches.length > 0 && <span className="break-all">{c.branches.slice(0, 4).join(", ")}</span>}
          </p>
          <ul className="mb-4 mt-3 text-sm">
            {c.files.slice(0, 60).map((f) => (
              <li key={f.path} className="flex items-baseline gap-3 py-1">
                <span className="min-w-0 flex-1 break-all text-ivory-200">{f.path}</span>
                <span className="num shrink-0 text-xs">
                  {f.added === null ? <span className="text-ivory-500">{t("forge.git.binary")}</span> : <><span className="text-sage-400">+{f.added}</span> <span className="text-crimson-400">−{f.deleted}</span></>}
                </span>
              </li>
            ))}
          </ul>
          {diff.data ? <DiffView title={c.hash.slice(0, 10)} text={diff.data.text.slice(Math.max(0, diff.data.text.search(/^diff --/m)))} /> : !admin.open && <p className="text-[13px] text-ivory-500">{t("git.readOnly")}</p>}
        </>
      )}
    </section>
  );
}

/* ── One file, part by part ── */

export function Hunks({ repo, path, staged, act, busy, onClose }: { repo: string; path: string; staged: boolean; act: GitAct; busy: boolean; onClose: () => void }) {
  const t = useT();
  const q = useQuery({
    queryKey: ["git", repo, "hunks", path, staged],
    queryFn: () => api<{ binary: boolean; hunks: { id: string; text: string }[] }>(gitUrl(repo, `hunks?path=${encodeURIComponent(path)}${staged ? "&staged=1" : ""}`)),
    retry: false,
  });
  const [dropping, setDropping] = useState<string | null>(null);
  const go = (how: string, hunk: string) => act({ action: "hunk", path, how, hunk });
  return (
    <section>
      <div className="mb-2 flex min-h-10 items-center gap-3">
        <h3 className="min-w-0 flex-1 break-all text-sm font-medium text-ivory-100">{path}</h3>
        <button className="link min-h-10 shrink-0 text-sm" onClick={onClose}>
          {t("git.backToGraph")}
        </button>
      </div>
      {q.isPending && <Skeleton className="h-40" />}
      {q.isError && <p className="text-sm text-ivory-300">{q.error.message}</p>}
      {q.data && !q.data.hunks.length && <p className="text-sm text-ivory-400">{t(q.data.binary ? "forge.git.binaryDiff" : "git.noDiff")}</p>}
      <div className="space-y-4">
        {q.data?.hunks.map((h) => (
          <div key={h.id}>
            <DiffView text={h.text.replace(/\n$/, "")} />
            <div className="mt-1.5 flex gap-1.5">
              <button className="pill-line" disabled={busy} onClick={() => go(staged ? "unstage" : "stage", h.id)}>
                {t(staged ? "forge.git.unstagePart" : "forge.git.stagePart")}
              </button>
              {!staged && (
                <button className="pill-ghost" disabled={busy} onClick={() => setDropping(h.id)}>
                  {t("forge.git.discardPart")}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {dropping && (
        <Confirm title={t("forge.git.discardPart")} action={t("forge.git.discardPart")} onClose={() => setDropping(null)} onYes={() => go("discard", dropping)}>
          <p className="break-words">{t("git.discardConfirm", { file: path })}</p>
        </Confirm>
      )}
    </section>
  );
}

/* ── Branches ── */

export function BranchList({ state, act, onPull }: { state: GitState; act: GitAct; onPull: ((head: string) => void) | null }) {
  const t = useT();
  const admin = useAdmin();
  const [words, setWords] = useState("");
  const [asking, setAsking] = useState<{ name: string; remote: boolean; force: boolean } | null>(null);
  const match = (n: string) => n.toLowerCase().includes(words.trim().toLowerCase());
  const local = state.branches.filter((b) => !b.remote);
  const followed = new Set(local.map((b) => b.upstream));
  const far = state.branches.filter((b) => b.remote && !followed.has(b.name));
  const here = local.find((b) => b.current)?.name ?? "";
  const tidy = local.filter((b) => b.merged && !["main", "master", "develop"].includes(b.name));
  const [tidying, setTidying] = useState(false);
  const newBranch = async (from?: string) => {
    const n = (await askText({ title: from ? t("forge.git.branchFrom", { name: from }) : t("git.newBranch"), value: "" }))?.trim();
    if (n) act({ action: "branch", name: n, from });
  };
  const row = (b: GitState["branches"][number], entries: MenuEntry[]) => (
    <li key={b.name} className="row flex items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <p className={`break-all text-[15px] ${b.current ? "font-semibold text-crimson-400" : "text-ivory-100"}`}>{b.name}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-ivory-500">
          <span className="min-w-0 max-w-full truncate">{b.subject}</span>
          <span>{fmtAgo(b.date)}</span>
          {b.ahead > 0 && <span className="text-ember-400">{t("forge.git.ahead", { n: b.ahead })}</span>}
          {b.behind > 0 && <span className="text-ember-400">{t("forge.behind", { n: b.behind })}</span>}
          {b.gone && <span>{t("forge.git.gone")}</span>}
          {!b.remote && !b.upstream && <span>{t("forge.git.localOnly")}</span>}
          {b.merged && <span>{t("forge.git.merged")}</span>}
        </p>
      </div>
      {!b.current && (
        <button className="pill-line shrink-0" disabled={!admin.open} onClick={() => act(b.remote ? { action: "track", name: b.name } : { action: "checkout", ref: b.name })}>
          {t("forge.git.open")}
        </button>
      )}
      <MenuButton label={t("forge.gh.menu", { name: b.name })} build={() => entries} />
    </li>
  );
  const off = !admin.open;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input className="field min-w-0 flex-1 basis-40 sm:max-w-xs" type="search" aria-label={t("forge.git.findBranch")} placeholder={t("forge.git.findBranch")} value={words} onChange={(e) => setWords(e.target.value)} />
        {tidy.length > 0 && (
          <button className="pill-line" disabled={off} onClick={() => setTidying(true)}>
            {t("forge.git.tidy", { n: tidy.length })}
          </button>
        )}
        <button className="pill-red sm:ml-auto" disabled={off} onClick={() => void newBranch()}>
          {t("forge.git.newBranch")}
        </button>
      </div>
      <ul>
        {local
          .filter((b) => match(b.name))
          .sort((a, b) => Number(b.current) - Number(a.current))
          .map((b) =>
            row(b, [
              { label: t("git.push"), disabled: off || !state.remotes.length, run: () => act({ action: "push", name: b.name }) },
              onPull && b.upstream && { label: t("forge.gh.newPull"), disabled: off, run: () => onPull(b.name) },
              !b.current && { label: t("forge.git.merge", { branch: here }), disabled: off, run: () => act({ action: "merge", name: b.name }) },
              !b.current && { label: t("forge.git.rebaseOn", { branch: here, on: b.name }), disabled: off, run: () => act({ action: "rebase", name: b.name }) },
              "sep",
              { label: t("forge.git.branchFrom", { name: b.name }), icon: "branch", disabled: off, run: () => void newBranch(b.name) },
              { label: t("forge.rename"), icon: "note", disabled: off, run: () => void askText({ title: t("forge.rename"), value: b.name }).then((to) => to?.trim() && to.trim() !== b.name && act({ action: "branch-rename", name: b.name, to: to.trim() })) },
              !b.current && b.name !== state.main && { label: t("common.delete"), icon: "trash", danger: true, disabled: off, run: () => setAsking({ name: b.name, remote: false, force: !b.merged }) },
            ]),
          )}
      </ul>
      {far.some((b) => match(b.name)) && (
        <>
          <h3 className="mb-1 mt-8 text-[13px] text-ivory-500">{t("forge.git.remoteOnly")}</h3>
          <ul>
            {far
              .filter((b) => match(b.name))
              .slice(0, 60)
              .map((b) =>
                row(b, [
                  { label: t("forge.git.merge", { branch: here }), disabled: off, run: () => act({ action: "merge", name: b.name }) },
                  { label: t("common.delete"), icon: "trash", danger: true, disabled: off, run: () => setAsking({ name: b.name, remote: true, force: false }) },
                ]),
              )}
          </ul>
        </>
      )}
      {asking && (
        <Confirm
          title={t("forge.git.deleteBranch")}
          action={t("common.delete")}
          onClose={() => setAsking(null)}
          onYes={() => {
            const [remote = "", ...name] = asking.name.split("/");
            act(asking.remote ? { action: "remote-delete", remote, name: name.join("/") } : { action: "branch-delete", name: asking.name, force: asking.force });
          }}
        >
          <p className="break-words">{t(asking.remote ? "forge.git.deleteRemote" : asking.force ? "forge.git.deleteUnmerged" : "forge.git.deleteMerged", { name: asking.name })}</p>
        </Confirm>
      )}
      {tidying && (
        <Confirm title={t("forge.git.tidy", { n: tidy.length })} action={t("common.delete")} onClose={() => setTidying(false)} onYes={() => tidy.forEach((b) => act({ action: "branch-delete", name: b.name }))}>
          <p>{t("forge.git.tidyLead")}</p>
          <p className="break-words text-sm text-ivory-400">{tidy.map((b) => b.name).join(", ")}</p>
        </Confirm>
      )}
    </>
  );
}

/* ── Stashes, tags, remotes ── */

export function Aside({ repo, state, act, dirty }: { repo: string; state: GitState; act: GitAct; dirty: boolean }) {
  const t = useT();
  const admin = useAdmin();
  const off = !admin.open;
  const [seen, setSeen] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ title: string; lead: string; run: () => void } | null>(null);
  const diff = useQuery({ queryKey: ["git", repo, "stash", seen], queryFn: () => api<{ text: string }>(gitUrl(repo, `stash?ref=${encodeURIComponent(state.stashes.find((s) => s.hash === seen)?.ref ?? "")}`)), enabled: Boolean(seen && state.stashes.some((s) => s.hash === seen)), retry: false });
  const addRemote = async () => {
    const remote = (await askText({ title: t("forge.git.remoteName"), value: state.remotes.length ? "" : "origin" }))?.trim();
    const url = remote && (await askText({ title: t("forge.linkUrl"), value: "", label: "https://github.com/…" }))?.trim();
    if (remote && url) act({ action: "remote-add", remote, url });
  };
  return (
    <div className="grid gap-x-14 gap-y-12 lg:grid-cols-2">
      <section className="min-w-0 lg:col-span-2">
        <SectionTitle
          action={
            <button className="link min-h-10" disabled={off || !dirty} onClick={() => void askText({ title: t("forge.git.stashName"), value: "" }).then((m) => m !== null && act({ action: "stash", message: m }))}>
              {t("forge.git.stashDo")}
            </button>
          }
        >
          {t("forge.git.stashes")}
        </SectionTitle>
        {!state.stashes.length && <Empty compact>{t("forge.git.noStash")}</Empty>}
        <ul>
          {state.stashes.map((s) => (
            <li key={s.hash} className="row py-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <button className="min-h-10 min-w-0 flex-1 basis-52 text-left" disabled={off} aria-expanded={seen === s.hash} onClick={() => setSeen(seen === s.hash ? null : s.hash)}>
                  <span className="block break-words text-[15px] text-ivory-100">{s.subject.replace(/^(WIP on|On) ([^:]+): /, "")}</span>
                  <span className="text-[13px] text-ivory-500">
                    {/^(?:WIP on|On) ([^:]+):/.exec(s.subject)?.[1]}, {fmtAgo(s.date)}
                  </span>
                </button>
                <button className="pill-line" disabled={off} onClick={() => act({ action: "stash-pop", stash: s.ref, hash: s.hash })}>
                  {t("forge.git.takeBack")}
                </button>
                <MenuButton
                  label={t("forge.gh.menu", { name: s.subject })}
                  build={() => [
                    { label: t("forge.git.applyKeep"), disabled: off, run: () => act({ action: "stash-apply", stash: s.ref, hash: s.hash }) },
                    { label: t("common.delete"), icon: "trash", danger: true, disabled: off, run: () => setAsking({ title: t("common.delete"), lead: t("forge.git.dropStash"), run: () => act({ action: "stash-drop", stash: s.ref, hash: s.hash }) }) },
                  ]}
                />
              </div>
              {seen === s.hash && (diff.data ? <DiffView text={diff.data.text} /> : <Skeleton className="h-32" />)}
            </li>
          ))}
        </ul>
      </section>
      <section className="min-w-0">
        <SectionTitle
          action={
            <button className="link min-h-10" disabled={off} onClick={() => void askText({ title: t("forge.git.tagHead"), value: "" }).then((n) => n?.trim() && act({ action: "tag", name: n.trim(), message: n.trim() }))}>
              {t("common.add")}
            </button>
          }
        >
          {t("forge.git.tags")}
        </SectionTitle>
        {!state.tags.length && <Empty compact>{t("forge.git.noTag")}</Empty>}
        <ul className="max-h-96 overflow-y-auto">
          {state.tags.map((g) => (
            <li key={g.name} className="row flex items-center gap-3 py-1.5">
              <span className="num min-w-0 flex-1 break-all text-[15px] text-ivory-100">{g.name}</span>
              <span className="text-[13px] text-ivory-500">{g.date && fmtAgo(g.date)}</span>
              <MenuButton
                label={t("forge.gh.menu", { name: g.name })}
                build={() => [
                  { label: t("git.push"), disabled: off || !state.remotes.length, run: () => act({ action: "tag-push", name: g.name }) },
                  { label: t("common.delete"), icon: "trash", danger: true, disabled: off, run: () => setAsking({ title: t("common.delete"), lead: t("forge.git.dropTag", { name: g.name }), run: () => act({ action: "tag-delete", name: g.name }) }) },
                ]}
              />
            </li>
          ))}
        </ul>
      </section>
      <section className="min-w-0">
        <SectionTitle
          action={
            <button className="link min-h-10" disabled={off} onClick={() => void addRemote()}>
              {t("common.add")}
            </button>
          }
        >
          {t("forge.git.remotes")}
        </SectionTitle>
        {!state.remotes.length && <Empty compact>{t("forge.git.noRemoteLead")}</Empty>}
        <ul>
          {state.remotes.map((r) => (
            <li key={r.name} className="row flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] text-ivory-100">{r.name}</span>
                <span className="block break-all text-[13px] text-ivory-500">{r.url}</span>
              </span>
              <MenuButton
                label={t("forge.gh.menu", { name: r.name })}
                build={() => [
                  { label: t("forge.git.copyUrl"), run: () => copy(r.url, t("forge.copied")) },
                  { label: t("common.delete"), icon: "trash", danger: true, disabled: off, run: () => setAsking({ title: t("common.delete"), lead: t("forge.git.dropRemote", { name: r.name }), run: () => act({ action: "remote-remove", remote: r.name }) }) },
                ]}
              />
            </li>
          ))}
        </ul>
      </section>
      {asking && (
        <Confirm title={asking.title} action={t("common.delete")} onClose={() => setAsking(null)} onYes={asking.run}>
          <p className="break-words">{asking.lead}</p>
        </Confirm>
      )}
    </div>
  );
}

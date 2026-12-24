import type { GitTreeCommitDetail, GitTreePage } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtAgo, fmtDateTime } from "../../../lib/date";
import { toast, type MenuEntry } from "../../../lib/menu";
import { MenuButton } from "../../ContextMenu";
import { useAdmin } from "../../server/admin";
import { DiffView } from "../../server/Git";
import { Dialog, Skeleton } from "../../ui";
import { treeUrl, type Here, type Source } from "./api";
import { initials, toneOf, TONES_CLASS } from "./look";
import { childrenOf, leaves, WORK, type Model } from "./model";
import { Tag } from "./Drawing";

/** A commit, opened: what it says, what it changes, what comes before and after, and where its branch leaves. */
export function CommitPanel({ source, data, model: m, row, here, menu, bare = false, onJump }: { source: Source; data: GitTreePage; model: Model; row: number; here?: Here; menu: MenuEntry[]; /** Its title is already written above. */ bare?: boolean; onJump: (h: string) => void }) {
  const t = useT();
  const admin = useAdmin();
  const c = m.list[row]!;
  const work = c.h === WORK;
  const q = useQuery({ queryKey: ["git", "tree-commit", source.kind, source.name, c.h], queryFn: () => api<GitTreeCommitDetail>(treeUrl(source, "/commit", { hash: c.h })), enabled: !work, staleTime: Infinity, retry: false });
  const [seen, setSeen] = useState<string | null>(null);
  const d = q.data;
  const [, ...rest] = (d?.message ?? "").split("\n");
  const body = rest.join("\n").trim();
  const after = useMemo(() => childrenOf(m, row), [m, row]);
  const way = useMemo(() => leaves(m, row), [m, row]);
  const labels = m.labels.get(c.h);
  const tone = toneOf(m.g.strands[m.g.strand[row]!]!.tone);
  const author = data.authors[c.a] ?? "";
  const stash = data.stashes.find((s) => s.h === c.h);
  const top = Math.max(1, ...(d?.files ?? []).map((f) => (f.added ?? 0) + (f.deleted ?? 0)));

  const link = (r: number, h: string) => {
    const x = r >= 0 ? m.list[r]! : null;
    return (
      <li key={h}>
        <button className="group flex min-h-10 w-full items-center gap-2.5 text-left text-sm text-ivory-300 hover:text-ivory-50" onClick={() => onJump(h)}>
          <span className="size-2 shrink-0 rounded-full" style={{ background: x ? toneOf(m.g.strands[m.g.strand[r]!]!.tone) : "rgb(var(--ivory-600))" }} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{x ? (x.h === WORK ? t("tree.work") : x.s) : h}</span>
        </button>
      </li>
    );
  };

  const actions = <MenuButton label={t("tree.menu", { name: work ? t("tree.work") : c.s })} build={() => menu} />;
  return (
    <section aria-label={work ? t("tree.work") : c.s} className={TONES_CLASS}>
      {!bare && (
        <div className="flex items-start gap-3">
          <h3 className="title min-w-0 flex-1 text-[19px] leading-snug text-ivory-50 [overflow-wrap:anywhere]">{work ? t("tree.work") : c.s}</h3>
          {actions}
        </div>
      )}
      {labels && (
        <p className="mt-2.5 flex flex-wrap gap-1.5">
          {labels.map((l) => (
            <Tag key={l.kind + l.name} label={l} tone={tone} />
          ))}
        </p>
      )}
      {work ? (
        <>
          <p className="mt-2 text-[15px] text-ivory-300">{t("tree.workFiles", { n: here?.dirty ?? 0 })}</p>
          <button className="pill-red mt-4" onClick={here?.onWork}>
            {t("tree.workGo")}
          </button>
        </>
      ) : (
        <div className="mt-3 flex items-center gap-3 text-[13px] text-ivory-400">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-ink-900 text-xs font-semibold text-ivory-200" style={{ boxShadow: `inset 0 0 0 1.5px ${tone}` }} aria-hidden="true">
            {initials(author)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[15px] text-ivory-100">{author}</span>
            <span title={d && fmtDateTime(d.date)}>{fmtDateTime(new Date(c.t * 1000).toISOString())}</span>
          </span>
          <button className="num ml-auto min-h-10 shrink-0 text-[13px] text-ivory-400 underline decoration-ink-600 underline-offset-4 hover:text-ivory-100" title={t("forge.git.copyHash")} onClick={() => void navigator.clipboard?.writeText(d?.hash ?? c.h).then(() => toast(t("forge.copied")))}>
            {c.h.slice(0, 8)}
          </button>
          {bare && actions}
        </div>
      )}
      {d?.committer && <p className="mt-1.5 text-[13px] text-ivory-500">{t("tree.by", { name: d.author, by: d.committer })}</p>}
      {body && <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-ivory-300 [overflow-wrap:anywhere]">{body}</p>}

      {way && (
        <div className="mt-5 border-l-2 pl-3.5" style={{ borderColor: tone }}>
          {way.base < 0 && !way.done ? (
            <p className="text-sm text-ivory-300">{t("tree.leavesNone", { name: way.name || t("tree.unnamed"), main: data.main! })}</p>
          ) : way.done ? (
            <>
              {way.base >= 0 && (
                <>
                  <p className="text-sm text-ivory-200">{t("tree.left", { name: way.name || t("tree.unnamed") })}</p>
                  <ul>{link(way.base, m.list[way.base]!.h)}</ul>
                </>
              )}
              {way.merged >= 0 ? (
                <>
                  <p className="text-sm text-ivory-200">{t("tree.cameBack")}</p>
                  <ul>{link(way.merged, m.list[way.merged]!.h)}</ul>
                </>
              ) : (
                <p className="text-[13px] text-ivory-400">{t("tree.leavesDone", { main: data.main! })}</p>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-ivory-200">{t("tree.leaves", { name: way.name || t("tree.unnamed"), main: data.main! })}</p>
              <ul>{link(way.base, m.list[way.base]!.h)}</ul>
              <p className="text-[13px] text-ivory-400">
                {fmtAgo(new Date(m.list[way.base]!.t * 1000).toISOString())}, {t("tree.leavesCount", { a: way.ahead, b: way.behind, main: data.main! })}
              </p>
            </>
          )}
        </div>
      )}

      {!work && (
        <div className="mt-5">
          {q.isError ? (
            <p className="text-sm text-ivory-300">{(q.error as Error).message}</p>
          ) : !d ? (
            <Skeleton className="h-28" />
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-3 border-b border-ink-700/80 pb-1.5">
                <h4 className="text-sm font-semibold text-ivory-100">{t("tree.files", { n: d.count })}</h4>
                <span className="num text-xs">
                  <span className="text-sage-400">+{d.files.reduce((n, f) => n + (f.added ?? 0), 0)}</span> <span className="text-crimson-400">−{d.files.reduce((n, f) => n + (f.deleted ?? 0), 0)}</span>
                </span>
              </div>
              <ul className="scrollbar-thin max-h-[42vh] overflow-y-auto">
                {d.files.slice(0, 200).map((f) => {
                  const cut = f.path.lastIndexOf("/") + 1;
                  return (
                    <li key={f.path}>
                      <button className="flex min-h-10 w-full items-center gap-3 text-left text-[13.5px] hover:bg-ivory-100/[.04] lg:min-h-8" title={f.path} onClick={() => (admin.open ? setSeen(f.path) : toast(t("tree.diffLocked"), { tone: "info" }))}>
                        <span className="flex min-w-0 flex-1">
                          <span className="min-w-0 shrink truncate text-ivory-500">{f.path.slice(0, cut)}</span>
                          <span className="max-w-[80%] shrink-0 truncate text-ivory-200">{f.path.slice(cut)}</span>
                        </span>
                        {f.added === null ? (
                          <span className="shrink-0 text-xs text-ivory-500">{t("forge.git.binary")}</span>
                        ) : (
                          <span className="flex h-1.5 w-14 shrink-0 gap-px" aria-label={`+${f.added} −${f.deleted}`} role="img">
                            <span className="rounded-l-[1px] bg-sage-500" style={{ width: `${Math.sqrt(f.added / top) * 50}%`, minWidth: f.added ? 2 : 0 }} />
                            <span className="rounded-r-[1px] bg-crimson-500" style={{ width: `${Math.sqrt((f.deleted ?? 0) / top) * 50}%`, minWidth: f.deleted ? 2 : 0 }} />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {d.count > 200 && <p className="py-2 text-[13px] text-ivory-500">{t("tree.filesMore", { n: d.count - 200 })}</p>}
              {admin.open && d.count > 1 && (
                <button className="link min-h-10" onClick={() => setSeen("")}>
                  {t("tree.wholeDiff")}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {c.p.length > 0 && (
        <div className="mt-5">
          <h4 className="text-[13px] text-ivory-500">{t("tree.parents")}</h4>
          <ul>{c.p.map((h) => link(m.at.get(h) ?? -1, h))}</ul>
        </div>
      )}
      {after.length > 0 && (
        <div className="mt-3">
          <h4 className="text-[13px] text-ivory-500">{t("tree.children")}</h4>
          <ul>{after.map((r) => link(r, m.list[r]!.h))}</ul>
        </div>
      )}
      {d && !stash && (
        <p className="mt-4 text-[13px] text-ivory-500 [overflow-wrap:anywhere]">
          {d.branches.length > 0 && `${t("tree.in")} ${d.branches.slice(0, 5).join(", ")}${d.branches.length > 5 ? "…" : ""}. `}
          {data.refs.some((r) => r.kind === "tag") && (d.tag ? t("tree.since", { tag: d.tag }) : t("tree.unreleased"))}
        </p>
      )}
      {seen !== null && <Diff source={source} hash={c.h} path={seen} title={seen || c.s} onClose={() => setSeen(null)} />}
    </section>
  );
}

function Diff({ source, hash, path, title, onClose }: { source: Source; hash: string; path: string; title: string; onClose: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["git", "tree-diff", source.kind, source.name, hash, path], queryFn: () => api<{ text: string; cut: boolean }>(treeUrl(source, "/diff", { hash, path })), staleTime: Infinity, retry: false });
  return (
    // Out of the sticky panel, which would keep it under the bars of the page.
    createPortal(
      <Dialog title={title} wide onClose={onClose}>
        {q.isError ? <p className="text-sm text-ivory-300">{(q.error as Error).message}</p> : !q.data ? <Skeleton className="h-60" /> : <DiffView text={path ? q.data.text.slice(Math.max(0, q.data.text.search(/^@@ /m))) : q.data.text} />}
        {q.data?.cut && <p className="mt-2 text-[13px] text-ivory-500">{t("tree.cut")}</p>}
      </Dialog>,
      document.body,
    )
  );
}

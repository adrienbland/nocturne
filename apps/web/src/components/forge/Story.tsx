import type { GitTreePage } from "@nocturne/shared";
import { lazy, Suspense, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useT } from "../../i18n";
import { fmtAgo, fmtShortDate } from "../../lib/date";
import { SectionTitle, Skeleton } from "../ui";
import { useTree, type Source } from "./tree/api";
import { ancestors, rowsOf } from "./tree/layout";

const Rivers = lazy(() => import("./tree/Rivers"));

/** The whole life of a repository in one drawing: its branches as rivers, its releases on the trunk. */
export function Story({ repo }: { repo: string }) {
  const t = useT();
  const [, go] = useLocation();
  const { data, loadMore, more, error } = useStory({ kind: "local", name: repo });
  if (error || (data && data.commits.length < 2)) return null;
  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="forge-story">
      <SectionTitle
        action={
          <Link className="link" href={`/git?repo=${encodeURIComponent(repo)}`}>
            {t("tree.all")}
          </Link>
        }
      >
        <span id="forge-story">{t("story.title")}</span>
      </SectionTitle>
      {data ? (
        <Suspense fallback={<Skeleton className="h-64" />}>
          <Rivers data={data} most={9} loading={more} onMore={() => void loadMore()} onOpen={(h) => go(`/git?repo=${encodeURIComponent(repo)}&commit=${h}`)} />
        </Suspense>
      ) : (
        <Skeleton className="h-64" />
      )}
    </section>
  );
}
const useStory = (source: Source) => useTree(source, { order: "date", path: "" });

interface Release {
  name: string;
  h: string;
  /** When its commit was made, in milliseconds. */
  at: number;
  /** Commits it is the first to hold. */
  n: number;
  gap: number | null;
}
/** Tags that name a commit of the main history, the last first, with what each one brought. */
function releases(d: GitTreePage) {
  const at = rowsOf(d.commits);
  const tags = d.refs
    .filter((r) => r.kind === "tag" && at.has(r.h))
    .map((r) => ({ name: r.name, h: r.h, row: at.get(r.h)! }))
    .sort((a, b) => b.row - a.row);
  const held = new Uint8Array(d.commits.length);
  const list: Release[] = [];
  let last: number | null = null;
  for (const tag of tags) {
    const seen = ancestors(d.commits, at, [tag.row]);
    let n = 0;
    for (let r = 0; r < seen.length; r++) if (seen[r] && !held[r]) ((held[r] = 1), n++);
    const when = d.commits[tag.row]!.t * 1000;
    list.push({ name: tag.name, h: tag.h, at: when, n, gap: last === null ? null : Math.max(0, Math.round((when - last) / 86_400_000)) });
    last = when;
  }
  // What the main branch holds since.
  const tip = (d.refs.find((r) => r.kind === "branch" && r.name === d.main) ?? d.refs.find((r) => r.name === `origin/${d.main}`))?.h;
  const row = tip ? at.get(tip) : undefined;
  let ahead = 0;
  if (row !== undefined) ancestors(d.commits, at, [row]).forEach((x, r) => x && !held[r] && ahead++);
  return { list: list.reverse(), ahead };
}

const FEW = 6;
export function Releases({ repo }: { repo: string }) {
  const t = useT();
  const { data } = useStory({ kind: "local", name: repo });
  const [all, setAll] = useState(false);
  const r = useMemo(() => (data ? releases(data) : null), [data]);
  if (!data || !r?.list.length) return null;
  const top = r.list[0]!;
  const most = Math.max(...r.list.map((x) => x.n), r.ahead);
  const link = (h: string) => `/git?repo=${encodeURIComponent(repo)}&commit=${h}`;
  return (
    <section aria-labelledby="forge-releases">
      <SectionTitle>
        <span id="forge-releases">{t("story.releases")}</span>
      </SectionTitle>
      <p className={`text-[15px] ${r.ahead ? "text-ivory-200" : "text-ivory-400"}`}>{r.ahead ? t(r.ahead === 1 ? "story.ahead1" : "story.ahead", { n: r.ahead, tag: top.name }) : t("story.latest", { tag: top.name, main: data.main ?? "" })}</p>
      <ol className="mt-3">
        {(all ? r.list : r.list.slice(0, FEW)).map((x, i, shown) => (
          <li key={x.name} className="relative">
            {/* The trunk the releases stand on. */}
            <span className={`absolute left-[5px] w-px bg-ink-600 ${i ? "top-0" : "top-1/2"} ${i === shown.length - 1 && i === r.list.length - 1 ? "bottom-1/2" : "bottom-0"}`} aria-hidden="true" />
            <Link href={link(x.h)} className="group relative flex min-h-12 items-center gap-4 py-1.5">
              <span className={`size-[11px] shrink-0 rounded-full border-2 ${i ? "border-ivory-500 bg-ink-950" : "border-ivory-100 bg-ivory-100"}`} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-3">
                  <span className="min-w-0 truncate text-[15px] font-semibold text-ivory-100 group-hover:text-white">{x.name}</span>
                  <time className="shrink-0 text-[13px] text-ivory-500" dateTime={new Date(x.at).toISOString()} title={fmtShortDate(new Date(x.at).toISOString())}>
                    {fmtAgo(new Date(x.at).toISOString())}
                    {x.gap ? `, ${t("story.after", { n: x.gap })}` : ""}
                  </time>
                </span>
                <span className="mt-1 flex items-center gap-2 text-xs text-ivory-400">
                  <span className="h-1 rounded-full bg-ivory-400" style={{ width: `${Math.max(2, Math.sqrt(x.n / most) * 55)}%` }} aria-hidden="true" />
                  {/* What the oldest one holds is only known once the whole history is here. */}
                  {(i < r.list.length - 1 || !data.next) && t(x.n === 1 ? "story.holds1" : "story.holds", { n: x.n })}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      {r.list.length > FEW && !all && (
        <button className="link min-h-10 text-sm" onClick={() => setAll(true)}>
          {t("story.older", { n: r.list.length })}
        </button>
      )}
    </section>
  );
}

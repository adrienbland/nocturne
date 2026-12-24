import type { GitTreePage } from "@nocturne/shared";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { fmtAgo } from "../../../lib/date";
import { askText, toast, type MenuEntry } from "../../../lib/menu";
import { Icon } from "../../Icon";
import { useAdmin } from "../../server/admin";
import { Confirm } from "../../server/kit";
import { Dialog, Empty, Field, Segmented, Skeleton, SwitchRow } from "../../ui";
import { usePrefs, useTree, type Here, type Source } from "./api";
import { CommitPanel } from "./CommitPanel";
import { Drawing } from "./Drawing";
import { sizeOf } from "./look";
import { build, WORK, type TreeFilter } from "./model";

const Rivers = lazy(() => import("./Rivers"));

/**
 * The commit tree of a repository, whole: `<Tree source={{ kind: "github", name: "owner/name" }} />`.
 * `here` brings what only a repository of the server can do. `start`: a commit to open first.
 */
export function Tree({ source, here, start }: { source: Source; here?: Here; start?: string | null }) {
  const t = useT();
  const admin = useAdmin();
  const [prefs, setPrefs] = usePrefs();
  const [view, setView] = useState<"tree" | "rivers">("tree");
  const [branch, setBranch] = useState<string | null>(null);
  const [author, setAuthor] = useState<string | null>(null);
  const [path, setPath] = useState("");
  const [words, setWords] = useState("");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(start || null);
  const [asking, setAsking] = useState<{ title: string; lead: string; run: () => void } | null>(null);
  const tree = useTree(source, { order: prefs.topo ? "topo" : "date", path });
  const { data, loadMore } = tree;
  const thumb = useMedia("(pointer: coarse), (max-width: 640px)");
  const wide = useMedia("(min-width: 1180px)");
  const size = sizeOf(prefs.dense, thumb);

  const dirty = path ? 0 : (here?.dirty ?? 0);
  const who = data && author !== null ? data.authors.indexOf(author) : null;
  const filter: TreeFilter = useMemo(() => ({ branch, author: who, remotes: prefs.remotes, line: prefs.line }), [branch, who, prefs.remotes, prefs.line]);
  const model = useMemo(() => (data ? build(data, filter, dirty) : null), [data, filter, dirty]);

  /* What stays at the top of the page while it scrolls. */
  const bar = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState({ page: 0, all: 0 });
  useLayoutEffect(() => {
    const fit = () => {
      const page = document.querySelector<HTMLElement>(".topbar")?.offsetHeight ?? 0;
      setOver({ page, all: page + (bar.current?.offsetHeight ?? 0) });
    };
    fit();
    const o = new ResizeObserver(fit);
    if (bar.current) o.observe(bar.current);
    return () => o.disconnect();
  }, [data === undefined, view, open]);

  /* Search: every commit is looked at, so the rest is loaded behind. */
  const looked = useMemo(() => words.trim().toLowerCase().split(/\s+/).filter(Boolean), [words]);
  const found = useMemo(() => {
    if (!model || !data || !looked.length) return null;
    const hit = new Uint8Array(model.list.length);
    const rows: number[] = [];
    model.list.forEach((c, r) => {
      const all = `${c.s} ${data.authors[c.a] ?? ""} ${c.h} ${(model.labels.get(c.h) ?? []).map((l) => l.name).join(" ")}`.toLowerCase();
      if (looked.every((w) => all.includes(w) || (w.length > 6 && w.startsWith(c.h)))) ((hit[r] = 1), rows.push(r));
    });
    return { hit, rows };
  }, [model, data, looked]);
  const whole = looked.length > 0 || branch !== null || author !== null || !prefs.remotes;
  useEffect(() => {
    if (whole && data?.next) void loadMore();
  }, [whole, data, loadMore]);

  const box = useRef<HTMLDivElement>(null);
  const scrollTo = useCallback(
    (row: number) => {
      const el = box.current?.querySelector('[role="listbox"]');
      if (!el) return;
      const top = el.getBoundingClientRect().top + row * size.H;
      if (top < over.all + size.H || top > innerHeight - size.H * 3) scrollBy({ top: top - innerHeight * 0.4 });
    },
    [size.H, over.all],
  );
  const reset = () => (setBranch(null), setAuthor(null), setPath(""), setPrefs({ line: false, remotes: true }));
  const wanted = useRef<string | null>(start || null);
  const jump = (h: string) => {
    setSelected(h);
    setView("tree");
    wanted.current = h;
    if (model && !model.at.has(h)) {
      // Hidden by a filter: everything comes back.
      if (data!.commits.some((c) => c.h === h)) reset();
      else void loadMore();
    }
  };
  // Runs after each drawing: the commit asked for may only be there now.
  useEffect(() => {
    const h = wanted.current;
    if (!h || !model || view !== "tree") return;
    const r = model.at.get(h) ?? model.list.findIndex((c) => c.h.startsWith(h) || h.startsWith(c.h));
    if (r < 0) return void (data?.next ? loadMore() : (wanted.current = null));
    wanted.current = null;
    if (model.list[r]!.h !== h) setSelected(model.list[r]!.h);
    scrollTo(r);
  });
  const step = (by: 1 | -1) => {
    if (!model || !found?.rows.length) return;
    const now = selected === null ? -1 : (model.at.get(selected) ?? -1);
    const next = by > 0 ? (found.rows.find((r) => r > now) ?? found.rows[0]!) : ([...found.rows].reverse().find((r) => r < now) ?? found.rows[found.rows.length - 1]!);
    setSelected(model.list[next]!.h);
    scrollTo(next);
  };

  if (!data) return tree.isError ? <p className="py-6 text-[15px] text-ivory-300">{(tree.error as Error).message}</p> : <Loading far={source.kind !== "local"} />;
  if (!data.commits.length && !path) return <Empty title={t("tree.none")}>{t("tree.noneLead")}</Empty>;
  const m = model!;
  const row = selected === null ? -1 : (m.at.get(selected) ?? -1);

  /* ── What can be done from a commit ── */

  const menu = (r: number): MenuEntry[] => {
    const c = m.list[r];
    if (!c) return [];
    const off = !admin.open;
    const now = data.head?.branch;
    const act = here?.act;
    const labels = m.labels.get(c.h) ?? [];
    const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => toast(t("forge.copied")));
    const name = async (title: string) => (await askText({ title, value: "" }))?.trim();
    if (c.h === WORK) return [{ label: t("tree.workGo"), icon: "file", run: here?.onWork }, { label: t("tree.setAside"), disabled: off, run: () => void askText({ title: t("forge.git.stashName"), value: "" }).then((x) => x !== null && act?.({ action: "stash", message: x })) }];
    const stash = data.stashes.find((s) => s.h === c.h);
    if (stash)
      return [
        { label: t("forge.git.takeBack"), disabled: off, run: () => act?.({ action: "stash-pop", stash: stash.ref, hash: stash.hash }) },
        { label: t("forge.git.applyKeep"), disabled: off, run: () => act?.({ action: "stash-apply", stash: stash.ref, hash: stash.hash }) },
        { label: t("common.delete"), icon: "trash", danger: true, disabled: off, run: () => setAsking({ title: t("common.delete"), lead: t("forge.git.dropStash"), run: () => act?.({ action: "stash-drop", stash: stash.ref, hash: stash.hash }) }) },
      ];
    const others = labels.filter((l) => !l.current && l.kind !== "tag" && l.kind !== "head");
    const author = data.authors[c.a]!;
    return [
      ...(act
        ? [
            ...others.map((l) => ({ label: t(l.kind === "remote" ? "tree.track" : "tree.open", { name: l.name }), icon: "branch" as const, disabled: off, run: () => act(l.kind === "remote" ? { action: "track", name: l.name } : { action: "checkout", ref: l.name }) })),
            ...(now ? others.map((l) => ({ label: t("tree.mergeRef", { name: l.name, branch: now }), disabled: off, run: () => act({ action: "merge", name: l.name }) })) : []),
            ...(now ? others.map((l) => ({ label: t("tree.rebase", { name: l.name, branch: now }), disabled: off, run: () => setAsking({ title: t("tree.rebase", { name: l.name, branch: now }), lead: t("tree.rebaseLead", { name: l.name, branch: now }), run: () => act({ action: "rebase", name: l.name }) }) })) : []),
            ...(here?.onPull ? labels.filter((l) => l.kind === "branch" && l.both && l.name !== data.main).map((l) => ({ label: t("tree.pullFrom", { name: l.name }), disabled: off, run: () => here.onPull!(l.name) })) : []),
            others.length > 0 && ("sep" as const),
            { label: t("forge.git.branchHere"), icon: "branch" as const, disabled: off, run: () => void name(t("forge.git.branchHere")).then((n) => n && act({ action: "branch", name: n, from: c.h })) },
            { label: t("forge.git.tagHere"), disabled: off, run: () => void name(t("forge.git.tagHere")).then((n) => n && act({ action: "tag", name: n, hash: c.h })) },
            data.head?.h !== c.h && { label: t("forge.git.cherryPick"), disabled: off, run: () => act({ action: "cherry-pick", hash: c.h }) },
            { label: t("forge.git.revert"), disabled: off, run: () => act({ action: "revert", hash: c.h }) },
            data.head?.h !== c.h && { label: t("tree.detach"), disabled: off, run: () => setAsking({ title: t("tree.detach"), lead: t("tree.detachLead"), run: () => act({ action: "detach", hash: c.h }) }) },
            "sep" as const,
          ]
        : []),
      ...labels.filter((l) => l.kind !== "head" && l.name !== branch).map((l) => ({ label: t("tree.only", { name: l.name }), run: () => setBranch(l.name) })),
      data.authors.length > 1 && { label: t("tree.onlyAuthor", { name: author }), run: () => setAuthor(author) },
      { label: t("forge.git.copyHash"), run: () => copy(c.h) },
      source.web && { label: t("tree.web"), icon: "external", run: () => window.open(source.web!(c.h), "_blank", "noopener") },
    ];
  };

  const filters = [branch !== null, author !== null, Boolean(path), prefs.line, !prefs.remotes].filter(Boolean).length;
  const panel = row >= 0 && <CommitPanel key={selected!} source={source} data={data} model={m} row={row} here={here} menu={menu(row)} onJump={jump} />;
  const count = data.refs.filter((r) => r.kind === "branch").length + new Set(data.refs.filter((r) => r.kind === "remote" && !data.refs.some((b) => b.kind === "branch" && r.name.endsWith(`/${b.name}`))).map((r) => r.name)).size;
  return (
    <div ref={box}>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Segmented
          label={t("tree.tab")}
          value={view}
          onChange={setView}
          options={[
            ["tree", t("tree.view.tree")],
            ["rivers", t("tree.view.rivers")],
          ]}
        />
        <p className="text-sm text-ivory-400">{filters || path ? t("tree.countPart", { n: m.list.length - Number(m.at.has(WORK)) }) : t("tree.count", { n: data.total, b: count })}</p>
      </div>

      {view === "rivers" ? (
        <Suspense fallback={<Skeleton className="h-96" />}>
          <Rivers data={data} onOpen={jump} loading={tree.more} onMore={() => void loadMore()} />
        </Suspense>
      ) : (
        <>
          <div ref={bar} className="sticky z-[6] -mx-2 bg-ink-950 px-2 py-2" style={{ top: over.page }}>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="field min-w-0 flex-1 basis-40 lg:max-w-sm"
                type="search"
                aria-label={t("tree.search")}
                placeholder={thumb ? t("tree.search") : t("tree.searchHint")}
                value={words}
                onChange={(e) => setWords(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), step(e.shiftKey ? -1 : 1))}
              />
              {found && (
                <span className="flex items-center gap-1 text-[13px] text-ivory-300" role="status">
                  <span className="px-1 tabular-nums">{found.rows.length ? t("tree.found", { i: found.rows.indexOf(row) + 1 || "–", n: found.rows.length }) : tree.more ? t("tree.more") : t("tree.notFound")}</span>
                  {([-1, 1] as const).map((by) => (
                    <button key={by} className="pill-ghost size-10 px-0" aria-label={t(by < 0 ? "tree.prev" : "tree.next")} disabled={!found.rows.length} onClick={() => step(by)}>
                      <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d={by < 0 ? "M3.5 10 8 5.5l4.5 4.5" : "M3.5 6 8 10.5 12.5 6"} />
                      </svg>
                    </button>
                  ))}
                </span>
              )}
              <button className={filters ? "pill-red" : "pill-line"} aria-expanded={open} onClick={() => setOpen(!open)}>
                {filters ? t("tree.filtersOn", { n: filters }) : t("tree.filters")}
              </button>
              {data.head && (
                <button className="pill-ghost size-10 px-0 lg:ml-auto" aria-label={t("tree.toHead")} title={t("tree.toHead")} onClick={() => jump(m.at.has(WORK) ? WORK : data.head!.h)}>
                  <Icon name="target" className="size-[18px]" />
                </button>
              )}
            </div>
            {open && !thumb && <Filters data={data} branch={branch} author={author} path={path} prefs={prefs} onBranch={setBranch} onAuthor={setAuthor} onPath={setPath} onPrefs={setPrefs} onReset={filters ? reset : null} />}
          </div>
          {open && thumb && (
            <Dialog title={t("tree.filters")} onClose={() => setOpen(false)}>
              <Filters data={data} branch={branch} author={author} path={path} prefs={prefs} onBranch={setBranch} onAuthor={setAuthor} onPath={setPath} onPrefs={setPrefs} onReset={filters ? reset : null} />
            </Dialog>
          )}
          <div className={panel && wide ? "grid grid-cols-[minmax(0,1fr)_23rem] gap-x-8" : ""}>
            <div className="min-w-0">
              {m.list.length ? (
                <Drawing
                  data={data}
                  model={m}
                  size={size}
                  thumb={thumb}
                  over={over.all}
                  selected={selected}
                  onSelect={setSelected}
                  found={found?.hit ?? null}
                  words={looked}
                  lanes={prefs.lanes}
                  onLanes={(w) => setPrefs({ lanes: w })}
                  menu={menu}
                  onEnd={() => void loadMore()}
                  ruler={!thumb}
                  tight={Boolean(panel) && wide}
                  label={t("tree.label", { name: source.name })}
                />
              ) : tree.more ? (
                <Skeleton className="h-60" />
              ) : (
                <Empty>{t("tree.noneFilter")}</Empty>
              )}
              <p className="py-4 text-center text-[13px] text-ivory-500">{data.next ? t("tree.more") : m.list.length > 40 ? t("tree.start") : ""}</p>
            </div>
            {panel && wide && (
              <aside className="min-w-0">
                <div className="scrollbar-thin panel sticky overflow-y-auto p-5" style={{ top: over.all + 8, maxHeight: `calc(100dvh - ${over.all + 24}px)` }}>
                  {panel}
                </div>
              </aside>
            )}
          </div>
          {panel && !wide && (
            <Dialog title={selected === WORK ? t("tree.work") : (row >= 0 && fmtAgo(new Date(m.list[row]!.t * 1000).toISOString())) || ""} onClose={() => setSelected(null)}>
              {panel}
            </Dialog>
          )}
        </>
      )}
      {asking && (
        <Confirm title={asking.title} action={asking.title} onYes={asking.run} onClose={() => setAsking(null)}>
          <p>{asking.lead}</p>
        </Confirm>
      )}
    </div>
  );
}

function Loading({ far }: { far: boolean }) {
  const t = useT();
  return (
    <div role="status">
      <p className="mb-3 text-sm text-ivory-400">{t(far ? "tree.loadingFar" : "tree.loading")}</p>
      <Skeleton className="h-96" />
    </div>
  );
}

function useMedia(query: string) {
  const [v, set] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const q = matchMedia(query);
    const on = () => set(q.matches);
    on();
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, [query]);
  return v;
}

interface FiltersProps {
  data: GitTreePage;
  branch: string | null;
  author: string | null;
  path: string;
  prefs: ReturnType<typeof usePrefs>[0];
  onBranch: (v: string | null) => void;
  onAuthor: (v: string | null) => void;
  onPath: (v: string) => void;
  onPrefs: ReturnType<typeof usePrefs>[1];
  onReset: (() => void) | null;
}
function Filters({ data, branch, author, path, prefs, onBranch, onAuthor, onPath, onPrefs, onReset }: FiltersProps) {
  const t = useT();
  const [file, setFile] = useState(path);
  useEffect(() => setFile(path), [path]);
  const groups = (
    [
      ["branch", "tree.group.branch"],
      ["remote", "tree.group.far"],
      ["tag", "tree.group.tag"],
    ] as const
  ).map(([kind, label]) => [t(label), data.refs.filter((r) => r.kind === kind)] as const);
  const put = () => onPath(file.trim().replace(/^\/+|\/+$/g, ""));
  const field = (label: string, el: ReactNode) => <Field label={label}>{el}</Field>;
  return (
    <div className="grid gap-x-8 gap-y-3 pb-2 pt-3 md:grid-cols-3">
      {field(
        t("tree.branch"),
        <select className="field" value={branch ?? ""} onChange={(e) => onBranch(e.target.value || null)}>
          <option value="">{t("tree.allBranches")}</option>
          {groups.map(
            ([label, refs]) =>
              refs.length > 0 && (
                <optgroup key={label} label={label}>
                  {refs.map((r) => (
                    <option key={r.name}>{r.name}</option>
                  ))}
                </optgroup>
              ),
          )}
        </select>,
      )}
      {field(
        t("tree.author"),
        <select className="field" value={author ?? ""} onChange={(e) => onAuthor(e.target.value || null)}>
          <option value="">{t("tree.allAuthors")}</option>
          {[...data.authors].sort((a, b) => a.localeCompare(b)).map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>,
      )}
      {field(
        t("tree.path"),
        <input className="field" value={file} placeholder={t("tree.pathHint")} spellCheck={false} autoCapitalize="off" onChange={(e) => setFile(e.target.value)} onBlur={put} onKeyDown={(e) => e.key === "Enter" && put()} />,
      )}
      <div>
        <SwitchRow label={t("tree.dense")} checked={prefs.dense} onChange={(dense) => onPrefs({ dense })} />
        <SwitchRow label={t("tree.remotes")} hint={t("tree.remotesHint")} checked={prefs.remotes} onChange={(remotes) => onPrefs({ remotes })} />
      </div>
      <SwitchRow label={t("tree.line")} hint={t("tree.lineHint")} checked={prefs.line} onChange={(line) => onPrefs({ line })} />
      <div>
        <SwitchRow label={t("tree.topo")} hint={t("tree.topoHint")} checked={prefs.topo} onChange={(topo) => onPrefs({ topo })} />
        {onReset && (
          <button className="link mt-1 min-h-10" onClick={onReset}>
            {t("tree.reset")}
          </button>
        )}
      </div>
    </div>
  );
}

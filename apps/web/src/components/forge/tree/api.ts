import type { GitTreeAnswer, GitTreeKind, GitTreePage } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../../lib/api";
import type { GitAct } from "../GitMore";

/** Where the history comes from: a folder of the server, a GitHub or a Forgejo repository. */
export interface Source {
  kind: GitTreeKind;
  /** "nocturne", or "owner/name". */
  name: string;
  /** The page of a commit there, when there is one. */
  web?: (hash: string) => string;
}
/** What only a repository of the server has. */
export interface Here {
  /** Files not committed yet. */
  dirty: number;
  act: GitAct;
  /** Opens the changes. */
  onWork: () => void;
  /** Starts a pull request from a branch. */
  onPull: ((branch: string) => void) | null;
}

const url = (s: Source, what: string, q: Record<string, string | undefined>) => {
  const p = new URLSearchParams({ kind: s.kind, name: s.name });
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  return `/api/forge/tree${what}?${p.toString()}`;
};
export const treeUrl = url;

/** The history, its first page then the others on demand. When nothing moved, nothing is drawn again. */
export function useTree(s: Source, o: { order: "date" | "topo"; path: string }) {
  const qc = useQueryClient();
  const queryKey = ["git", "tree", s.kind, s.name, o.order, o.path];
  const page = (key: string | undefined, skip: number) => api<GitTreeAnswer>(url(s, "", { order: o.order, path: o.path, key, skip: skip ? String(skip) : undefined }));
  const q = useQuery({
    queryKey,
    queryFn: async () => {
      const old = qc.getQueryData<GitTreePage>(queryKey);
      const r = await page(old?.key, 0);
      if ("same" in r) return old!;
      let now = r as GitTreePage;
      // As far down as before: the page does not shrink under the reader.
      while (old && now.next && now.commits.length < old.commits.length) {
        const more = await page(now.key, now.next);
        if (!("commits" in more)) break;
        now = join(now, more);
      }
      return now;
    },
    staleTime: s.kind === "local" ? 15_000 : 120_000,
    retry: false,
  });
  const loading = useRef(false);
  const [more, setMore] = useState(false);
  const data = q.data;
  const latest = useRef({ page, queryKey });
  latest.current = { page, queryKey };
  const loadMore = useCallback(async () => {
    const at = latest.current;
    const now = qc.getQueryData<GitTreePage>(at.queryKey);
    if (!now?.next || loading.current) return;
    loading.current = true;
    setMore(true);
    try {
      const r = await at.page(now.key, now.next);
      if ("commits" in r) qc.setQueryData<GitTreePage>(at.queryKey, (d) => (d && d.key === r.key && d.next === now.next ? join(d, r) : d));
      else void qc.invalidateQueries({ queryKey: at.queryKey });
    } catch {
      // Asked again by the next scroll.
    } finally {
      loading.current = false;
      setMore(false);
    }
  }, [qc]);
  return { data, error: q.error, isError: q.isError && !data, refetch: q.refetch, loadMore, more };
}
/** The authors of a page are numbered from zero again. */
function join(a: GitTreePage, b: GitTreePage): GitTreePage {
  const authors = [...a.authors];
  const to = b.authors.map((n) => {
    const i = authors.indexOf(n);
    return i >= 0 ? i : authors.push(n) - 1;
  });
  return { ...a, authors, commits: [...a.commits, ...b.commits.map((c) => ({ ...c, a: to[c.a]! }))], next: b.next };
}

export interface TreePrefs {
  dense: boolean;
  /** Branches that only exist on the remote. */
  remotes: boolean;
  topo: boolean;
  /** By first parents only: merges stay, what they took in goes. */
  line: boolean;
  /** Width given to the lanes, when it was dragged. */
  lanes: number | null;
}
const KEY = "nocturne.tree";
export function usePrefs() {
  const [v, set] = useState<TreePrefs>(() => {
    const none: TreePrefs = { dense: false, remotes: true, topo: false, line: false, lanes: null };
    try {
      return { ...none, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<TreePrefs>) };
    } catch {
      return none;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      /* kept for this visit only */
    }
  }, [v]);
  return [v, useCallback((x: Partial<TreePrefs>) => set((p) => ({ ...p, ...x })), [])] as const;
}

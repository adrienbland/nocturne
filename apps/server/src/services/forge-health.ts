import type { ForgeBranch, ForgeCommit, ForgeContainer, ForgeHealth, ForgeInsight, ForgeOutdated, ForgeRepo, ForgeTask } from "@nocturne/shared";

/** What deserves a look on a project, and how long was spent on it: pure, from facts already gathered. */

const DAY = 86_400_000;
export const STALE_DAYS = 30;

export function health(
  o: { repo: ForgeRepo | null; branches: ForgeBranch[]; containers: ForgeContainer[]; tasks: ForgeTask[]; insight: ForgeInsight | null; outdated: ForgeOutdated | null },
  today: string,
  now = Date.now(),
): ForgeHealth[] {
  const { repo } = o;
  if (!repo) return [{ id: "gone", tone: "bad", n: 1, names: [] }];
  const out: ForgeHealth[] = [];
  const add = (id: ForgeHealth["id"], tone: ForgeHealth["tone"], n: number, names: string[] = []) => n > 0 && out.push({ id, tone, n, names: names.slice(0, 3) });
  const down = o.containers.filter((c) => c.state !== "running");
  add("down", "bad", down.length, down.map((c) => c.name));
  const late = o.tasks.filter((t) => !t.done && t.due && t.due < today);
  add("late", "bad", late.length, late.map((t) => t.title));
  add("dirty", "warn", repo.dirty);
  add("unpushed", "warn", repo.ahead);
  add("behind", "warn", repo.behind);
  add("noRemote", "warn", repo.last && !repo.hasRemote ? 1 : 0);
  const side = o.branches.filter((b) => !b.main);
  const old = side.filter((b) => b.ahead > 0 && now - Date.parse(b.date) > STALE_DAYS * DAY);
  add("stale", "warn", old.length, old.map((b) => b.branch));
  // Everything they hold is already in the main branch.
  const merged = repo.main ? side.filter((b) => b.ahead === 0 && b.branch !== repo.branch) : [];
  add("merged", "note", merged.length, merged.map((b) => b.branch));
  add("stash", "note", o.insight?.stashes ?? 0);
  add("outdated", "note", o.outdated?.items.length ?? 0, o.outdated?.items.filter((i) => major(i.current) !== major(i.latest)).map((i) => i.name));
  add("noReadme", "note", o.insight && repo.last && !o.insight.readme ? 1 : 0);
  return out;
}
const major = (v: string | null) => v?.replace(/^\D*/, "").split(".")[0] ?? "";

/** Commits less than this apart belong to the same sitting; the first of a sitting took a while too. */
const GAP_MIN = 90;
const FIRST_MIN = 25;
export function minutesFromCommits(commits: Pick<ForgeCommit, "date">[], since: number): number {
  const at = commits.map((c) => Date.parse(c.date)).filter((t) => t >= since).sort((a, b) => a - b);
  return Math.round(at.reduce((sum, t, i) => sum + (i && t - at[i - 1]! <= GAP_MIN * 60_000 ? (t - at[i - 1]!) / 60_000 : FIRST_MIN), 0));
}

/** "feat/*, !feat/draft-*": whether a branch builds by itself. Without any pattern: every branch but the main one. */
export function branchMatches(pattern: string | undefined, branch: string, main: string | null): boolean {
  const all = (pattern ?? "").split(/[\s,]+/).filter(Boolean);
  const is = (p: string) => new RegExp(`^${p.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`).test(branch);
  const no = all.filter((p) => p.startsWith("!")).map((p) => p.slice(1));
  const yes = all.filter((p) => !p.startsWith("!"));
  if (no.some(is)) return false;
  return yes.length ? yes.some(is) : branch !== main;
}

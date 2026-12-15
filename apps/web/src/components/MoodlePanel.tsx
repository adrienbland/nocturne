import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTimetable } from "../lib/school";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";
import { fmtAgo } from "../lib/date";
import { toast } from "../lib/menu";
import { sizeLabel } from "./Library";
import { Sheet } from "./Overlay";
import { SectionTitle } from "./ui";

interface MoodleStatus {
  configured: boolean;
  url: string | null;
  connected: boolean;
  user: string | null;
  site: string | null;
  lastRun: string | null;
  lastResult: {
    files: number;
    pages: number;
    links: number;
    deadlines: number;
    folders: number;
    skipped: number;
    errors: string[];
  } | null;
  lastError: string | null;
  launchUrl: string | null;
  keysUrl: string | null;
  schoolAccount: string | null;
}
interface PlanItem {
  kind: "file" | "page" | "link" | "assign" | "summary";
  name: string;
  size?: number;
}
interface Plan {
  site: string;
  available: { id: number; name: string }[];
  courses: {
    id: number;
    name: string;
    group: number | null;
    sections: number;
  }[];
  sections: {
    course: string;
    section: string;
    unitLabel: string | null;
    folder: string | null;
    items: PlanItem[];
    skipped: boolean;
  }[];
  totals: {
    files: number;
    bytes: number;
    pages: number;
    links: number;
    assignments: number;
    newFolders: number;
    skippedSections: number;
  };
}

const err = (e: unknown, fallback: string) => (e instanceof ApiError && e.status !== 0 ? e.message : fallback);

/** Settings: connect Moodle with a token, see what it holds, sync (also runs every morning). */
export function MoodlePanel() {
  const t = useT();
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ["moodle"],
    queryFn: () => api<MoodleStatus>("/api/moodle/status"),
  });
  const [token, setToken] = useState("");
  const [login, setLogin] = useState({ username: "", password: "" });
  const [busy, setBusy] = useState<"connect" | "sync" | "plan" | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const s = status.data;
  if (!s) return null;

  const run = async (kind: typeof busy, fn: () => Promise<void>) => {
    setFailure(null);
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      const msg = err(e, t("common.error"));
      setFailure(msg);
      toast(msg, { tone: "err", ms: 8000 });
    } finally {
      setBusy(null);
      void qc.invalidateQueries({ queryKey: ["moodle"] });
    }
  };
  const connect = () =>
    run("connect", async () => {
      const r = token.trim()
        ? await api<{ user: string }>("/api/moodle/token", { body: { token } })
        : await api<{ user: string }>("/api/moodle/school", { body: login });
      setToken("");
      setLogin({ username: "", password: "" });
      toast(t("moodle.connected", { user: r.user }));
    });
  const sync = () =>
    run("sync", async () => {
      const r = await api<NonNullable<MoodleStatus["lastResult"]>>("/api/moodle/sync", { method: "POST" });
      toast(
        t("moodle.synced", {
          files: r.files,
          pages: r.pages,
          links: r.links,
          deadlines: r.deadlines,
          folders: r.folders,
        }),
        { ms: 8000 },
      );
      void qc.invalidateQueries();
    });
  const preview = () => run("plan", async () => setPlan(await api<Plan>("/api/moodle/preview")));

  return (
    <section>
      <SectionTitle>Moodle</SectionTitle>
      {!s.configured ? (
        <p className="text-sm leading-relaxed text-ivory-400">{t("moodle.notConfigured")}</p>
      ) : !s.connected ? (
        <div className="space-y-4 text-sm leading-relaxed text-ivory-300">
          <p>{t("moodle.intro")}</p>
          <form
            className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              void connect();
            }}
          >
            <input
              className="field"
              value={login.username}
              onChange={(e) => setLogin({ ...login, username: e.target.value })}
              placeholder={t("moodle.username")}
              aria-label={t("moodle.username")}
              autoComplete="username"
            />
            <input
              className="field"
              type="password"
              value={login.password}
              onChange={(e) => setLogin({ ...login, password: e.target.value })}
              placeholder={t("moodle.password")}
              aria-label={t("moodle.password")}
              autoComplete="current-password"
            />
            <button className="pill-red" disabled={!login.username || !login.password || busy !== null}>
              {busy === "connect" ? t("common.loading") : t("moodle.connect")}
            </button>
          </form>
          {failure && (
            <p role="alert" className="rounded-md border border-crimson-500/40 bg-crimson-500/10 px-3 py-2 text-sm text-crimson-200">
              {failure}
            </p>
          )}
          <p className="text-xs text-ivory-500">{t("moodle.passwordNote")}</p>
          <details className="text-ivory-500">
            <summary className="cursor-pointer text-ivory-400">{t("moodle.altTitle")}</summary>
            <p className="mt-2">
              {t("moodle.alt")}{" "}
              <a className="text-crimson-300 underline-offset-2 hover:underline" href={s.launchUrl!} target="_blank" rel="noopener">
                {t("moodle.altLink")}
              </a>
            </p>
            <form
              className="mt-2 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void connect();
              }}
            >
              <input
                className="field min-w-0 flex-1"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={t("moodle.placeholder")}
                aria-label={t("moodle.placeholder")}
                autoComplete="off"
                spellCheck={false}
              />
              <button className="pill-red" disabled={token.trim().length < 10 || busy !== null}>
                {busy === "connect" ? t("common.loading") : t("moodle.connect")}
              </button>
            </form>
          </details>
        </div>
      ) : (
        <div className="space-y-3 text-sm">
          <p className="text-ivory-300">
            {t("moodle.as", { user: s.user ?? "", site: s.site ?? "" })}
            {s.lastRun && <span className="text-ivory-500"> · {t("moodle.lastRun", { ago: fmtAgo(s.lastRun) })}</span>}
            {s.schoolAccount && <span className="block text-xs text-ivory-500">{t("moodle.viaSchool", { user: s.schoolAccount })}</span>}
          </p>
          {s.lastError === "token" && <p className="text-crimson-300">{t("moodle.tokenExpired")}</p>}
          {s.lastResult && (
            <p className="num text-xs text-ivory-500">
              {t("moodle.synced", {
                files: s.lastResult.files,
                pages: s.lastResult.pages,
                links: s.lastResult.links,
                deadlines: s.lastResult.deadlines,
                folders: s.lastResult.folders,
              })}
              {s.lastResult.errors.length > 0 && ` · ${t("moodle.errors", { n: s.lastResult.errors.length })}`}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="pill-line" onClick={() => void preview()} disabled={busy !== null}>
              {busy === "plan" ? t("common.loading") : t("moodle.preview")}
            </button>
            <button className="pill-red" onClick={() => void sync()} disabled={busy !== null}>
              {busy === "sync" ? t("moodle.syncing") : t("moodle.sync")}
            </button>
            <button
              className="pill-ghost text-ivory-400"
              onClick={() => void run(null, async () => void (await api("/api/moodle/token", { method: "DELETE" })))}
            >
              {t("moodle.disconnect")}
            </button>
          </div>
          <TimetableStatus />
          <p className="text-xs text-ivory-600">{t("moodle.daily")}</p>
        </div>
      )}
      {plan && <PlanSheet plan={plan} onClose={() => setPlan(null)} onSync={() => (setPlan(null), void sync())} />}
    </section>
  );
}

function PlanSheet({ plan: first, onClose, onSync }: { plan: Plan; onClose: () => void; onSync: () => void }) {
  const t = useT();
  const [plan, setPlan] = useState(first);
  const [saving, setSaving] = useState(false);
  /** A course's block, or left out / added: saved, then the preview is read again. */
  const choose = async (id: number, choice: { group?: number | null; skip?: boolean; include?: boolean }) => {
    setSaving(true);
    try {
      await api("/api/moodle/courses", { body: { id, ...choice } });
      setPlan(await api<Plan>("/api/moodle/preview"));
    } catch (e) {
      toast(err(e, t("common.error")), { tone: "err" });
    } finally {
      setSaving(false);
    }
  };
  const k = plan.totals;
  const count = (items: PlanItem[], kind: PlanItem["kind"][]) => items.filter((i) => kind.includes(i.kind)).length;
  return (
    <Sheet title={t("moodle.planTitle", { site: plan.site })} onClose={onClose} wide>
      <p className="mb-4 text-sm leading-relaxed text-ivory-300">
        {t("moodle.planTotals", {
          files: k.files,
          size: sizeLabel(k.bytes),
          pages: k.pages,
          links: k.links,
          assign: k.assignments,
          folders: k.newFolders,
        })}
        {k.skippedSections > 0 && <span className="text-ivory-500"> {t("moodle.planSkipped", { n: k.skippedSections })}</span>}
      </p>
      <div className="scrollbar-thin -mx-1 max-h-[55vh] overflow-y-auto px-1">
        {plan.courses.map((c) => (
          <div key={c.id} className="mb-5">
            <div className="mb-1.5 flex items-center gap-2">
              <h3 className="min-w-0 flex-1 truncate text-xs font-medium text-ivory-400" title={c.name}>
                {c.name}
              </h3>
              <select
                className="field h-8 w-auto py-0 text-xs"
                disabled={saving}
                value={c.group === null ? "none" : String(c.group)}
                aria-label={t("moodle.blockOf", { name: c.name })}
                onChange={(e) => {
                  const v = e.target.value;
                  void choose(c.id, v === "skip" ? { skip: true } : { group: v === "none" ? null : Number(v), skip: false });
                }}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    Bloc {n}
                  </option>
                ))}
                <option value="none">{t("moodle.noGroup")}</option>
                <option value="skip">{t("moodle.skipCourse")}</option>
              </select>
            </div>
            <ul className="divide-y divide-ink-800 border-y border-ink-800">
              {plan.sections
                .filter((s) => s.course === c.name && s.items.length)
                .map((s, i) => (
                  <li key={i} className={`flex items-center gap-3 py-2 text-sm ${s.skipped ? "text-ivory-500" : "text-ivory-100"}`}>
                    <span className={`w-20 shrink-0 text-xs ${s.skipped ? "text-ivory-600" : "text-crimson-300"}`}>{s.unitLabel ?? t("moodle.ignored")}</span>
                    <span className="min-w-0 flex-1 truncate" title={s.folder ?? undefined}>
                      {s.section || "—"}
                    </span>
                    <span className="num shrink-0 text-[11px] text-ivory-500">
                      {[
                        [count(s.items, ["file"]), "f"],
                        [count(s.items, ["page", "summary"]), "p"],
                        [count(s.items, ["link"]), "l"],
                        [count(s.items, ["assign"]), "d"],
                      ]
                        .filter(([n]) => n)
                        .map(([n, x]) => t(`moodle.short.${x}` as never, { n }))
                        .join(" · ")}
                    </span>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      {plan.available.length > 0 && (
        <select
          className="field mt-3 h-9 text-sm"
          value=""
          disabled={saving}
          aria-label={t("moodle.addCourse")}
          onChange={(e) => e.target.value && void choose(Number(e.target.value), { include: true, skip: false })}
        >
          <option value="">{t("moodle.addCourse")}</option>
          {plan.available.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button className="pill-ghost" onClick={onClose}>
          {t("common.close")}
        </button>
        <button className="pill-red" onClick={onSync}>
          {t("moodle.sync")}
        </button>
      </div>
    </Sheet>
  );
}

function TimetableStatus() {
  const t = useT();
  const qc = useQueryClient();
  const { data } = useTimetable();
  const [busy, setBusy] = useState(false);
  if (!data?.available) return null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ivory-500">
      <span>
        {t("tt.title")} :{" "}
        {data.lastError ? (
          <span className="text-crimson-300">{data.lastError}</span>
        ) : data.lastRun ? (
          t("tt.updated", { ago: fmtAgo(data.lastRun) })
        ) : (
          t("tt.never")
        )}
      </span>
      <button
        className="text-ivory-300 underline-offset-4 hover:underline disabled:opacity-50"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void api<{ total: number }>("/api/timetable/sync", { method: "POST" })
            .then(
              (r) => toast(t("tt.synced", { n: r.total })),
              (e) => toast(err(e, t("common.error")), { tone: "err" }),
            )
            .finally(() => (setBusy(false), void qc.invalidateQueries({ queryKey: ["timetable"] }), void qc.invalidateQueries({ queryKey: ["activity"] })));
        }}
      >
        {busy ? t("moodle.syncing") : t("tt.sync")}
      </button>
    </p>
  );
}

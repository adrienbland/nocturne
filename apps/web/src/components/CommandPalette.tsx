import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useT } from "../i18n";
import { getPrefs, setPrefs } from "../lib/prefs";
import { actions, uploadFiles, useAction, useContracts, useDeadlines, useExams, useLibrary } from "../lib/queries";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { copyText, toast } from "../lib/menu";
import { pickFiles } from "./LibraryMenus";
import { setUi, useUi } from "../lib/ui";
import { Icon, type IconName } from "./Icon";
import { SETTINGS, SPACES } from "./nav";

interface Cmd {
  id: string;
  label: string;
  group: "nav" | "actions";
  icon: IconName;
  hint?: string;
  run: () => void;
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Ctrl+K: jump anywhere, create a contract from what you typed, start a timer, open drawers. */
export function CommandPalette() {
  const ui = useUi();
  const t = useT();
  const [, navigate] = useLocation();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const create = useAction(actions.createContract);
  const { data: contracts } = useContracts();
  const library = useLibrary().data;
  const exams = useExams().data;
  const deadlines = useDeadlines().data;
  const qc = useQueryClient();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setUi({ palette: !ui.palette });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ui.palette]);

  useEffect(() => {
    if (ui.palette) {
      setQ("");
      setSel(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [ui.palette]);

  const close = () => setUi({ palette: false });

  const cmds = useMemo<Cmd[]>(() => {
    const go = (path: string) => () => {
      navigate(path);
      close();
    };
    const base: Cmd[] = [
      ...SPACES.flatMap((s) => s.items.map((n) => ({ ...n, space: t(s.label) }))).concat({ ...SETTINGS, space: "" }).map((n) => ({ id: n.path, label: t(n.label), hint: n.space, group: "nav" as const, icon: n.icon, run: go(n.path) })),
      { id: "focus", label: t("cmd.startFocus", { n: getPrefs().focusMinutes }), group: "actions", icon: "deadlines", run: () => setUi({ palette: false, focus: true }) },
      { id: "day", label: t("cmd.openDay"), group: "actions", icon: "calendar", run: () => setUi({ palette: false, day: true }) },
      { id: "scratch", label: t("cmd.openScratch"), group: "actions", icon: "note", run: () => setUi({ palette: false, scratch: true }) },
      { id: "import", label: t("cmd.import"), group: "actions", icon: "download", run: () => (close(), void pickFiles().then((f) => (f.length ? uploadFiles(f) : null)).then((r) => r && (toast(t("import.inboxN", { n: r.inbox.length })), navigate("/courses"), void qc.invalidateQueries({ queryKey: ["library"] })))) },
      { id: "mail", label: t("cmd.syncMail"), group: "actions", icon: "refresh", run: () => (close(), void api<{ created: number; pending: number }>("/api/mail/sync", { method: "POST" }).then((r) => (toast(t("cmd.mailDone", { c: r.created, p: r.pending })), void qc.invalidateQueries()), () => toast(t("common.error"), { tone: "err" }))) },
      { id: "moodle", label: t("moodle.sync"), group: "actions", icon: "refresh", run: () => (close(), toast(t("moodle.syncing")), void api<{ files: number; pages: number; links: number; deadlines: number; folders: number }>("/api/moodle/sync", { method: "POST" }).then((r) => (toast(t("moodle.synced", r)), void qc.invalidateQueries()), (e) => toast(e instanceof Error ? e.message : t("common.error"), { tone: "err" }))) },
      { id: "rescan", label: t("cmd.rescan"), group: "actions", icon: "refresh", run: () => (close(), void api("/api/library/rescan", { method: "POST" }).then(() => (toast(t("cmd.rescanned")), void qc.invalidateQueries({ queryKey: ["library"] })))) },
      { id: "copylink", label: t("cmd.copyLink"), group: "actions", icon: "link", run: () => (close(), void copyText(location.href, t("ops.copied"))) },
      { id: "reload", label: t("cmd.reload"), group: "actions", icon: "refresh", run: () => location.reload() },
      // Searchable only (shown once something is typed): units, exams, deadlines.
      ...(library?.groups ?? []).flatMap((g) =>
        g.units
          .filter((u) => u.number !== null)
          .map((u) => ({ id: `u:${u.id}`, label: `${u.label}${u.title ? ` — ${u.title}` : ""}`, hint: g.label ?? "", group: "nav" as const, icon: "courses" as IconName, run: go(`/courses/${u.id}`) }))
      ),
      ...(exams ?? []).map((e) => ({ id: `e:${e.id}`, label: e.title, hint: new Date(e.startsAt).toLocaleDateString(), group: "nav" as const, icon: "exam" as IconName, run: go(`/exams#exam-${e.id}`) })),
      ...(deadlines ?? []).filter((d) => !d.completed).map((d) => ({ id: `d:${d.id}`, label: d.title, hint: new Date(d.dueAt).toLocaleDateString(), group: "nav" as const, icon: "deadlines" as IconName, run: go("/deadlines") })),
      ...(contracts ?? [])
        .filter((c) => !c.completed)
        .map((c) => ({
          id: `c:${c.id}`,
          label: c.title,
          hint: `P${c.priority}`,
          group: "actions" as const,
          icon: "deadlines" as IconName,
          run: () => setUi({ palette: false, focus: true, focusContractId: c.id }),
        })),
    ];
    const query = q.trim();
    if (query.startsWith("/")) {
      // Secret commands.
      if ("/bloodmoon".startsWith(norm(query)) || "/lunedesang".startsWith(norm(query).replace(/\s/g, "")))
        return [{ id: "bloodmoon", label: t("cmd.bloodmoon"), group: "actions", icon: "settings", run: () => (setPrefs({ bloodmoon: !getPrefs().bloodmoon }), close()) }];
      return [];
    }
    const nq = norm(query);
    // Every word must match (« prosit 7 », « cctl si »); long lists only appear once something is typed.
    const words = nq.split(/\s+/).filter(Boolean);
    const matched = nq ? base.filter((c) => words.every((w) => norm(`${c.label} ${c.hint ?? ""}`).includes(w))).slice(0, 40) : base.filter((c) => !/^[cued]:/.test(c.id));
    if (query.length > 1)
      matched.push({
        id: "new",
        label: t("cmd.newContract", { title: query }),
        group: "actions",
        icon: "contracts",
        run: () => {
          create.mutate({ title: query });
          close();
        },
      });
    return matched;
  }, [q, contracts, library, exams, deadlines, t, navigate, create, qc]);

  useEffect(() => setSel(0), [q]);
  if (!ui.palette) return null;

  const groups = (["nav", "actions"] as const).map((g) => ({ g, items: cmds.filter((c) => c.group === g) })).filter((x) => x.items.length);
  const flat = groups.flatMap((x) => x.items);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-ink-950/70 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-label={t("nav.search")} className="panel w-full max-w-xl animate-sheet-in overflow-hidden bg-ink-900 shadow-[0_30px_80px_-20px_#000]">
        <div className="flex items-center gap-3 border-b border-ink-700 px-4">
          <Icon name="search" className="size-[18px] text-ivory-500" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("cmd.placeholder")}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-activedescendant={flat[sel] ? `cmd-${sel}` : undefined}
            className="h-14 flex-1 bg-transparent text-[16px] placeholder:text-ivory-600 focus:outline-none"
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(flat.length - 1, s + 1)));
              else if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(0, s - 1)));
              else if (e.key === "Enter") flat[sel]?.run();
            }}
          />
          <span className="kbd">Esc</span>
        </div>
        <ul id="cmd-list" role="listbox" className="scrollbar-thin max-h-[52vh] overflow-y-auto p-2">
          {flat.length === 0 && <li className="px-3 py-6 text-center text-sm text-ivory-500">{t("cmd.empty")}</li>}
          {groups.map(({ g, items }) => (
            <li key={g} role="presentation">
              <p className="px-3 pb-1 pt-3 text-xs text-ivory-500">{t(g === "nav" ? "cmd.group.nav" : "cmd.group.actions")}</p>
              <ul role="presentation">
                {items.map((c) => {
                  const i = flat.indexOf(c);
                  return (
                    <li
                      key={c.id}
                      id={`cmd-${i}`}
                      role="option"
                      aria-selected={i === sel}
                      onMouseEnter={() => setSel(i)}
                      onClick={c.run}
                      className={`flex h-11 cursor-pointer items-center gap-3 rounded-lg px-3 text-[15px] ${i === sel ? "bg-ink-800 text-ivory-100" : "text-ivory-200"}`}
                    >
                      <Icon name={c.icon} className={`size-[18px] ${i === sel ? "text-crimson-400" : "text-ivory-500"}`} />
                      <span className="flex-1 truncate">{c.label}</span>
                      {c.hint && <span className="num text-xs text-ivory-500">{c.hint}</span>}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

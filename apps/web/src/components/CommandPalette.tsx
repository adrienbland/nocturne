import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useT, type MessageKey } from "../i18n";
import { getPrefs, usePrefs } from "../lib/prefs";
import { actions, uploadFiles, useAction, useContracts, useDeadlines, useExams, useLibrary } from "../lib/queries";
import type { SearchHit } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { copyText, toast } from "../lib/menu";
import { pickFiles } from "./LibraryMenus";
import { setUi, useUi } from "../lib/ui";
import { Icon, type IconName } from "./Icon";
import { ALSO, SETTINGS, SPACES } from "./nav";
import { exact, labelOf, run as runSecret, suggest } from "./realm/secrets/commands";
import { openNight } from "./realm/secrets/overlays";
import { useReliquary } from "./realm/secrets/queries";
import { Empty, PhaseDisc } from "./ui";

interface Cmd {
  id: string;
  label: string;
  group: "nav" | "found" | "actions" | "secrets";
  icon: IconName | "moon";
  hint?: string;
  /** Typed after G, from anywhere: G then C opens Contracts. */
  letter?: string;
  run: () => void;
}

/** What the server finds beyond the pages: notes, mails, cards, containers… (contracts, deadlines and exams are already here). */
const FOUND: Partial<Record<SearchHit["kind"], [IconName, MessageKey]>> = {
  note: ["note", "server.f.note"],
  mail: ["file", "server.f.mail"],
  card: ["courses", "server.f.card"],
  class: ["timeline", "server.f.class"],
  project: ["target", "server.f.project"],
  task: ["check", "server.f.task"],
  container: ["box", "server.f.container"],
  event: ["bolt", "server.f.event"],
};

/** The letters just searched, in crimson: why this line is here. */
function Marked({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text;
  const flat = norm(text);
  if (flat.length !== text.length) return text;
  const hit = Array<boolean>(text.length).fill(false);
  for (const w of words) {
    const at = flat.indexOf(w);
    if (at >= 0) hit.fill(true, at, at + w.length);
  }
  const parts: [string, boolean][] = [];
  for (let i = 0; i < text.length; i++) {
    const last = parts.at(-1);
    if (last && last[1] === hit[i]) last[0] += text[i];
    else parts.push([text[i]!, hit[i]!]);
  }
  return parts.map(([p, on], i) => (on ? <mark key={i} className="bg-transparent font-semibold text-crimson-300">{p}</mark> : <Fragment key={i}>{p}</Fragment>));
}

/** How many are left to find, and nothing more. */
function Asleep({ n }: { n: number }) {
  const t = useT();
  return (
    <li role="presentation" className="voice px-3 pb-2 pt-4 text-[15px] text-ivory-400">
      {n > 0 ? t(n === 1 ? "cmd.asleepOne" : "cmd.asleep", { n }) : t("cmd.asleepNone")}
    </li>
  );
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
  const { theme, lang } = usePrefs();
  const realm = useReliquary(ui.palette).data;
  const deadlines = useDeadlines().data;
  const qc = useQueryClient();
  const [slow, setSlow] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setSlow(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const hits = useQuery({
    queryKey: ["search", slow],
    queryFn: () => api<SearchHit[]>(`/api/search?q=${encodeURIComponent(slow.slice(0, 100))}`),
    enabled: ui.palette && slow.length > 1 && !slow.startsWith("/"),
    staleTime: 30_000,
    retry: false,
    placeholderData: (prev) => prev,
  }).data;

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

  // G, then a letter: straight to a page (not while typing something).
  useEffect(() => {
    let armed = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
      const el = document.activeElement as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true], [role=dialog], .xterm, .cm-editor") || document.querySelector("[aria-modal=true]") || location.pathname.startsWith("/typing")) return;
      const k = e.key.toLowerCase();
      if (Date.now() - armed < 1200) {
        armed = 0;
        const to = [...SPACES.flatMap((s) => s.items), SETTINGS].find((n) => n.key === k);
        if (to) (e.preventDefault(), navigate(to.path));
      } else if (k === "g") armed = Date.now();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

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
      ...SPACES.flatMap((s) => s.items.map((n) => ({ ...n, space: t(s.label) }))).concat({ ...SETTINGS, space: "" }).map((n) => ({ id: n.path, label: t(n.label), hint: n.space, group: "nav" as const, icon: n.icon, letter: n.key, run: go(n.path) })),
      { id: "focus", label: t("cmd.startFocus", { n: getPrefs().focusMinutes }), group: "actions", icon: "deadlines", run: () => setUi({ palette: false, focus: true }) },
      { id: "day", label: t("cmd.openDay"), group: "actions", icon: "calendar", run: () => setUi({ palette: false, day: true }) },
      { id: "scratch", label: t("cmd.openScratch"), group: "actions", icon: "note", run: () => setUi({ palette: false, scratch: true }) },
      { id: "import", label: t("cmd.import"), group: "actions", icon: "download", run: () => (close(), void pickFiles().then((f) => (f.length ? uploadFiles(f) : null)).then((r) => r && (toast(t("import.inboxN", { n: r.inbox.length })), navigate("/courses"), void qc.invalidateQueries({ queryKey: ["library"] })))) },
      { id: "mail", label: t("cmd.syncMail"), group: "actions", icon: "refresh", run: () => (close(), void api<{ created: number; pending: number }>("/api/mail/sync", { method: "POST" }).then((r) => (toast(t("cmd.mailDone", { c: r.created, p: r.pending })), void qc.invalidateQueries()), () => toast(t("common.error"), { tone: "err" }))) },
      { id: "moodle", label: t("moodle.sync"), group: "actions", icon: "refresh", run: () => (close(), toast(t("moodle.syncing")), void api<{ files: number; pages: number; links: number; deadlines: number; folders: number }>("/api/moodle/sync", { method: "POST" }).then((r) => (toast(t("moodle.synced", r)), void qc.invalidateQueries()), (e) => toast(e instanceof Error ? e.message : t("common.error"), { tone: "err" }))) },
      { id: "rescan", label: t("cmd.rescan"), group: "actions", icon: "refresh", run: () => (close(), void api("/api/library/rescan", { method: "POST" }).then(() => (toast(t("cmd.rescanned")), void qc.invalidateQueries({ queryKey: ["library"] })))) },
      { id: "copylink", label: t("cmd.copyLink"), group: "actions", icon: "link", run: () => (close(), void copyText(location.href, t("ops.copied"))) },
      { id: "reload", label: t("cmd.reload"), group: "actions", icon: "refresh", run: () => location.reload() },
      { id: "night", label: t("cmd.night"), group: "actions", icon: "moon" as const, run: () => (close(), openNight()) },
      // Searchable only (shown once something is typed): units, exams, deadlines.
      ...(realm?.themes ?? [])
        .filter((x) => x.open && x.id !== theme)
        .map((x) => ({ id: `t:${x.id}`, label: t("theme.cmd", { name: t(`theme.${x.id}`) }), group: "actions" as const, icon: "moon" as const, run: () => (close(), void import("./realm/secrets/sweep").then((m) => m.wearTheme(x.id))) })),
      ...(library?.groups ?? []).flatMap((g) =>
        g.units
          .filter((u) => u.number !== null)
          .map((u) => ({ id: `u:${u.id}`, label: `${u.label}${u.title ? `, ${u.title}` : ""}`, hint: g.label ?? "", group: "nav" as const, icon: "courses" as IconName, run: go(`/courses/${u.id}`) }))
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
      // The secrets: those already found are offered, any other word is tried without a hint.
      const cast = (id: Parameters<typeof runSecret>[0]) => () => (close(), void runSecret(id));
      const known = suggest(query, realm?.secrets.found ?? []);
      const whole = exact(query);
      return [
        ...known.map((c) => ({ id: c.id, label: t(labelOf(c.id)), hint: c.words[lang], group: "secrets" as const, icon: "moon" as const, run: cast(c.id) })),
        ...(norm(query).length > 1 && !(whole && known.includes(whole)) ? [{ id: "try", label: t("cmd.try", { q: query }), group: "secrets" as const, icon: "moon" as const, run: cast(whole?.id ?? null) }] : []),
      ];
    }
    const nq = norm(query);
    // Every word must match (« prosit 7 », « cctl si »); long lists only appear once something is typed.
    const words = nq.split(/\s+/).filter(Boolean);
    const matched = nq ? base.filter((c) => words.every((w) => norm(`${c.label} ${c.hint ?? ""} ${(c.group === "nav" && ALSO[c.id]) || ""}`).includes(w))).slice(0, 40) : base.filter((c) => !/^[cuedt]:/.test(c.id));
    if (query.length > 1) {
      for (const [i, h] of (hits ?? []).entries()) {
        const kind = FOUND[h.kind];
        if (!kind || !words.every((w) => norm(`${h.title} ${h.detail} ${h.link}`).includes(w))) continue;
        matched.push({
          id: `f:${i}`,
          label: h.title,
          hint: t(kind[1]),
          group: "found",
          icon: kind[0],
          run: h.kind === "note" ? () => (close(), void (location.href = `obsidian://open?file=${encodeURIComponent(h.link)}`)) : go(h.link),
        });
      }
      matched.push({
        id: "capture",
        label: t("server.f.capture", { title: query }),
        group: "actions",
        icon: "note",
        run: () => (close(), void api("/api/capture", { body: { text: query } }).then(() => toast(t("server.f.captured")), (e) => toast(e instanceof Error ? e.message : t("common.error"), { tone: "err" }))),
      });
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
    }
    return matched;
  }, [q, hits, contracts, library, exams, deadlines, t, navigate, create, qc, realm, theme, lang]);

  useEffect(() => setSel(0), [q]);
  if (!ui.palette) return null;

  const groups = (["nav", "found", "actions", "secrets"] as const).map((g) => ({ g, items: cmds.filter((c) => c.group === g) })).filter((x) => x.items.length);
  const flat = groups.flatMap((x) => x.items);
  const words = norm(q.trim()).split(/\s+/).filter(Boolean);
  const move = (to: number) => {
    const i = (to + flat.length) % flat.length;
    setSel(i);
    document.getElementById(`cmd-${i}`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="veil fixed inset-0 z-50 flex items-start justify-center sm:p-4 sm:pt-[11vh]" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-label={t("nav.search")} className="panel flex w-full animate-sheet-in flex-col overflow-hidden shadow-lift max-sm:h-dvh max-sm:rounded-none sm:max-w-2xl sm:rounded-2xl">
        <div className="flex shrink-0 items-center gap-3 px-4 pt-safe sm:px-6">
          <Icon name="search" className="size-5 shrink-0 text-ivory-400" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("cmd.placeholder")}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-activedescendant={flat[sel] ? `cmd-${sel}` : undefined}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            className="voice h-16 min-w-0 flex-1 bg-transparent !text-[19px] placeholder:text-ivory-600 focus:outline-none sm:h-[4.5rem] sm:!text-[22px]"
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") (e.preventDefault(), move(sel + 1));
              else if (e.key === "ArrowUp") (e.preventDefault(), move(sel - 1));
              else if (e.key === "Enter") flat[sel]?.run();
            }}
          />
          <span className="kbd max-sm:hidden">Esc</span>
          <button type="button" className="pill-ghost -mr-2 h-11 px-2 text-ivory-300 sm:hidden" onClick={close}>
            {t("common.cancel")}
          </button>
        </div>
        <ul id="cmd-list" role="listbox" aria-label={t("nav.search")} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-ink-700/80 p-2 pb-[calc(.75rem+env(safe-area-inset-bottom))] sm:max-h-[56vh] sm:px-3">
          {flat.length === 0 && !q.trim().startsWith("/") && (
            <li>
              <Empty>{t("cmd.empty")}</Empty>
            </li>
          )}
          {groups.map(({ g, items }) => (
            <li key={g} role="presentation">
              <p className="px-3 pb-1.5 pt-3.5 text-[13px] text-ivory-400">{t(g === "nav" ? "cmd.group.nav" : g === "found" ? "server.f.found" : g === "secrets" ? "cmd.group.secrets" : "cmd.group.actions")}</p>
              <ul role="presentation">
                {items.map((c) => {
                  const i = flat.indexOf(c);
                  const on = i === sel;
                  return (
                    <li
                      key={c.id}
                      id={`cmd-${i}`}
                      role="option"
                      aria-selected={on}
                      onMouseMove={() => i !== sel && setSel(i)}
                      onClick={c.run}
                      className={`flex min-h-11 cursor-pointer items-center gap-3.5 rounded-lg px-3 text-[15.5px] ${on ? "bg-ivory-100/[.09] text-ivory-50" : "text-ivory-200"}`}
                    >
                      {c.icon === "moon" ? (
                        <PhaseDisc phase={0.14} className={`size-[18px] shrink-0 ${on ? "text-crimson-400" : "text-ivory-500"}`} />
                      ) : (
                        <Icon name={c.icon} className={`size-[18px] shrink-0 ${on ? "text-crimson-400" : "text-ivory-500"}`} />
                      )}
                      <span className="min-w-0 flex-1 truncate">
                        <Marked text={c.label} words={words} />
                      </span>
                      {c.hint && <span className="max-w-[40%] shrink-0 truncate text-[13px] text-ivory-400">{c.hint}</span>}
                      {c.letter && !words.length && (
                        <span className="flex gap-1 max-sm:hidden" aria-hidden="true">
                          <span className="kbd">G</span>
                          <span className="kbd uppercase">{c.letter}</span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
          {q.trim().startsWith("/") && realm && <Asleep n={realm.secrets.total - realm.secrets.found.length} />}
        </ul>
      </div>
    </div>
  );
}

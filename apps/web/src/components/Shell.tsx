import { useEffect, useState, type ReactNode } from "react";
import { markExamsSeen, markSeen, useBadges, type Badge } from "../lib/badges";
import { Dot } from "./Dot";
import { Link, useLocation } from "wouter";
import { useT } from "../i18n";
import { usePrefs } from "../lib/prefs";
import { setUi } from "../lib/ui";
import { FocusChip } from "./Focus";
import { NotifBell } from "./School";
import { Icon } from "./Icon";
import { NAV, NAV_GROUPS, SETTINGS, type NavGroup, type NavItem } from "./nav";
import { useMenu } from "./ContextMenu";
import { copyText, type MenuEntry } from "../lib/menu";

function isActive(loc: string, path: string) {
  return path === "/" ? loc === "/" : loc.startsWith(path);
}

function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-md" aria-label="Nocturne">
      <svg viewBox="0 0 64 64" className="size-7" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="#D7263D" />
        <circle cx="41" cy="25.5" r="19.5" fill="#0E0E10" />
      </svg>
      <span className="display text-[1.15rem] tracking-tight" style={{ fontStretch: "125%" }}>
        NOCTURNE
      </span>
    </Link>
  );
}

function SideLink({ item, badge }: { item: NavItem; badge?: Badge }) {
  const [loc] = useLocation();
  const t = useT();
  const active = isActive(loc, item.path);
  return (
    <Link
      href={item.path}
      aria-current={active ? "page" : undefined}
      className={`group relative flex h-10 items-center gap-3 rounded-lg px-3 text-[15px] transition-colors ${
        active ? "bg-ink-800 text-ivory-100" : "text-ivory-400 hover:bg-ink-850 hover:text-ivory-100"
      }`}
    >
      {active && <span className="absolute -left-3 top-2 h-6 w-[3px] rounded-r bg-crimson-500" aria-hidden="true" />}
      <span className="relative">
        <Icon name={item.icon} className={`size-[19px] ${active ? "text-crimson-400" : ""}`} />
        {badge && !badge.count && <Dot badge={badge} className="absolute -right-1 -top-1" />}
      </span>
      <span className="flex-1">{t(item.label)}</span>
      {badge?.count ? <Dot badge={badge} /> : null}
    </Link>
  );
}

const RANK = { alert: 0, new: 1, warn: 2 } as const;
const strongest = (list: (Badge | undefined)[]) => (list.filter(Boolean) as Badge[]).sort((a, b) => RANK[a.tone] - RANK[b.tone])[0];

const FOLDED_KEY = "nocturne.nav.folded";
const readFolded = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(FOLDED_KEY) ?? "[]");
  } catch {
    return [];
  }
};

/** A space of the sidebar: its title folds it (remembered); folded, it keeps its strongest dot and the page you are on. */
function SideGroup({ group, badges }: { group: NavGroup; badges: Record<string, Badge | undefined> }) {
  const t = useT();
  const [loc] = useLocation();
  const [folded, setFolded] = useState(() => readFolded().includes(group.id));
  const toggle = () => {
    const next = !folded;
    setFolded(next);
    const list = readFolded().filter((x) => x !== group.id);
    localStorage.setItem(FOLDED_KEY, JSON.stringify(next ? [...list, group.id] : list));
  };
  if (!group.label) return group.items.map((n) => <SideLink key={n.path} item={n} badge={badges[n.path]} />);
  const shown = folded ? group.items.filter((n) => isActive(loc, n.path)) : group.items;
  const dot = folded ? strongest(group.items.filter((n) => !isActive(loc, n.path)).map((n) => badges[n.path])) : undefined;
  return (
    <div className="mt-4 flex flex-col gap-0.5">
      <button
        onClick={toggle}
        aria-expanded={!folded}
        className="group flex h-7 items-center gap-2 rounded-md px-3 text-left text-[12.5px] font-medium text-ivory-500 transition-colors hover:text-ivory-200"
      >
        <span className="flex-1">{t(group.label)}</span>
        {dot && <Dot badge={dot} count={false} />}
        <svg viewBox="0 0 16 16" className={`size-3 transition-transform ${folded ? "-rotate-90" : ""}`} aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {shown.map((n) => (
        <SideLink key={n.path} item={n} badge={badges[n.path]} />
      ))}
    </div>
  );
}

function Sidebar() {
  const t = useT();
  const { nav } = useBadges(t as never);
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-[var(--sidebar-w)] flex-col border-r border-ink-700 bg-ink-950/90 px-4 py-5 backdrop-blur md:flex">
      <div className="px-2">
        <Wordmark />
      </div>
      <button
        onClick={() => setUi({ palette: true })}
        className="mt-6 flex h-10 items-center gap-2.5 rounded-lg border border-ink-700 bg-ink-900 px-3 text-sm text-ivory-500 transition-colors hover:border-ink-600 hover:text-ivory-200"
      >
        <Icon name="search" className="size-4" />
        <span className="flex-1 text-left">{t("nav.search")}</span>
        <span className="kbd">Ctrl K</span>
      </button>
      <nav className="scrollbar-thin -mx-1 mt-6 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1 pb-4" aria-label="Navigation">
        {NAV_GROUPS.map((g) => (
          <SideGroup key={g.id} group={g} badges={nav} />
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-0.5">
        <SideLink item={SETTINGS} />
      </div>
    </aside>
  );
}

function Topbar() {
  const t = useT();
  return (
    <div className="sticky top-0 z-10 border-b border-ink-700/70 bg-ink-950/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-1.5 px-4 md:px-8">
        <div className="md:hidden">
          <Wordmark />
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button className="pill-ghost size-9 px-0 md:hidden" onClick={() => setUi({ palette: true })} aria-label={t("nav.search")}>
            <Icon name="search" className="size-[18px]" />
          </button>
          <NotifBell />
          <FocusChip />
          <button className="pill-ghost h-9 gap-2 px-3" onClick={() => setUi({ day: true })} aria-label={t("day.title")}>
            <Icon name="calendar" className="size-[18px]" />
            <span className="hidden text-sm lg:inline">{t("day.title")}</span>
          </button>
          <button className="pill-ghost h-9 gap-2 px-3" onClick={() => setUi({ scratch: true })} aria-label={t("scratch.title")}>
            <Icon name="note" className="size-[18px]" />
            <span className="hidden text-sm lg:inline">{t("scratch.title")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** Mobile bottom navigation: the four daily screens + the rest. */
function BottomNav() {
  const [loc] = useLocation();
  const t = useT();
  const { nav } = useBadges(t as never);
  // "Plus" carries the strongest dot of the pages it hides.
  const bar = ["/", "/contracts", "/timeline", "/courses"];
  const moreBadge = strongest(NAV.filter((n) => !bar.includes(n.path)).map((n) => nav[n.path]));
  const items = [NAV[0], NAV.find((n) => n.path === "/contracts")!, NAV.find((n) => n.path === "/timeline")!, NAV.find((n) => n.path === "/courses")!, { path: "/more", label: "nav.more", icon: "more" } as NavItem];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-700 bg-ink-950/95 pb-safe backdrop-blur md:hidden" aria-label="Navigation">
      <ul className="grid grid-cols-5">
        {items.map((n) => {
          const active = n.path === "/more" ? [...NAV.filter((x) => !bar.includes(x.path)).map((x) => x.path), "/settings", "/more"].some((p) => loc.startsWith(p)) : isActive(loc, n.path);
          return (
            <li key={n.path}>
              <Link
                href={n.path}
                aria-current={active ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] ${active ? "text-ivory-100" : "text-ivory-500"}`}
              >
                <span className="relative">
                  <Icon name={n.icon} className={`size-[22px] ${active ? "text-crimson-400" : ""}`} />
                  <Dot badge={n.path === "/more" ? moreBadge : nav[n.path]} className="absolute -right-1.5 -top-1" count={false} />
                </span>
                {t(n.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  usePrefs();
  const t = useT();
  const [loc, go] = useLocation();
  const badges = useBadges(t as never);
  // Opening a page marks it seen (its "new" dot goes away); exams are remembered by id.
  useEffect(() => {
    const area = loc.split("/")[1] || "home";
    markSeen(area);
    if (area === "exams" && badges.examsLoaded) markExamsSeen(badges.examIds);
  }, [loc, badges.examsLoaded, badges.examIds.join()]);
  useEffect(() => {
    if (badges.examsLoaded && !badges.examsInit) markExamsSeen(badges.examIds);
  }, [badges.examsLoaded, badges.examsInit]);
  // Right-click on empty space: the things one does from anywhere. (Rows have their own menus.)
  const pageMenu = useMenu((): MenuEntry[] => [
    { label: t("cmd.title"), icon: "search", hint: "Ctrl+K", run: () => setUi({ palette: true }) },
    { label: t("cmd.startFocusShort"), icon: "deadlines", run: () => setUi({ focus: true }) },
    { label: t("cmd.openDay"), icon: "calendar", run: () => setUi({ day: true }) },
    { label: t("cmd.openScratch"), icon: "note", run: () => setUi({ scratch: true }) },
    "sep",
    { label: t("cmd.import"), icon: "download", run: () => (go("/courses"), setTimeout(() => document.querySelector<HTMLButtonElement>("main .pill-red")?.click(), 300)) },
    { label: t("nav.timeline"), icon: "timeline", run: () => go("/timeline") },
    { label: t("nav.exams"), icon: "exam", run: () => go("/exams") },
    "sep",
    { label: t("cmd.copyLink"), icon: "link", run: () => void copyText(location.href, t("ops.copied")) },
    { label: t("cmd.reload"), icon: "refresh", run: () => location.reload() },
  ]);
  return (
    <div className="relative z-[1] min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-ivory-100 focus:px-3 focus:py-2 focus:text-ink-950">
        Skip
      </a>
      <Sidebar />
      <div className="md:pl-[var(--sidebar-w)]">
        <Topbar />
        <main id="main" className="mx-auto max-w-[1240px] px-4 pb-28 pt-8 md:px-8 md:pb-16 md:pt-10" {...pageMenu}>
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}

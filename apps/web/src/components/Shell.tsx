import { useEffect, useRef, type ReactNode } from "react";
import { markExamsSeen, markSeen, useBadges, type Badge } from "../lib/badges";
import { Dot } from "./Dot";
import { Link, useLocation } from "wouter";
import { useT } from "../i18n";
import { usePrefs } from "../lib/prefs";
import { setUi } from "../lib/ui";
import { FocusChip } from "./Focus";
import { NotifBell } from "./School";
import { Icon, type IconName } from "./Icon";
import { currentItem, currentSpace, SETTINGS, SPACES, type Space } from "./nav";
import { useMenu } from "./ContextMenu";
import { copyText, type MenuEntry } from "../lib/menu";

function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-md" aria-label="Nocturne">
      <svg viewBox="0 0 64 64" className="size-7" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="#D7263D" />
        <circle cx="41" cy="25.5" r="19.5" fill="#0E0E10" />
      </svg>
      <span className="display hidden text-[1.15rem] tracking-tight min-[430px]:inline" style={{ fontStretch: "125%" }}>
        NOCTURNE
      </span>
    </Link>
  );
}

const RANK = { alert: 0, new: 1, warn: 2 } as const;
const strongest = (list: (Badge | undefined)[]) => (list.filter(Boolean) as Badge[]).sort((a, b) => RANK[a.tone] - RANK[b.tone])[0];

/** Where each space was left, to come back to the same page. */
const lastPage = new Map<string, string>();
const spaceHome = (s: Space) => lastPage.get(s.id) ?? s.items[0]!.path;

function SpaceLink({ href, icon, label, active, badge }: { href: string; icon: IconName; label: string; active: boolean; badge?: Badge }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`relative flex h-10 items-center gap-3 rounded-lg px-3 text-[15px] transition-colors ${active ? "text-ivory-50" : "text-ivory-400 hover:bg-ink-850 hover:text-ivory-100"}`}
    >
      <Icon name={icon} className={`size-[19px] ${active ? "text-crimson-400" : ""}`} />
      <span className="flex-1">{label}</span>
      <Dot badge={badge} count={false} />
    </Link>
  );
}

/** One space: its line, and its pages when it is the current one. */
function SideSpace({ space, badges }: { space: Space; badges: Record<string, Badge | undefined> }) {
  const t = useT();
  const [loc] = useLocation();
  const open = currentSpace(loc) === space;
  const here = currentItem(loc);
  return (
    <div>
      <SpaceLink
        href={open ? space.items[0]!.path : spaceHome(space)}
        icon={space.icon}
        label={t(space.label)}
        active={open}
        badge={open ? undefined : strongest(space.items.map((n) => badges[n.path]))}
      />
      {open && (
        <ul className="mb-3 ml-[21px] mt-0.5 border-l border-ink-700">
          {space.items.map((n) => (
            <li key={n.path}>
              <Link
                href={n.path}
                aria-current={n === here ? "page" : undefined}
                className={`relative flex h-9 items-center gap-2 pl-5 pr-3 text-sm transition-colors ${n === here ? "text-ivory-50" : "text-ivory-400 hover:text-ivory-100"}`}
              >
                {n === here && <span className="absolute -left-px top-1.5 h-6 w-0.5 bg-crimson-500" aria-hidden="true" />}
                <span className="flex-1">{t(n.label)}</span>
                <Dot badge={badges[n.path]} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Phone: the pages of the current space, under the top bar. */
function SpaceTabs() {
  const t = useT();
  const [loc] = useLocation();
  const space = currentSpace(loc);
  const here = currentItem(loc);
  const { nav } = useBadges(t as never);
  const active = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [here]);
  if (!space || space.items.length < 2) return null;
  return (
    <nav className="scrollbar-none flex gap-1 overflow-x-auto px-3 md:hidden" aria-label={t(space.label)}>
      {space.items.map((n) => (
        <Link
          key={n.path}
          href={n.path}
          ref={n === here ? active : undefined}
          aria-current={n === here ? "page" : undefined}
          className={`relative flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm ${n === here ? "border-crimson-500 text-ivory-50" : "border-transparent text-ivory-400"}`}
        >
          {t(n.label)}
          <Dot badge={nav[n.path]} count={false} />
        </Link>
      ))}
    </nav>
  );
}

function Sidebar() {
  const t = useT();
  const [loc] = useLocation();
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
        {SPACES.map((s) => (
          <SideSpace key={s.id} space={s} badges={nav} />
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-0.5">
        <SpaceLink href={SETTINGS.path} icon={SETTINGS.icon} label={t(SETTINGS.label)} active={loc.startsWith(SETTINGS.path)} />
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
      <SpaceTabs />
    </div>
  );
}

/** Phone: the spaces used most, and the rest behind "More". */
const BAR = ["today", "school", "money", "server"];
function BottomNav() {
  const [loc] = useLocation();
  const t = useT();
  const { nav } = useBadges(t as never);
  const space = currentSpace(loc);
  const badge = (list: Space[]) => strongest(list.flatMap((s) => s.items.map((n) => nav[n.path])));
  const items = [
    ...SPACES.filter((s) => BAR.includes(s.id)).map((s) => ({ href: spaceHome(s), label: t(s.label), icon: s.icon, active: space === s, badge: badge([s]) })),
    {
      href: "/more",
      label: t("nav.more"),
      icon: "more" as IconName,
      active: !space || !BAR.includes(space.id),
      badge: badge(SPACES.filter((s) => !BAR.includes(s.id))),
    },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-700 bg-ink-950/95 pb-safe backdrop-blur md:hidden" aria-label="Navigation">
      <ul className="grid grid-cols-5">
        {items.map((n) => (
          <li key={n.label}>
            <Link
              href={n.href}
              aria-current={n.active ? "page" : undefined}
              className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] ${n.active ? "text-ivory-100" : "text-ivory-500"}`}
            >
              <span className="relative">
                <Icon name={n.icon} className={`size-[22px] ${n.active ? "text-crimson-400" : ""}`} />
                <Dot badge={n.badge} className="absolute -right-1.5 -top-1" count={false} />
              </span>
              {n.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  usePrefs();
  const t = useT();
  const [loc, go] = useLocation();
  const badges = useBadges(t as never);
  useEffect(() => {
    const space = currentSpace(loc);
    if (space) lastPage.set(space.id, currentItem(loc)!.path);
  }, [loc]);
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

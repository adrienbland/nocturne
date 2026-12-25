import { useEffect, useInsertionEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
import { copyText, openMenu, type MenuEntry } from "../lib/menu";
import { setSky } from "../lib/sky";
import { MoonButton } from "./realm/secrets/MoonButton";
import { Air } from "./realm/air/Air";
import { openNight } from "./realm/secrets/overlays";
import { Familiar } from "./realm/creatures/Familiar";
import { usePageTransitions } from "../lib/transition";
import { RoomFrame, type Spot } from "./rooms/Room";
import { RoomOf, ROOMS, useRoomsReady } from "./rooms";

function Crescent({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d="M28.880 10.220A22 22 0 1 0 51.690 41.810 19.500 19.500 0 0 1 28.880 10.220Z" fill="#D7263D" />
    </svg>
  );
}

function Wordmark() {
  return (
    <Link href="/" className="flex h-10 items-center gap-2.5" aria-label="Nocturne">
      <Crescent />
      <span className="display text-[1.15rem]" style={{ fontStretch: "125%" }}>
        Nocturne
      </span>
    </Link>
  );
}

const RANK = { alert: 0, new: 1, warn: 2 } as const;
const strongest = (list: (Badge | undefined)[]) => (list.filter(Boolean) as Badge[]).sort((a, b) => RANK[a.tone] - RANK[b.tone])[0];

/** Where each space was left, to come back to the same page. */
const lastPage = new Map<string, string>();
const spaceHome = (s: Space) => lastPage.get(s.id) ?? s.items[0]!.path;

/** The pointed window every space has in the tower. */
const LANCET = "M3.500 39V17C3.500 9 10 3.500 16 1 22 3.500 28.500 9 28.500 17V39Z";
/**
 * Where you are is lit: the window of the current space is full of light, which goes from one window
 * to the next (`--vt` names it during a page change only, see styles.css). The others are cut in the
 * stone. On the phone's bar the window is lower.
 */
function Lit({ icon, on, small = false }: { icon: IconName; on: boolean; small?: boolean }) {
  return (
    <span className={`relative grid shrink-0 place-items-center ${small ? "h-9 w-8" : "h-10 w-8"}`}>
      {!small && (
        <svg viewBox="0 0 32 40" className="absolute inset-0 size-full" aria-hidden="true">
          <path d={LANCET} className={`lancet transition-colors duration-200 ${on ? "" : "group-hover:fill-ivory-100/[.09] group-hover:stroke-ivory-400"}`} />
        </svg>
      )}
      {on && (
        <svg viewBox="0 0 32 40" className="lit-moon absolute inset-0 size-full text-ivory-100" aria-hidden="true">
          <path d={LANCET} fill="currentColor" />
          <path d="M5.500 37.500V17C5.500 10.500 11 5.500 16 3.300 21 5.500 26.500 10.500 26.500 17V37.500" fill="none" stroke="#a8a192" strokeWidth=".8" />
        </svg>
      )}
      <Icon name={icon} className={`relative translate-y-[3px] ${small ? "size-[20px]" : "size-[17px]"} ${on ? "lit-icon text-ink-950" : ""}`} />
    </span>
  );
}

function SpaceLink({ href, icon, label, active, badge }: { href: string; icon: IconName; label: string; active: boolean; badge?: Badge }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`group relative flex h-12 items-center gap-3 rounded-[4px] pl-1.5 pr-3 [@media(max-height:980px)]:h-11 transition-colors ${active ? "floor-lit text-ivory-50" : "text-ivory-400 hover:text-ivory-50"}`}
    >
      <Lit icon={icon} on={active} />
      <span className={`relative flex-1 truncate ${active ? "title text-[20px]" : "text-[15px] transition-transform duration-200 ease-night group-hover:translate-x-0.5"}`}>{label}</span>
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
        <ul className="relative mb-4 ml-[21px] mt-0.5 before:absolute before:inset-y-1 before:left-0 before:w-px before:bg-ink-700">
          {space.items.map((n) => (
            <li key={n.path}>
              <Link
                href={n.path}
                aria-current={n === here ? "page" : undefined}
                className={`relative flex h-9 items-center gap-2 pl-[21px] pr-3 text-[14.5px] [@media(max-height:980px)]:h-8 transition-colors ${n === here ? "font-semibold text-ivory-50" : "text-ivory-400 hover:text-ivory-100"}`}
              >
                {n === here && <span className="here-mark absolute -left-px top-1.5 h-6 w-[3px] rounded-full bg-crimson-500" aria-hidden="true" />}
                <span className="flex-1 truncate">{t(n.label)}</span>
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
  const strip = useRef<HTMLElement>(null);
  const active = useRef<HTMLAnchorElement>(null);
  // Before the paint, so the page change starts from the right place.
  useLayoutEffect(() => {
    const el = active.current;
    if (el && strip.current) strip.current.scrollLeft = el.offsetLeft - (strip.current.clientWidth - el.offsetWidth) / 2;
  }, [here]);
  if (!space || space.items.length < 2) return null;
  return (
    <nav ref={strip} className="scrollbar-none fade-x relative flex gap-5 overflow-x-auto pl-4 pr-10 md:hidden" aria-label={t(space.label)}>
      {space.items.map((n) => (
        <Link
          key={n.path}
          href={n.path}
          ref={n === here ? active : undefined}
          aria-current={n === here ? "page" : undefined}
          className={`relative flex h-11 shrink-0 items-center gap-1.5 text-[15px] ${n === here ? "font-semibold text-ivory-50" : "text-ivory-400"}`}
        >
          {t(n.label)}
          <Dot badge={nav[n.path]} count={false} />
          {n === here && <span className="here-mark absolute inset-x-0 bottom-0 h-[3px] rounded-full bg-crimson-500" aria-hidden="true" />}
        </Link>
      ))}
    </nav>
  );
}

function Sidebar() {
  const t = useT();
  const [loc] = useLocation();
  const { nav } = useBadges(t as never);
  const list = useRef<HTMLElement>(null);
  const space = currentSpace(loc)?.id;
  // The pages of the open space are all in sight, however low the window is.
  useEffect(() => void list.current?.querySelector("[aria-current=true]")?.parentElement?.scrollIntoView({ block: "nearest" }), [space]);
  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-[var(--sidebar-w)] flex-col px-4 pb-4 pt-3 md:flex">
      {/* the edge of the sidebar takes the light from above, and loses it on the way down */}
      <span className="absolute inset-y-0 right-0 w-px bg-gradient-to-b from-ivory-100/20 via-ivory-100/[.07] to-transparent" aria-hidden="true" />
      <div className="px-2">
        <Wordmark />
      </div>
      <button
        onClick={() => setUi({ palette: true })}
        className="panel-quiet mt-4 flex h-10 items-center gap-2.5 rounded-full pl-3.5 pr-2.5 text-sm text-ivory-400 transition-colors hover:text-ivory-50"
      >
        <Icon name="search" className="size-4" />
        <span className="flex-1 text-left">{t("nav.search")}</span>
        <span className="kbd">Ctrl K</span>
      </button>
      <nav ref={list} className="fade-b scrollbar-none -mx-1 mt-5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-1 pb-9 [@media(max-height:980px)]:mt-3" aria-label="Navigation">
        {SPACES.map((s) => (
          <SideSpace key={s.id} space={s} badges={nav} />
        ))}
      </nav>
      <SpaceLink href={SETTINGS.path} icon={SETTINGS.icon} label={t(SETTINGS.label)} active={loc.startsWith(SETTINGS.path)} />
    </aside>
  );
}

/** True once the page has moved under the bar. */
function useScrolled(min = 8) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const h = () => setOn(window.scrollY > min);
    h();
    window.addEventListener("scroll", h, { passive: true });
    return () => window.removeEventListener("scroll", h);
  }, [min]);
  return on;
}

function Topbar({ roomy, foldRef }: { roomy: number; foldRef: (el: HTMLElement | null) => void }) {
  const t = useT();
  const [loc] = useLocation();
  // Over a room the bar has no ground of its own, until the page has covered the room.
  const scrolled = useScrolled(roomy ? roomy - 72 : 8);
  const begun = useScrolled(8);
  const deep = useScrolled(roomy ? roomy - 72 : 130);
  const space = currentSpace(loc);
  const item = currentItem(loc);
  const name = loc.startsWith(SETTINGS.path) ? t(SETTINGS.label) : item ? t(item.label) : loc === "/more" ? t("nav.more") : "";
  const tools: MenuEntry[] = [
    { label: t("focus.title"), icon: "deadlines", run: () => setUi({ focus: true }) },
    { label: t("day.title"), icon: "calendar", run: () => setUi({ day: true }) },
    { label: t("scratch.title"), icon: "note", run: () => setUi({ scratch: true }) },
    { label: t("night.title"), run: openNight },
    "sep",
    { label: t("nav.settings"), icon: "settings", run: () => document.querySelector<HTMLAnchorElement>("[data-go-settings]")?.click() },
  ];
  return (
    // Over a scene that fills the window, the bar is of the night too, whatever the theme.
    <div className={`topbar ${loc.startsWith("/constellation") || (roomy && !scrolled) ? "night" : ""} sticky top-0 z-10 pt-safe`}>
      {/* clear at the top of the page, ink once it covers something */}
      {roomy > 0 && <span className={`pointer-events-none absolute inset-x-0 -bottom-6 top-0 bg-gradient-to-b from-ink-950/95 via-ink-950/75 to-transparent transition-opacity duration-200 ${begun && !scrolled ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />}
      <span className={`absolute inset-0 bg-ink-950 shadow-[0_1px_0_rgb(242_237_227/.08)] transition-opacity duration-200 ${scrolled ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
      <div className="relative mx-auto flex h-14 max-w-[1280px] items-center gap-1 px-4 md:h-16 md:gap-1.5 md:px-10">
        <Link href="/" className="-ml-1 flex h-11 min-w-0 items-center gap-2 pr-2 md:hidden" aria-label="Nocturne">
          <Crescent className="size-7 shrink-0" />
          <span className="title truncate text-[19px]">{space ? t(space.label) : name}</span>
        </Link>
        <span
          className={`title hidden text-[17px] text-ivory-100 transition-[opacity,transform] duration-200 ease-night md:block ${deep ? "" : "translate-y-1 opacity-0"}`}
          aria-hidden="true"
        >
          {name}
        </span>
        <span ref={foldRef} className={`num hidden max-w-[22rem] truncate pl-3 text-[13.5px] text-ivory-400 transition-opacity duration-200 md:block ${deep && roomy ? "" : "opacity-0"}`} aria-hidden="true" />
        <Familiar />
        <div className="ml-auto flex shrink-0 items-center md:gap-1">
          <button className="pill-ghost size-11 px-0 md:hidden" onClick={() => setUi({ palette: true })} aria-label={t("nav.search")}>
            <Icon name="search" className="size-5" />
          </button>
          <MoonButton />
          <NotifBell />
          <FocusChip />
          <button className="pill-ghost hidden h-10 gap-2 px-3 md:inline-flex" onClick={() => setUi({ day: true })} aria-label={t("day.title")}>
            <Icon name="calendar" className="size-[18px]" />
            <span className="hidden text-sm lg:inline">{t("day.title")}</span>
          </button>
          <button className="pill-ghost hidden h-10 gap-2 px-3 md:inline-flex" onClick={() => setUi({ scratch: true })} aria-label={t("scratch.title")}>
            <Icon name="note" className="size-[18px]" />
            <span className="hidden text-sm lg:inline">{t("scratch.title")}</span>
          </button>
          <button className="pill-ghost -mr-2 size-11 px-0 md:hidden" aria-haspopup="menu" onClick={() => openMenu({ x: 0, y: 0, touch: true, title: t("shell.tools"), entries: tools })} aria-label={t("shell.tools")}>
            <Icon name="more" className="size-5" />
          </button>
          <Link href={SETTINGS.path} data-go-settings className="hidden" tabIndex={-1} aria-hidden="true" />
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
    <nav className="bottombar fixed inset-x-0 bottom-0 z-20 bg-ink-950 pb-safe shadow-[0_-1px_0_rgb(242_237_227/.1),0_-18px_30px_-12px_rgb(14_14_16/.9)] md:hidden" aria-label="Navigation">
      <ul className="grid grid-cols-5">
        {items.map((n) => (
          <li key={n.label}>
            <Link
              href={n.href}
              aria-current={n.active ? "page" : undefined}
              className={`flex h-16 flex-col items-center justify-center gap-0.5 text-[11.5px] transition-transform duration-150 active:scale-95 ${n.active ? "font-semibold text-ivory-50" : "text-ivory-400"}`}
            >
              <span className="relative">
                <Lit icon={n.icon} on={n.active} small />
                <Dot badge={n.badge} className="absolute -right-0.5 -top-0.5" count={false} />
              </span>
              {n.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The room a page stands in: that of its space, at the page's own place. */
function spotOf(space: Space | undefined, loc: string): Spot | undefined {
  const spots = space && ROOMS[space.id]?.spots;
  if (!spots) return;
  const best = Object.keys(spots).filter((p) => p === loc || (p !== "/" && loc.startsWith(`${p}/`))).sort((a, b) => b.length - a.length)[0];
  return best ? spots[best] : undefined;
}

export function Shell({ children }: { children: ReactNode }) {
  usePrefs();
  const t = useT();
  const [loc, go] = useLocation();
  const badges = useBadges(t as never);
  usePageTransitions();
  useRoomsReady();
  const inside = currentSpace(loc);
  const spot = spotOf(inside, loc);
  const [fold, setFold] = useState<HTMLElement | null>(null);
  const item = currentItem(loc);
  useEffect(() => {
    const space = currentSpace(loc);
    if (space) lastPage.set(space.id, currentItem(loc)!.path);
  }, [loc]);
  // The light moves with the space, before anything is measured, and is looked at again as the hours pass.
  const home = currentSpace(loc);
  const place = home ? SPACES.indexOf(home) / (SPACES.length - 1) : 0.5;
  useInsertionEffect(() => {
    setSky(place);
    const id = setInterval(() => setSky(place), 15 * 60_000);
    return () => clearInterval(id);
  }, [place]);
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
  const main = (
    <main id="main" className="mx-auto max-w-[1280px] px-4 pb-[calc(var(--bar-h)+3rem)] pt-7 md:px-10 md:pb-20 md:pt-8" {...pageMenu}>
      {children}
    </main>
  );
  return (
    <div className="relative z-[1] min-h-dvh overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ivory-100 focus:px-3 focus:py-2 focus:text-ink-950">
        {t("shell.skip")}
      </a>
      <Air space={inside?.id} />
      <Sidebar />
      <div className="md:pl-[var(--sidebar-w)]">
        <Topbar roomy={spot ? (spot.h === "full" ? 364 : spot.h === "band" ? 148 : 236) : 0} foldRef={setFold} />
        <div id="page">
          {spot && inside ? (
            <RoomFrame spot={spot} name={item ? t(item.label) : t(inside.label)} fold={fold} page={main}>
              <RoomOf space={inside.id} />
            </RoomFrame>
          ) : (
            main
          )}
        </div>
      </div>
      <BottomNav />
    </div>
  );
}

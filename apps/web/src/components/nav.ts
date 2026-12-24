import type { MessageKey } from "../i18n";
import type { IconName } from "./Icon";

export interface NavItem {
  path: string;
  label: MessageKey;
  icon: IconName;
  key?: string; // keyboard shortcut "g x"
}

/** A space of the hub: one line of the sidebar, its pages below when it is the current one. */
export interface Space {
  id: string;
  label: MessageKey;
  icon: IconName;
  items: NavItem[];
}

/**
 * The hub, by space. The sidebar, the phone's bars, the "More" page and the command palette all
 * follow this list: a new area is one more space, a new page one more item (its route is in App).
 */
export const SPACES: Space[] = [
  {
    id: "today",
    label: "space.today",
    icon: "home",
    items: [
      { path: "/", label: "nav.home", icon: "home", key: "h" },
      { path: "/timeline", label: "nav.timeline", icon: "timeline", key: "f" },
      { path: "/contracts", label: "nav.contracts", icon: "contracts", key: "c" },
      { path: "/deadlines", label: "nav.deadlines", icon: "deadlines", key: "d" },
      { path: "/habits", label: "nav.habits", icon: "habits", key: "t" },
    ],
  },
  {
    id: "school",
    label: "space.school",
    icon: "courses",
    items: [
      { path: "/courses", label: "nav.courses", icon: "courses", key: "o" },
      { path: "/exams", label: "nav.exams", icon: "exam", key: "e" },
      { path: "/revision", label: "nav.revision", icon: "note", key: "r" },
    ],
  },
  {
    id: "money",
    label: "space.money",
    icon: "wallet",
    items: [
      { path: "/budget", label: "nav.budget", icon: "wallet", key: "m" },
      { path: "/budget/operations", label: "nav.operations", icon: "contracts" },
      { path: "/budget/envelopes", label: "nav.envelopes", icon: "envelope" },
      { path: "/budget/recurring", label: "nav.recurring", icon: "refresh" },
      { path: "/budget/sort", label: "nav.sort", icon: "check" },
      { path: "/budget/savings", label: "nav.savings", icon: "bank" },
      { path: "/budget/reports", label: "nav.reports", icon: "timeline" },
      { path: "/budget/year", label: "nav.year", icon: "calendar" },
      { path: "/budget/forecast", label: "nav.whatif", icon: "exam" },
      { path: "/budget/shared", label: "nav.shared", icon: "link" },
      { path: "/budget/accounts", label: "nav.accounts", icon: "bank" },
    ],
  },
  {
    id: "forge",
    label: "space.forge",
    icon: "code",
    items: [
      { path: "/projects", label: "nav.projects", icon: "target", key: "p" },
      { path: "/git", label: "nav.git", icon: "branch" },
      { path: "/github", label: "nav.github", icon: "external" },
      { path: "/code", label: "nav.code", icon: "code", key: "i" },
      { path: "/journal", label: "nav.journal", icon: "note", key: "j" },
    ],
  },
  {
    id: "server",
    label: "space.server",
    icon: "server",
    items: [
      { path: "/server", label: "nav.pulse", icon: "server", key: "v" },
      { path: "/server/containers", label: "nav.containers", icon: "box", key: "k" },
      { path: "/server/services", label: "nav.services", icon: "habits" },
      { path: "/server/games", label: "nav.games", icon: "play" },
      { path: "/server/network", label: "nav.network", icon: "shield", key: "n" },
      { path: "/server/access", label: "nav.access", icon: "terminal" },
      { path: "/server/automations", label: "nav.automations", icon: "bolt", key: "a" },
      { path: "/lights", label: "nav.lights", icon: "keyboard" },
      { path: "/server/log", label: "nav.log", icon: "file" },
    ],
  },
  {
    id: "lab",
    label: "space.lab",
    icon: "flask",
    items: [
      { path: "/languages", label: "nav.languages", icon: "globe", key: "l" },
      { path: "/typing", label: "nav.typing", icon: "keyboard" },
      { path: "/simulations", label: "nav.simulations", icon: "flask", key: "x" },
      { path: "/models", label: "nav.models", icon: "brain" },
    ],
  },
  {
    id: "rpg",
    label: "space.rpg",
    icon: "grimoire",
    items: [
      { path: "/grimoire", label: "nav.grimoire", icon: "grimoire", key: "g" },
      { path: "/bosses", label: "nav.bosses", icon: "bosses", key: "b" },
      { path: "/sanctuary", label: "nav.sanctuary", icon: "citadel", key: "u" },
      { path: "/relics", label: "nav.relics", icon: "relic", key: "q" },
      { path: "/constellation", label: "nav.constellation", icon: "stars", key: "w" },
      { path: "/games", label: "nav.arena", icon: "play", key: "y" },
    ],
  },
];
export const NAV: NavItem[] = SPACES.flatMap((s) => s.items);
export const SETTINGS: NavItem = { path: "/settings", label: "nav.settings", icon: "settings", key: "s" };

const under = (loc: string, path: string) => loc === path || loc.startsWith(`${path === "/" ? "" : path}/`);
/** The page a location belongs to: the longest path that holds it ("/server/containers", not "/server"). */
export function currentItem(loc: string): NavItem | undefined {
  return NAV.filter((n) => (n.path === "/" ? loc === "/" : under(loc, n.path))).sort((a, b) => b.path.length - a.path.length)[0];
}
export function currentSpace(loc: string): Space | undefined {
  const item = currentItem(loc);
  return item && SPACES.find((s) => s.items.includes(item));
}

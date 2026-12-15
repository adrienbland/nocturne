import type { MessageKey } from "../i18n";
import type { IconName } from "./Icon";

export interface NavItem {
  path: string;
  label: MessageKey;
  icon: IconName;
  key?: string; // keyboard shortcut "g x"
}

export interface NavGroup {
  id: string;
  /** null: the top group, always open, without a title. */
  label: MessageKey | null;
  items: NavItem[];
}

/**
 * The sidebar, by space. A new area of the hub (server, finances…) is one more group here:
 * the sidebar, the mobile "Plus" page and the command palette follow.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: "today",
    label: null,
    items: [
      { path: "/", label: "nav.home", icon: "home", key: "h" },
      { path: "/timeline", label: "nav.timeline", icon: "timeline", key: "f" },
    ],
  },
  {
    id: "days",
    label: "nav.group.days",
    items: [
      { path: "/contracts", label: "nav.contracts", icon: "contracts", key: "c" },
      { path: "/deadlines", label: "nav.deadlines", icon: "deadlines", key: "d" },
      { path: "/habits", label: "nav.habits", icon: "habits", key: "t" },
    ],
  },
  {
    id: "school",
    label: "nav.group.school",
    items: [
      { path: "/courses", label: "nav.courses", icon: "courses", key: "o" },
      { path: "/exams", label: "nav.exams", icon: "exam", key: "e" },
      { path: "/revision", label: "nav.revision", icon: "note", key: "r" },
    ],
  },
  {
    id: "forge",
    label: "nav.group.forge",
    items: [
      { path: "/server", label: "nav.server", icon: "server", key: "v" },
      { path: "/code", label: "nav.code", icon: "code", key: "i" },
    ],
  },
  {
    id: "rpg",
    label: "nav.group.rpg",
    items: [
      { path: "/grimoire", label: "nav.grimoire", icon: "grimoire", key: "g" },
      { path: "/bosses", label: "nav.bosses", icon: "bosses", key: "b" },
    ],
  },
];
export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);
export const SETTINGS: NavItem = { path: "/settings", label: "nav.settings", icon: "settings", key: "s" };

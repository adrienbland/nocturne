import type { MessageKey } from "../i18n";
import type { IconName } from "./Icon";

export interface NavItem {
  path: string;
  label: MessageKey;
  icon: IconName;
  key?: string; // keyboard shortcut "g x"
}

export const NAV: NavItem[] = [
  { path: "/", label: "nav.home", icon: "home", key: "h" },
  { path: "/timeline", label: "nav.timeline", icon: "timeline", key: "f" },
  { path: "/contracts", label: "nav.contracts", icon: "contracts", key: "c" },
  { path: "/deadlines", label: "nav.deadlines", icon: "deadlines", key: "d" },
  { path: "/bosses", label: "nav.bosses", icon: "bosses", key: "b" },
  { path: "/courses", label: "nav.courses", icon: "courses", key: "o" },
  { path: "/exams", label: "nav.exams", icon: "exam", key: "e" },
  { path: "/habits", label: "nav.habits", icon: "habits", key: "t" },
  { path: "/grimoire", label: "nav.grimoire", icon: "grimoire", key: "g" },
];
export const SETTINGS: NavItem = { path: "/settings", label: "nav.settings", icon: "settings", key: "s" };

import { translate } from "../../../i18n";
import { moonLitPath, moonPhase } from "../../../lib/moon";

/**
 * The tab of the browser: its icon is tonight's moon, in the crimson of the house. When the tab is
 * left the eye closes and the title keeps watch; both come back with whoever comes back.
 */
const wrap = (inside: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0E0E10"/>${inside}</svg>`)}`;
const moon = () => {
  const p = moonPhase();
  // Too thin to be seen at sixteen pixels: never less than a good crescent.
  const shown = p < 0.09 || p > 0.91 ? (p < 0.5 ? 0.09 : 0.91) : p;
  return wrap(`<circle cx="32" cy="32" r="22" fill="#3A1118"/><path transform="translate(10 10)" d="${moonLitPath(shown, 22)}" fill="#D7263D"/>`);
};
const shut = () => wrap('<g fill="none" stroke="#D7263D" stroke-width="5" stroke-linecap="round"><path d="M10 30C20 44 44 44 54 30"/><path d="M18 41l-4 7M32 45v8M46 41l4 7"/></g>');

export function keepTab(): () => void {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  const plain = link?.href ?? "";
  const icon = (href: string) => link && (link.href = href);
  let before = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const turn = () => {
    clearTimeout(timer);
    if (document.hidden) {
      // The hourglass writes its time in the title: it is left to it.
      if (document.title !== "Nocturne") return;
      before = document.title;
      timer = setTimeout(() => {
        icon(shut());
        document.title = translate("tab.away");
      }, 1500);
    } else {
      icon(moon());
      if (before && document.title === translate("tab.away")) {
        const back = translate("tab.back");
        document.title = back;
        timer = setTimeout(() => document.title === back && (document.title = "Nocturne"), 1600);
      }
      before = "";
    }
  };
  icon(moon());
  document.addEventListener("visibilitychange", turn);
  // Another night, another moon.
  const id = setInterval(() => !document.hidden && icon(moon()), 3 * 3_600_000);
  return () => {
    document.removeEventListener("visibilitychange", turn);
    clearInterval(id);
    clearTimeout(timer);
    icon(plain);
  };
}

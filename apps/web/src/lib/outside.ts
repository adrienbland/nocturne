import { isDesktopApp } from "./notify";

/**
 * The Windows app has one window and drops whatever asks for a new one, but it hands any address that is not
 * Nocturne's to the browser. So there, a link to another site goes through the window itself, which stays where it is.
 */
const elsewhere = (href: string | URL | undefined) => {
  if (!href) return null;
  const u = new URL(href, location.href);
  return /^https?:$/.test(u.protocol) && u.origin !== location.origin ? u.href : null;
};

export function openOutside() {
  if (!isDesktopApp()) return;
  // On the way down: a handler that stops the click on its way up must not bring the dead link back.
  const press = (e: MouseEvent) => {
    const to = e.button < 2 && elsewhere((e.target as Element | null)?.closest?.<HTMLAnchorElement>("a[target=_blank]")?.href);
    if (!to) return;
    e.preventDefault();
    location.assign(to);
  };
  document.addEventListener("click", press, true);
  document.addEventListener("auxclick", press, true);
  const open = window.open.bind(window);
  window.open = (url, target, features) => {
    const to = target === "_blank" ? elsewhere(url) : null;
    if (!to) return open(url, target, features);
    location.assign(to);
    return null;
  };
}

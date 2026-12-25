/**
 * Ahead of the hand: the code and the figures of a page are asked for when its link is touched or
 * pointed at, not once it is opened. Nothing is declared page by page: this device remembers which
 * addresses a page asked for the last time (addresses only, never what they answered).
 */
const KEY = "nocturne.ahead";
const WHILE = 2500; // what a page asks for in its first moments is what it needs
const FRESH = 10_000; // an answer nobody took by then is thrown away
const pathOf = (to: string) => new URL(to, location.href).pathname;

let known: Record<string, string[]> = {};
try {
  known = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, string[]>;
} catch {
  // Private window: nothing is remembered.
}

interface Early {
  at: number;
  res: Promise<Response>;
}
declare global {
  interface Window {
    /** Asked by index.html before the app itself is there. */
    __early?: Record<string, Early>;
  }
}
const early = new Map<string, Early>(Object.entries(window.__early ?? {}));
const asked = new Map<string, number>();
let page = { path: location.pathname, at: performance.now(), urls: new Set<string>() };

/** Called by `api` for each GET: the answer already on its way, or the request. */
export function take(url: string, ask: () => Promise<Response>): Promise<Response> {
  if (page.path !== location.pathname) page = { path: location.pathname, at: performance.now(), urls: new Set() };
  if (performance.now() - page.at < WHILE && url.length < 160 && page.urls.size < 14) {
    page.urls.add(url);
    remember();
  }
  asked.set(url, Date.now());
  const e = early.get(url);
  early.delete(url);
  // A request that failed on its way is asked again as usual.
  return e && Date.now() - e.at < FRESH ? e.res.then((r) => (r.ok ? r : ask()), ask) : ask();
}
/** Something was changed: what was read before it no longer counts. */
export const forget = () => early.clear();

let saving: ReturnType<typeof setTimeout> | undefined;
function remember() {
  clearTimeout(saving);
  const { path, urls } = page;
  saving = setTimeout(() => {
    delete known[path];
    known[path] = [...urls];
    known = Object.fromEntries(Object.entries(known).slice(-60));
    try {
      localStorage.setItem(KEY, JSON.stringify(known));
    } catch {
      // Full or refused: the pages only open as before.
    }
  }, WHILE);
}

/* ── The code of the pages ── */

type Load = () => Promise<unknown>;
const pages: { at: RegExp; load: Load; done: boolean }[] = [];
/** `path` as in the routes: "/budget/*?" answers for all that is below it. */
export function announce(path: string, load: Load) {
  const at = new RegExp(`^${path.replace(/\/\*\?$/, "(/.*)?").replace(/:\w+/g, "[^/]+")}/?$`);
  const p = { at, done: false, load: () => load().then((m) => ((p.done = true), m)) };
  pages.push(p);
}

/** The page being opened: its code is asked for while the session is still being checked. */
export const here = () => pages.filter((p) => p.at.test(location.pathname)).forEach((p) => void p.load().catch(() => undefined));

/** The code, then the figures of `to`; null when all is here. */
export function ahead(to: string): { code: Promise<unknown> | null; data: Promise<unknown> | null } {
  const path = pathOf(to);
  if (path === location.pathname) return { code: null, data: null };
  const code = pages.filter((x) => !x.done && x.at.test(path));
  const waits: Promise<unknown>[] = [];
  for (const url of known[path] ?? []) {
    const got = early.get(url);
    if (got && Date.now() - got.at < FRESH) waits.push(got.res);
    else if (Date.now() - (asked.get(url) ?? 0) > 15_000) {
      const res = fetch(url, { credentials: "same-origin" });
      res.catch(() => undefined);
      early.set(url, { at: Date.now(), res });
      waits.push(res);
    }
  }
  return { code: code.length ? Promise.allSettled(code.map((p) => p.load())) : null, data: waits.length ? Promise.allSettled(waits) : null };
}

const linkOf = (e: Event) => {
  const a = (e.target as Element | null)?.closest?.("a");
  return a && a.origin === location.origin && !a.target && !a.pathname.startsWith("/api/") ? a : null;
};

/** Listens to the hand, then brings the code of the other pages while nothing else happens. */
let started = false;
export function startAhead() {
  if (started) return;
  started = true;
  let rest: ReturnType<typeof setTimeout>;
  addEventListener("pointerdown", (e) => void (linkOf(e) && ahead(linkOf(e)!.href)), { capture: true, passive: true });
  addEventListener("focusin", (e) => void (linkOf(e) && ahead(linkOf(e)!.href)));
  addEventListener(
    "pointerover",
    (e) => {
      clearTimeout(rest);
      const a = (e as PointerEvent).pointerType === "mouse" ? linkOf(e) : null;
      // Pointed at, not flown over.
      if (a) rest = setTimeout(() => ahead(a.href), 60);
    },
    { passive: true },
  );
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
  const next = () => {
    const p = pages.find((x) => !x.done);
    if (p) void p.load().then(() => idle(next), () => (p.done = true));
  };
  setTimeout(() => idle(next), 2500);
}

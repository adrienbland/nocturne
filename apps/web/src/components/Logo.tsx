import type { LogoAnswers, LogoAsk, LogoFound, LogoKind } from "@nocturne/shared";
import { lazy, memo, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { Monogram } from "./Monogram";

/**
 * The logo of anything that has a name:
 *
 *   <Logo kind="project" name="nocturne" size={32} />            a repository of the dev folder, or "owner/name"
 *   <Logo kind="app" name={c.name} hint={c.image} size={20} />   a container, a service, a portal, a technology
 *   <Logo kind="brand" name="Netflix" size={32} />               a shop, a subscription
 *
 * `hint`: what else is known (image, project, address). `pick`: a button that lets another picture be
 * chosen (never inside a link or a button). `label`: read aloud, when the name is not written beside it.
 * The server answers for all the logos of a page at once; until one is known, or when there is none, its
 * place is kept, then a monogram is engraved. A logo too dark or too light for the page gets a plate.
 */
export interface LogoProps {
  kind: LogoKind;
  name: string;
  size?: number;
  hint?: string;
  label?: string;
  pick?: boolean;
  className?: string;
}

/* ── What the server said, for every logo of the app ── */

const KEPT = "nocturne.logos";
const keyOf = (a: LogoAsk) => `${a.kind}|${a.name}|${a.hint ?? ""}`;
/** From the last visit: drawn at once, asked again behind. */
const known = new Map<string, LogoFound | null>(read<[string, LogoFound][]>(KEPT, []));
const fresh = new Set<string>();
const wanted = new Map<string, LogoAsk>();
const tries = new Map<string, number>();
const listeners = new Set<() => void>();
let timer = 0;

function read<T>(key: string, none: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? none;
  } catch {
    return none;
  }
}
function keep(key: string, map: Map<string, unknown>) {
  try {
    localStorage.setItem(key, JSON.stringify([...map].filter(([, v]) => v).slice(-400)));
  } catch {
    /* a full storage only costs the next visit a moment */
  }
}
const tell = () => listeners.forEach((l) => l());

function want(a: LogoAsk, wait = 20) {
  const k = keyOf(a);
  if (fresh.has(k) || wanted.has(k)) return;
  wanted.set(k, a);
  timer ||= window.setTimeout(ask, wait);
}
async function ask() {
  timer = 0;
  const asks = [...wanted.values()].slice(0, 200);
  const keys = asks.map(keyOf);
  const again = (list: LogoAsk[]) => {
    for (const a of list) {
      const n = (tries.get(keyOf(a)) ?? 0) + 1;
      tries.set(keyOf(a), n);
      if (n < 4) setTimeout(() => want(a), 3000 * n);
    }
  };
  try {
    const r = await api<LogoAnswers>("/api/logos/resolve", { body: { asks } });
    for (const [k, v] of Object.entries(r.found)) (known.set(k, v), fresh.add(k));
    again(asks.filter((a) => r.later.includes(keyOf(a))));
    for (const k of r.later) if (!known.has(k)) known.set(k, null);
    keep(KEPT, known);
  } catch {
    for (const k of keys) if (!known.has(k)) known.set(k, null);
    again(asks);
  }
  for (const k of keys) wanted.delete(k);
  if (wanted.size) timer ||= window.setTimeout(ask, 20);
  tell();
}
/** After a choice: every logo is asked again. */
export function refreshLogos() {
  fresh.clear();
  tries.clear();
  tell();
}
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export function useLogo(a: LogoAsk): LogoFound | null | undefined {
  const k = keyOf(a);
  const found = useSyncExternalStore(subscribe, () => known.get(k));
  const old = useSyncExternalStore(subscribe, () => !fresh.has(k));
  useEffect(() => {
    if (old && a.name) want({ kind: a.kind, name: a.name.slice(0, 200), ...(a.hint ? { hint: a.hint.slice(0, 600) } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, old]);
  return found;
}

/* ── How a picture looks: read once from its own pixels ── */

interface Look {
  /** Almost all of it is too dark for the night, or too light for paper. */
  tone: "dark" | "light" | "any";
  /** It fills its square: an application icon, whose corners are rounded here. */
  tile: boolean;
}
const LOOKS = "nocturne.logo-looks";
const looks = new Map<string, Look>(read<[string, Look][]>(LOOKS, []));

function look(img: HTMLImageElement): Look {
  const N = 24;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g || !img.naturalWidth) return { tone: "any", tile: false };
  const k = N / Math.max(img.naturalWidth, img.naturalHeight);
  const [w, h] = [img.naturalWidth * k, img.naturalHeight * k];
  g.drawImage(img, (N - w) / 2, (N - h) / 2, w, h);
  const p = g.getImageData(0, 0, N, N).data;
  let all = 0;
  let dark = 0;
  let light = 0;
  const linear = (v: number) => (v / 255) ** 2.2;
  for (let i = 0; i < p.length; i += 4) {
    const a = p[i + 3]! / 255;
    if (a < 0.1) continue;
    const l = 0.2126 * linear(p[i]!) + 0.7152 * linear(p[i + 1]!) + 0.0722 * linear(p[i + 2]!);
    all += a;
    // Under 2.2 to 1 against the night, or against paper.
    if (l < 0.072) dark += a;
    if (l > 0.36) light += a;
  }
  const solid = (x: number, y: number) => p[(y * N + x) * 4 + 3]! > 200;
  const e = N - 1;
  const tile = all > N * N * 0.8 && [[N / 2, 0], [N / 2, e], [0, N / 2], [e, N / 2]].every(([x, y]) => solid(x!, y!));
  return { tone: !all ? "any" : dark / all > 0.6 ? "dark" : light / all > 0.75 ? "light" : "any", tile };
}

/* The night's plate is ivory, paper's is ink: the theme turns the colour over by itself. */
const PLATE = {
  dark: "[:root:not([data-theme=ivory])_&]:bg-ivory-100 [:root:not([data-theme=ivory])_&]:p-[13%]",
  light: "[:root[data-theme=ivory]_&]:bg-ivory-100 [:root[data-theme=ivory]_&]:p-[13%]",
  any: "",
};

function Picture({ id, className, onLost }: { id: string; className: string; onLost: () => void }) {
  const [seen, setSeen] = useState<Look | undefined>(() => looks.get(id));
  return (
    <span className={`absolute inset-0 rounded-[24%] ${seen && !seen.tile ? PLATE[seen.tone] : ""} ${className}`}>
      <img
        src={`/api/logos/file/${id}`}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className={`size-full object-contain ${seen?.tile ? "rounded-[24%] shadow-[0_0_0_1px_rgb(242_237_227/0.1)]" : ""}`}
        onError={onLost}
        onLoad={(e) => {
          if (seen) return;
          // The same picture elsewhere on the page may have been read first: this one still needs its plate.
          const l = looks.get(id) ?? look(e.currentTarget);
          if (!looks.has(id)) (looks.set(id, l), keep(LOOKS, looks));
          setSeen(l);
        }}
      />
    </span>
  );
}

const Picker = lazy(() => import("./LogoPicker"));

export const Logo = memo(function Logo({ kind, name, size = 32, hint, label, pick, className = "" }: LogoProps) {
  const t = useT();
  const found = useLogo({ kind, name, hint });
  const [lost, setLost] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const drawn = found && found.id !== lost ? found : null;
  const face = (
    <span className={`relative inline-block shrink-0 select-none align-middle ${pick ? "" : className}`} style={{ width: size, height: size }} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      {drawn ? (
        <>
          <Picture key={drawn.id} id={drawn.id} className={drawn.light ? "[:root[data-theme=ivory]_&]:hidden" : ""} onLost={() => setLost(drawn.id)} />
          {drawn.light && <Picture key={drawn.light} id={drawn.light} className="hidden [:root[data-theme=ivory]_&]:block" onLost={() => setLost(drawn.id)} />}
        </>
      ) : found === undefined ? (
        <span className="absolute inset-0 rounded-[24%] bg-ivory-100/[.05]" />
      ) : (
        <Monogram name={name.split("/").at(-1)!} size={size} />
      )}
    </span>
  );
  if (!pick) return face;
  return (
    <>
      <button type="button" className={`group/logo relative shrink-0 rounded-[24%] ${className}`} aria-label={t("logos.change", { name })} title={t("logos.change", { name })} onClick={() => setPicking(true)}>
        {face}
        <span className="absolute inset-0 rounded-[24%] shadow-[0_0_0_2px_#9A958D] opacity-0 transition-opacity group-hover/logo:opacity-100" aria-hidden="true" />
      </button>
      {picking && (
        <Suspense fallback={null}>
          <Picker kind={kind} name={name} hint={hint} onClose={() => setPicking(false)} />
        </Suspense>
      )}
    </>
  );
});

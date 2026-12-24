import { useEffect } from "react";
import { typing, type Life } from "../alive";
import { grains, play, type Grain } from "../stage";

/**
 * What answers the hand, over the whole app: the light that follows the pointer, plates that lean
 * towards it, the ring and the sparks of a press, and blocks that come into place when they are
 * first seen. One set of listeners on the document; nothing runs between two events.
 */
const EASE = "cubic-bezier(.2,.8,.2,1)";

/** Where the last press was: windows open from there. */
let pressed: { x: number; y: number; when: number } | null = null;
export const lastPress = () => (pressed && performance.now() - pressed.when < 900 ? pressed : null);

export function useTouch(life: Life) {
  useEffect(() => {
    if (!life) return;
    const stops = [press(life), arrivals()];
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) stops.push(pointer(life));
    return () => stops.forEach((s) => s());
  }, [life]);
}

/* ── The light, and the plates that lean ── */

function pointer(life: Life) {
  const lamp = document.createElement("div");
  lamp.className = "air-lamp";
  lamp.setAttribute("aria-hidden", "true");
  document.body.append(lamp);
  let raf = 0;
  let last: PointerEvent | null = null;
  let leaning: HTMLElement | null = null;
  const upright = () => {
    if (leaning) (leaning.style.transform = ""), leaning.removeAttribute("data-lean");
    leaning = null;
  };
  const draw = () => {
    raf = 0;
    const e = last;
    if (!e) return;
    lamp.style.opacity = "1";
    lamp.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`;
    const el = e.target instanceof Element ? e.target : null;
    let plate: HTMLElement | null = null;
    for (let n = el?.closest<HTMLElement>(".panel,.row,.lit"); n; n = n.parentElement?.closest<HTMLElement>(".panel,.row,.lit") ?? null) {
      const b = n.getBoundingClientRect();
      n.style.setProperty("--px", `${(e.clientX - b.left).toFixed()}px`);
      n.style.setProperty("--py", `${(e.clientY - b.top).toFixed()}px`);
      if (!plate && n.classList.contains("panel")) plate = n;
    }
    if (life < 2) return;
    if (plate !== leaning) {
      upright();
      if (plate && leans(plate)) (leaning = plate).dataset.lean = "";
    }
    if (!leaning) return;
    const w = leaning.offsetWidth;
    const h = leaning.offsetHeight;
    const x = Number.parseFloat(leaning.style.getPropertyValue("--px")) / w - 0.5;
    const y = Number.parseFloat(leaning.style.getPropertyValue("--py")) / h - 0.5;
    leaning.style.transform = `perspective(900px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg) translateY(-3px)`;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    last = e;
    raf ||= requestAnimationFrame(draw);
  };
  const out = () => {
    upright();
    lamp.style.opacity = "0";
  };
  document.addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", out);
  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener("pointermove", move);
    document.documentElement.removeEventListener("pointerleave", out);
    upright();
    lamp.remove();
  };
}
/** Small plates only, and none one writes in or that holds a floating thing. */
function leans(p: HTMLElement) {
  if (p.offsetWidth > 560 || p.offsetHeight > 480 || p.style.transform || p.closest("[role=dialog],[role=menu],.relic-turn")) return false;
  return !p.querySelector("input,textarea,select,canvas,.fixed,[aria-expanded=true],[draggable=true]");
}

/* ── The press ── */

function press(life: Life) {
  const down = (e: PointerEvent) => {
    pressed = { x: e.clientX, y: e.clientY, when: performance.now() };
    const el = e.target instanceof Element ? e.target.closest("button,a,summary,[role=button],[role=tab],[role=radio],[role=switch],[role=menuitem]") : null;
    if (!el || e.button || el.matches(":disabled")) return;
    const strong = el.matches(".pill-red,.pill-ivory");
    const ring = document.createElement("i");
    ring.className = "air-ring";
    ring.style.left = `${e.clientX}px`;
    ring.style.top = `${e.clientY}px`;
    document.body.append(ring);
    const size = strong ? 3.4 : 1.9;
    ring.animate([{ transform: "scale(.2)", opacity: 0.95 }, { transform: `scale(${size})`, opacity: 0 }], { duration: strong ? 520 : 380, easing: EASE }).finished.catch(() => undefined).then(() => ring.remove());
    if (strong && life === 2) sparks(e.clientX, e.clientY, el.matches(".pill-red") ? ["#F7B27C", "#F0707F", "#F2EDE3"] : ["#F2EDE3", "#C9C3B6"]);
  };
  document.addEventListener("pointerdown", down, { passive: true, capture: true });
  return () => document.removeEventListener("pointerdown", down, { capture: true });
}
/** A blow: sparks thrown up and falling. */
export function sparks(x: number, y: number, colors: string[], n = 16) {
  const list: Grain[] = Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6;
    const v = 90 + Math.random() * 230;
    const all = 0.35 + Math.random() * 0.4;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: all, all, size: 0.9 + Math.random() * 1.5, color: colors[i % colors.length]! };
  });
  play((g, _t, dt) => grains(g, list, dt, { fall: 620, drag: 1.2, glow: true }), 2);
}

/* ── Blocks coming into place ── */

const BLOCKS = ".panel,.paper,.row,.chart,.figure,h2.title,[role=meter],article,.arrive";

function arrivals() {
  const page = document.getElementById("page");
  if (!page) return () => undefined;
  const known = new WeakSet<Element>();
  /** A block only comes in after a gesture: what a refresh of the data puts back is simply there. */
  let fresh = performance.now() + 1600;
  const wake = () => (fresh = performance.now() + 1600);
  const seen = new IntersectionObserver(
    (list) => {
      const now = list.filter((e) => e.isIntersecting);
      now.forEach((e) => seen.unobserve(e.target));
      come(now.map((e) => e.target));
    },
    { rootMargin: "0px 0px -4% 0px" },
  );
  const take = (roots: Element[]) => {
    const all = roots.flatMap((r) => (r.isConnected ? [...(r.matches(BLOCKS) ? [r] : []), ...r.querySelectorAll(BLOCKS)] : [])).filter((e) => !known.has(e) && e.closest("main"));
    if (!all.length) return;
    all.forEach((e) => known.add(e));
    if (performance.now() > fresh || typing() || all.length > 600) return;
    const visible: Element[] = [];
    for (const e of all) {
      const b = e.getBoundingClientRect();
      if (b.top < innerHeight && b.bottom > 0) visible.push(e);
      else if (b.height) seen.observe(e);
    }
    come(visible);
  };
  const changes = new MutationObserver((list) => take(list.flatMap((m) => [...m.addedNodes].filter((n): n is Element => n instanceof Element))));
  changes.observe(page, { childList: true, subtree: true });
  take([page]);
  document.addEventListener("click", wake, { capture: true, passive: true });
  window.addEventListener("popstate", wake);
  document.addEventListener("keydown", wake, { capture: true, passive: true });
  return () => {
    changes.disconnect();
    seen.disconnect();
    document.removeEventListener("click", wake, { capture: true });
    window.removeEventListener("popstate", wake);
    document.removeEventListener("keydown", wake, { capture: true });
  };
}

/** Each kind of block has its own way in; those of one parent follow each other. */
function come(list: Element[]) {
  const turn = new Map<Element | null, number>();
  let blocks = 0;
  for (const el of list) {
    if (!(el instanceof HTMLElement)) continue;
    const i = turn.get(el.parentElement) ?? 0;
    turn.set(el.parentElement, i + 1);
    if (i > 14) continue;
    const go = (frames: Keyframe[], duration: number, delay = 0) => el.animate(frames, { duration, delay, easing: EASE, fill: "backwards" });
    if (el.matches(".chart")) el.querySelectorAll(":scope > svg").forEach((s) => s.animate([{ clipPath: "inset(-30px 100% -30px -30px)" }, { clipPath: "inset(-30px -30px -30px -30px)" }], { duration: 900, delay: 140, easing: "cubic-bezier(.4,0,.2,1)", fill: "backwards" }));
    else if (el.matches("[role=meter]")) {
      const bar = el.children[1] as HTMLElement | undefined;
      if (bar?.style.transform) bar.animate([{ transform: "scaleX(0)" }, { transform: bar.style.transform }], { duration: 800, delay: 120 + i * 50, easing: EASE, fill: "backwards" });
    } else if (el.matches(".figure")) count(el);
    else if (el.matches("h2")) go([{ clipPath: "inset(-20% 100% -20% 0)", transform: "translateX(-12px)" }, { clipPath: "inset(-20% -5% -20% 0)", transform: "none" }], 460);
    else if (el.matches(".row")) go([{ opacity: 0, transform: "translateX(-20px)" }, { opacity: 1, transform: "none" }], 360, 60 + i * 34);
    else if (el.matches(".paper")) go([{ opacity: 0, transform: "perspective(1200px) translateY(34px) rotateX(-24deg)", transformOrigin: "50% 100%" }, { opacity: 1, transform: "perspective(1200px)", transformOrigin: "50% 100%" }], 620);
    else if (!el.style.transform) go([{ opacity: 0, transform: "translateY(30px) scale(.982)" }, { opacity: 1, transform: "none" }], 520, Math.min(blocks++, 7) * 55);
  }
}

/** A whole number runs up to its value, once; anything else rises from behind its line. */
function count(el: HTMLElement) {
  const node = el.childNodes.length === 1 && el.firstChild instanceof Text ? el.firstChild : null;
  const text = node?.nodeValue ?? "";
  const end = /^\d{1,3}(?:[\s\u202f\u00a0]?\d{3})*$/.test(text) ? Number(text.replace(/\D/g, "")) : 0;
  if (!node || end < 8) {
    el.animate([{ clipPath: "inset(0 -10% 100% -10%)", transform: "translateY(45%)" }, { clipPath: "inset(-10% -10% -20% -10%)", transform: "none" }], { duration: 480, delay: 80, easing: EASE, fill: "backwards" });
    return;
  }
  const gap = /[^\d]/.exec(text)?.[0] ?? "";
  const write = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, gap);
  const start = performance.now();
  // Its place is kept: the page does not move while it runs.
  let mine = text;
  const step = (now: number) => {
    // The page has written something else meanwhile: it is right.
    if (node.nodeValue !== mine || !el.isConnected) return;
    const f = Math.min(1, (now - start) / 700);
    node.nodeValue = mine = f < 1 ? write(end * (1 - (1 - f) ** 3)) : text;
    if (f < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

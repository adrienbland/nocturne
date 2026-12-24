import type { ExamItem, LibraryUnit, LibraryUnitSummary } from "@nocturne/shared";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { unitMissing } from "../../lib/badges";
import { daysUntil, fmtShortDate, todayLocal } from "../../lib/date";
import { calmMotion } from "../../lib/transition";
import { useWidth } from "../charts";
import { Icon, type IconName } from "../Icon";
import { KindPicker } from "../Library";
import { useOverlay } from "../Overlay";
import { FileView, ViewerActions, type ViewerTarget } from "../Viewer";
import { markRead, readAt } from "./library";
import { skinOf } from "./Shelves";
import "./codex.css";

/* ── The road of a prosit ──────────────────────────────────── */

interface Stop {
  key: "subject" | "aller" | "note" | "workshop" | "return" | "revision" | "exam";
  icon: IconName;
  done: boolean;
  /** Missing by now: it is said, and pressing it opens the way to add it. */
  late?: boolean;
  /** Under its name: a date, a share. */
  sub?: string;
  act: () => void;
}

/** From the subject to the exam: set in gold what is behind, etched what is ahead, the lamp where one stands. */
export function Road({ unit: u, ready, exam, onOpen, onAdd, onBench, onExam }: {
  unit: LibraryUnit;
  ready: number | null;
  exam?: ExamItem;
  onOpen: (f: (x: LibraryUnit) => ViewerTarget | undefined) => void;
  onAdd: () => void;
  onBench: () => void;
  onExam: (id?: string) => void;
}) {
  const t = useT();
  const [box, w] = useWidth<HTMLDivElement>();
  const today = todayLocal();
  const { startsOn: s, endsOn: e } = u.dates;
  const file = (...kinds: string[]) => (x: LibraryUnit): ViewerTarget | undefined => {
    const f = x.files.find((y) => kinds.includes(y.kind));
    return f && { root: f.root, path: f.path, name: f.name, preview: f.preview, kind: f.kind };
  };
  const missing = unitMissing({ ...u, startsOn: s, endsOn: e });
  const shops = u.files.filter((f) => f.kind === "workshop").length;
  const hasAller = !!file("aller")(u);
  const day = (d: string | null) => (d ? fmtShortDate(d) : undefined);
  const stops: Stop[] = [
    { key: "subject", icon: "file", done: u.hasSubject, late: missing.includes("subject"), act: () => (u.hasSubject ? onOpen(file("subject")) : onAdd()) },
    { key: "aller", icon: "play", done: hasAller || (!!s && s <= today), sub: day(s), act: () => (hasAller ? onOpen(file("aller")) : onAdd()) },
    ...(shops ? [{ key: "workshop", icon: "flask", done: true, sub: shops > 1 ? String(shops) : undefined, act: () => onOpen(file("workshop")) } as Stop] : []),
    { key: "note", icon: "note", done: u.noteCount > 0, late: missing.includes("note"), act: () => onOpen((x) => x.notes[0] && { root: "vault", path: x.notes[0].path, name: x.notes[0].title, preview: "markdown" }) },
    { key: "return", icon: "check", done: u.hasReturn, late: missing.includes("return"), sub: day(e), act: () => (u.hasReturn ? onOpen(file("return")) : onAdd()) },
    { key: "revision", icon: "grimoire", done: (ready ?? 0) >= 0.75, sub: ready === null ? undefined : `${Math.round(ready * 100)} %`, act: onBench },
    { key: "exam", icon: "exam", done: !!exam && Date.parse(exam.startsAt) < Date.now(), sub: exam ? day(exam.startsAt.slice(0, 10)) : undefined, act: () => onExam(exam?.id) },
  ];
  const here = stops.findIndex((x) => !x.done);
  const n = stops.length;
  const wide = w >= 620;
  const H = wide ? 92 : n * 62 + 6;
  const at = stops.map((_, i): [number, number] => (wide ? [(w * (i + 0.5)) / n, i % 2 ? 62 : 32] : [i % 2 ? 44 : 28, 32 + i * 62]));
  const leg = (i: number) => {
    const [a, b] = [at[i]!, at[i + 1]!];
    return wide ? `M${a[0]} ${a[1]}C${(a[0] + b[0]) / 2} ${a[1]} ${(a[0] + b[0]) / 2} ${b[1]} ${b[0]} ${b[1]}` : `M${a[0]} ${a[1]}C${a[0]} ${(a[1] + b[1]) / 2} ${b[0]} ${(a[1] + b[1]) / 2} ${b[0]} ${b[1]}`;
  };
  return (
    <section className="mb-12" aria-label={t("road.title")}>
      <div ref={box} className="road" data-wide={wide || undefined} style={{ height: wide ? H + 62 : H }}>
        {w > 0 && (
          <svg className="absolute inset-x-0 top-0" width={w} height={H} aria-hidden="true">
            {stops.slice(0, -1).map((x, i) => {
              const walked = x.done && stops[i + 1]!.done;
              return <path key={i} d={leg(i)} className={walked ? "road-gold" : "road-dark"} pathLength={walked ? 1 : undefined} style={{ animationDelay: `${i * 70}ms` }} />;
            })}
          </svg>
        )}
        <ol>
          {w > 0 &&
            stops.map((x, i) => (
              <li key={x.key}>
                <button
                  type="button"
                  className="road-stop"
                  data-done={x.done || undefined}
                  data-late={x.late || undefined}
                  data-here={i === here || undefined}
                  style={{ left: at[i]![0], top: at[i]![1] }}
                  onClick={x.act}
                  title={!x.done && ["subject", "return"].includes(x.key) ? t("road.add") : undefined}
                >
                  <span className="road-coin">
                    <Icon name={x.icon} className="size-5" />
                  </span>
                  <span className="road-words" style={wide ? { top: H - at[i]![1] + 4 } : undefined}>
                    <span className="block text-[14.5px] font-semibold leading-tight">{t(`road.${x.key}` as MessageKey)}</span>
                    <span className="num block text-[13px] text-ivory-400">{x.late ? t("road.missing") : (x.sub ?? (x.done ? "" : t("road.notYet")))}</span>
                  </span>
                </button>
              </li>
            ))}
        </ol>
      </div>
      {missing.length > 0 && (
        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14.5px] text-ivory-200">
          <span className="min-w-0">{missing.map((m) => t(`badge.missingHelp.${m}` as MessageKey)).join(" ")}</span>
          <button className="pill-line" onClick={onAdd}>
            {t("import.addHere")}
          </button>
        </p>
      )}
    </section>
  );
}

/** The exam a unit counts for: the next one of its block, else the last. */
export const examOf = (group: number | null, exams?: ExamItem[]) => {
  const mine = (exams ?? []).filter((e) => e.group === group && group !== null).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return mine.find((e) => daysUntil(e.startsAt) >= 0) ?? mine.at(-1);
};

/* ── Its neighbours on the shelf ───────────────────────────── */

export function Neighbours({ units, id }: { units: LibraryUnitSummary[]; id: string }) {
  const t = useT();
  const i = units.findIndex((u) => u.id === id);
  if (i < 0) return null;
  const one = (u: LibraryUnitSummary | undefined, dir: "prev" | "next") =>
    u ? (
      <Link href={`/courses/${u.id}`} className="neighbour" data-dir={dir} style={{ "--skin": skinOf(u) } as CSSProperties}>
        <span className="neighbour-n figure" aria-hidden="true">
          {u.number}
        </span>
        <span className="min-w-0">
          <span className="block text-[13px] text-ivory-400">{t(`codex.${dir}` as MessageKey)}</span>
          <span className="title block break-words text-[16px] leading-snug text-ivory-50" data-carry>
            {u.title || u.label}
          </span>
        </span>
      </Link>
    ) : (
      <span />
    );
  return (
    <nav className="mt-14 grid gap-4 border-t border-ivory-100/10 pt-6 sm:grid-cols-2" aria-label={t("codex.neighbours")}>
      {one(units[i - 1], "prev")}
      {one(units[i + 1], "next")}
    </nav>
  );
}

/* ── The page one reads ────────────────────────────────────── */

/** Only while the page fills the screen: Escape, Tab, the page behind. */
function Held({ box, onClose }: { box: RefObject<HTMLElement | null>; onClose: () => void }) {
  useOverlay(box, onClose);
  return null;
}

/**
 * The reader: a page in the book, or the whole screen (F). It opens where it was left, says how far
 * one is, lists the parts of a note, and gives the next document at the end.
 */
export function Reader({ target, unit, vault, phone, next, onPick, onClose, onKind, children }: {
  target: ViewerTarget;
  unit: { id: string; label: string };
  vault?: string | null;
  phone: boolean;
  next?: ViewerTarget;
  onPick: (x: ViewerTarget) => void;
  onClose: () => void;
  onKind: () => void;
  children?: ReactNode;
}) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const ribbon = useRef<HTMLSpanElement>(null);
  const [big, setBig] = useState(false);
  const [parts, setParts] = useState<{ text: string; el: HTMLElement; deep: boolean }[]>([]);
  const [listing, setListing] = useState(false);
  const full = phone || big;
  const share = () => {
    const el = scroll.current;
    if (!el) return 0;
    const room = el.scrollHeight - el.clientHeight;
    return room < 40 ? 0 : Math.min(1, el.scrollTop / room);
  };

  // Where it was left: found again once the pages have their height, unless one has already moved.
  useLayoutEffect(() => {
    const el = scroll.current;
    const body = inner.current;
    if (!el || !body) return;
    const want = readAt(target.root, target.path);
    let settled = !want || want > 0.97;
    let moved = false;
    let save = 0;
    el.scrollTop = 0;
    if (ribbon.current) ribbon.current.style.transform = "scaleY(0)";
    const keep = () => {
      if (!settled) return;
      const at = share();
      if (moved) markRead({ unitId: unit.id, unit: unit.label, name: target.name, root: target.root, path: target.path, preview: target.preview, at });
    };
    const grown = () => {
      if (!settled && el.scrollHeight - el.clientHeight > 60) el.scrollTop = want * (el.scrollHeight - el.clientHeight);
      const heads = target.preview === "markdown" ? [...body.querySelectorAll<HTMLElement>("article h1, article h2, article h3")] : [];
      const top = Math.min(...heads.map((h) => Number(h.tagName[1])));
      setParts((old) => (old.length === heads.length && old.every((p, i) => p.el === heads[i]) ? old : heads.map((h) => ({ text: h.textContent ?? "", el: h, deep: Number(h.tagName[1]) > top }))));
    };
    const hand = () => {
      settled = true;
      moved = true;
    };
    const roll = () => {
      if (ribbon.current) ribbon.current.style.transform = `scaleY(${share()})`;
      clearTimeout(save);
      save = window.setTimeout(keep, 350);
    };
    const ro = new ResizeObserver(grown);
    ro.observe(body);
    const off = window.setTimeout(() => (settled = true), 4000);
    const hands = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    hands.forEach((k) => el.addEventListener(k, hand, { passive: true }));
    el.addEventListener("scroll", roll, { passive: true });
    return () => {
      ro.disconnect();
      clearTimeout(off);
      clearTimeout(save);
      keep();
      hands.forEach((k) => el.removeEventListener(k, hand));
      el.removeEventListener("scroll", roll);
      setParts([]);
      setListing(false);
    };
    // The page is laid out again when it takes the screen: it stays at the same line.
  }, [target.root, target.path, target.name, target.preview, unit.id, unit.label, big]);

  // It opens like a page brought closer.
  const flip = useRef<DOMRect | null>(null);
  const turn = useCallback(() => {
    flip.current = box.current?.getBoundingClientRect() ?? null;
    // Remembered before the size changes.
    if (share() > 0) markRead({ unitId: unit.id, unit: unit.label, name: target.name, root: target.root, path: target.path, preview: target.preview, at: share() });
    setBig((b) => !b);
  }, [target, unit.id, unit.label]);
  useLayoutEffect(() => {
    const from = flip.current;
    const el = box.current;
    flip.current = null;
    if (!from || !el || calmMotion()) return;
    const to = el.getBoundingClientRect();
    el.animate(
      [{ transformOrigin: "0 0", transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` }, { transformOrigin: "0 0", transform: "none" }],
      { duration: 300, easing: "cubic-bezier(.2,.85,.25,1)" },
    );
  }, [big]);
  useEffect(() => {
    if (phone) return;
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "f" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable], [role=dialog]:not(.reader)")) return;
      if (!big && document.querySelector("[role=dialog]")) return;
      e.preventDefault();
      turn();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [phone, big, turn]);
  const leave = phone ? onClose : turn;
  return (
    <div ref={box} tabIndex={-1} className={`reader night ${phone ? "animate-sheet-up" : ""}`} data-full={full || undefined} {...(full ? { role: "dialog", "aria-modal": true, "aria-label": target.name } : {})}>
      {full && <Held box={box} onClose={leave} />}
      <div className="reader-bar">
        {full && (
          <button className="pill-ghost size-10 shrink-0 px-0" onClick={leave} aria-label={t("common.close")}>
            <Icon name="back" className="size-[18px]" />
          </button>
        )}
        <p className="min-w-0 flex-1 truncate text-[14.5px] font-semibold text-ivory-50" title={target.name}>
          {target.name}
        </p>
        {parts.length > 2 && (
          <button className="pill-ghost" onClick={() => setListing((v) => !v)} aria-expanded={listing}>
            <Icon name="contracts" className="size-[18px]" />
            <span className="hidden xl:inline">{t("codex.parts")}</span>
            <span className="sr-only xl:hidden">{t("codex.parts")}</span>
          </button>
        )}
        {target.root === "courses" && target.kind && (
          <span className="hidden sm:block">
            <KindPicker path={target.path} kind={target.kind} onChanged={onKind} />
          </span>
        )}
        <ViewerActions target={target} obsidianVault={vault} />
        {!phone && (
          <button className="pill-line" onClick={turn} title={t("codex.bigHint")}>
            {t(big ? "codex.small" : "codex.big")}
          </button>
        )}
      </div>
      {listing && (
        <ol className="reader-parts scrollbar-thin">
          {parts.map((p, i) => (
            <li key={i}>
              <button
                className={`w-full rounded px-3 py-1.5 text-left text-[14.5px] leading-snug hover:bg-ivory-100/10 ${p.deep ? "pl-7 text-ivory-300" : "font-semibold text-ivory-50"}`}
                onClick={() => {
                  setListing(false);
                  p.el.scrollIntoView({ block: "start", behavior: calmMotion() ? "auto" : "smooth" });
                }}
              >
                {p.text}
              </button>
            </li>
          ))}
        </ol>
      )}
      <span className="reader-ribbon" aria-hidden="true">
        <span ref={ribbon} />
      </span>
      <div ref={scroll} className="scrollbar-thin reader-scroll" tabIndex={0} role="region" aria-label={target.name}>
        <div ref={inner} className={full && !phone ? "mx-auto max-w-[70rem]" : ""} key={target.preview === "pdf" || target.preview === "office" ? `${target.path}-${big}` : target.path}>
          <FileView target={target} />
          {children}
          {next && (
            <button type="button" className="reader-next" onClick={() => onPick(next)}>
              <span className="text-[13px] text-ivory-400">{t("codex.after")}</span>
              <span className="title block break-words text-[17px] text-ivory-50">{next.name}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

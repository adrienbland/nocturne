import type { LibraryGroup, LibraryOverview, LibraryUnitSummary } from "@nocturne/shared";
import { useMemo, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { unitIsNew, unitMissing, useSeen } from "../../lib/badges";
import { daysUntil, fmtAgo, fmtDateTime, fmtShortDate } from "../../lib/date";
import { useDropTarget } from "../../lib/dnd";
import { calmMotion } from "../../lib/transition";
import { useMinWidth } from "../../lib/ui";
import { useMenu } from "../ContextMenu";
import { Dot } from "../Dot";
import { Icon } from "../Icon";
import { pickFiles, useLibraryOps } from "../LibraryMenus";
import { MasteryChip, useMasteries, type Mastery } from "../Revision";
import { Segmented } from "../ui";
import { currentUnit, isBound, keeps, reads, unitsOf, type ShelfFilter } from "./library";
import "./shelves.css";

type Send = (f: File[], unit?: string) => Promise<void>;

/* The leathers, one family a block. */
const SKINS = [
  ["#5a1722", "#491019", "#6b202b"],
  ["#263a30", "#1e2f27", "#30463a"],
  ["#6b4a26", "#58391b", "#7c5830"],
  ["#2b3440", "#222932", "#36414f"],
  ["#54452f", "#443722", "#63533a"],
];
const mix = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
/** The leather a unit is bound in: the same on the shelf and once open. */
export const skinOf = (u: { id: string; group: number | null }) => SKINS[((u.group ?? 6) + 4) % SKINS.length]![mix(u.id) % 3]!;

/** All the blocks as bookshelves; the filter sends the other books back into the dark. */
export function Shelves({ library, send }: { library: LibraryOverview; send: Send }) {
  const t = useT();
  const masteries = useMasteries().data?.units;
  const [filter, setFilter] = useState<ShelfFilter>("all");
  const now = useMemo(() => currentUnit(library), [library]);
  /* The shelf in use at eye level, those already read under it, those to come last. */
  const groups = useMemo(() => {
    const at = now?.group ?? null;
    const rank = (g: LibraryGroup) => (g.number === null ? 1e6 : at === null ? g.number : g.number <= at ? at - g.number : 100 + g.number);
    return [...library.groups].sort((a, b) => rank(a) - rank(b));
  }, [library, now]);
  const all = unitsOf(library);
  const count = (f: ShelfFilter) => all.filter((u) => keeps(f, u, masteries?.[u.id])).length;
  /* Arrows walk the books; up and down go to the one above or below. */
  const walk = (e: KeyboardEvent<HTMLDivElement>) => {
    const here = (e.target as HTMLElement).closest<HTMLElement>(".book");
    if (!here || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    const books = [...e.currentTarget.querySelectorAll<HTMLElement>(".book")];
    const a = here.getBoundingClientRect();
    let to: HTMLElement | undefined;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") to = books[books.indexOf(here) + (e.key === "ArrowLeft" ? -1 : 1)];
    else {
      const up = e.key === "ArrowUp";
      const far = (b: HTMLElement) => {
        const r = b.getBoundingClientRect();
        const dy = up ? a.bottom - r.bottom : r.bottom - a.bottom;
        return dy < 20 ? Infinity : dy * 10 + Math.abs(r.left - a.left);
      };
      to = books.reduce<HTMLElement | undefined>((m, b) => (far(b) < (m ? far(m) : Infinity) ? b : m), undefined);
    }
    if (!to) return;
    e.preventDefault();
    to.querySelector("a")?.focus();
  };
  return (
    <section aria-label={t("shelf.title")}>
      <div className="mb-7 flex flex-wrap items-center gap-x-6 gap-y-3">
        <h2 className="title text-[22px] text-ivory-50">{t("shelf.title")}</h2>
        <Segmented
          label={t("shelf.filter")}
          value={filter}
          onChange={setFilter}
          className="max-w-full overflow-x-auto scrollbar-none"
          options={(["all", "todo", "missing", "revise"] as const).map((f) => [
            f,
            <span key={f}>
              {t(`shelf.f.${f}`)} <span className="num text-[12.5px] font-normal opacity-70">{count(f)}</span>
            </span>,
          ])}
        />
        <p className="ml-auto text-[13px] text-ivory-500 max-lg:hidden">{t("shelf.keys")}</p>
      </div>
      <div className="space-y-12" onKeyDown={walk}>
        {groups.map((g) => (
          <Bay key={g.number ?? "none"} group={g} send={send} now={now} filter={filter} masteries={masteries} />
        ))}
      </div>
    </section>
  );
}

function Bay({ group, send, now, filter, masteries }: { group: LibraryGroup; send: Send; now?: LibraryUnitSummary; filter: ShelfFilter; masteries?: Record<string, Mastery> }) {
  const t = useT();
  const wide = useMinWidth(768);
  const [over, setOver] = useState<string | null>(null);
  const units = group.units.filter((u) => u.number !== null);
  const general = group.units.find((u) => u.number === null);
  const bound = units.filter(isBound).length;
  const files = group.units.reduce((n, u) => n + u.fileCount, 0);
  const current = !!now && units.some((u) => u.id === now.id);
  const shown = group.units.find((u) => u.id === over);
  /* The moon that closes the row: pushed, the whole shelf bows, one book after the other. */
  const bow = (e: { currentTarget: HTMLElement }) => {
    if (calmMotion()) return;
    const books = [...(e.currentTarget.parentElement?.querySelectorAll<HTMLElement>(".book > a") ?? [])].reverse();
    books.forEach((b, i) =>
      b.animate([{ transform: "none" }, { transform: "rotate(-15deg) translateY(1px)", offset: 0.35 }, { transform: "rotate(-13deg)", offset: 0.6 }, { transform: "rotate(3deg)", offset: 0.85 }, { transform: "none" }], { duration: 760, delay: i * 55, easing: "cubic-bezier(.4,0,.3,1)" }),
    );
  };
  return (
    <section className="grid gap-x-7 gap-y-4 lg:grid-cols-[11.5rem_minmax(0,1fr)]" aria-labelledby={`g-${group.number}`}>
      <header className="flex items-end gap-4 lg:flex-col lg:items-start lg:justify-end lg:gap-2 lg:pb-[5.6rem]">
        {group.number !== null && (
          <span aria-hidden="true" className={`figure shrink-0 text-[clamp(4.6rem,9vw,8.4rem)] !leading-[0.78] ${bound || current ? "text-ivory-50" : "etched"}`}>
            {group.number}
          </span>
        )}
        <h2 id={`g-${group.number}`} className="title min-w-0 break-words text-[clamp(1.15rem,1.7vw,1.4rem)] leading-tight text-ivory-50 lg:mt-3">
          {group.title || group.label || t("courses.other")}
        </h2>
      </header>
      <div className="min-w-0">
        <div className="bay night" data-now={current || undefined} onMouseLeave={() => setOver(null)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(null)}>
          <ul className="bay-niche">
            {units.map((u) => [
              wide && u.id === now?.id && <LadderHere key="ladder" />,
              <Book key={u.id} unit={u} send={send} m={masteries?.[u.id]} now={u.id === now?.id} dim={!keeps(filter, u, masteries?.[u.id])} onOver={setOver} wide={wide} />,
            ])}
            {general && <Book unit={general} send={send} dim={filter !== "all"} onOver={setOver} wide={wide} />}
            {wide && units.length < 7 && (
              <li className="bay-end" aria-hidden="true">
                <span onClick={bow} className="block">
                  <BookEnd />
                </span>
              </li>
            )}
          </ul>
          <div className="bay-plank" aria-hidden="true" />
        </div>
        <div className="bay-card mt-3 max-md:hidden" aria-hidden="true">
          {shown ? <Card key={shown.id} unit={shown} m={masteries?.[shown.id]} /> : (
            <p key="sum" className="flex items-center gap-4 pt-1 text-[14px] text-ivory-400">
              <span className="flex gap-1">
                {units.map((u) => (
                  <span key={u.id} className={`h-3.5 w-[6px] rounded-[1px] ${isBound(u) ? "bg-ivory-200" : "hatch text-ivory-500 shadow-[inset_0_0_0_1px_rgb(var(--ink-550))]"}`} />
                ))}
              </span>
              {t("shelf.sum", { n: bound, m: units.length })} {files > 0 && t("shelf.files", { n: files })}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

const useParts = () => {
  const t = useT();
  return (u: LibraryUnitSummary) => {
    if (u.number === null) return t("courses.items", { n: u.noteCount + u.fileCount });
    const parts = [u.noteCount > 0 && t("courses.parts.note"), u.hasSubject && t("courses.parts.subject"), u.hasReturn && t("courses.parts.return")].filter(Boolean).join(", ");
    return [parts && parts[0]!.toUpperCase() + parts.slice(1), u.fileCount > 0 && t(u.fileCount === 1 ? "courses.file" : "courses.files", { n: u.fileCount }), u.updatedAt && fmtAgo(u.updatedAt)].filter(Boolean).join(", ");
  };
};
const useMissing = () => {
  const t = useT();
  return (u: LibraryUnitSummary) => unitMissing(u).map((m) => t(`badge.missing.${m}` as MessageKey)).join(", ");
};

/** The plate under the shelf: what the book in hand holds. */
function Card({ unit: u, m }: { unit: LibraryUnitSummary; m?: Mastery | null }) {
  const t = useT();
  const missing = useMissing()(u);
  const when = u.startsOn && u.endsOn ? t("shelf.dates", { from: fmtShortDate(u.startsOn), to: fmtShortDate(u.endsOn) }) : "";
  return (
    <div className="flex items-start gap-5">
      <div className="min-w-0 flex-1">
        <p className="title truncate text-[17px] text-ivory-50">
          {u.number === null ? t("courses.general") : `${u.label}, ${u.title || t("courses.noTitle").toLowerCase()}`}
        </p>
        <p className="num mt-0.5 truncate text-[13.5px] text-ivory-400">
          {[useParts()(u), when].filter(Boolean).join(". ")}
          {missing && <span className="ml-3 text-ember-400 capitalize-first inline-block">{missing}</span>}
        </p>
      </div>
      {u.number !== null && <MasteryChip m={m} />}
    </div>
  );
}

function Book({ unit, send, m, now = false, dim, onOver, wide }: { unit: LibraryUnitSummary; send: Send; m?: Mastery | null; now?: boolean; dim: boolean; onOver: (id: string | null) => void; wide: boolean }) {
  const t = useT();
  const ops = useLibraryOps();
  const general = unit.number === null;
  const bound = general || isBound(unit);
  const name = general ? t("courses.general") : `${unit.label}${unit.title ? `, ${unit.title}` : ""}`;
  // Drop here: desktop files go straight into this unit, inbox cards are filed, course files are moved, links are added.
  const drop = useDropTarget({
    onFiles: (f) => void send(f, unit.id),
    onPayload: (p) => (p.t === "inbox" ? void ops.fileInbox(p, unit.id) : void ops.move(p.path, unit.id)),
    accepts: (p) => !(p?.t === "file" && p.unitId === unit.id),
    onUrl: (url, label) => void ops.addLink(unit.id, url, label || undefined),
  });
  const menu = useMenu(() => ops.unitMenu(unit.id, name, () => void pickFiles().then((f) => send(f, unit.id))), name);
  const fresh = unitIsNew(unit, useSeen());
  const missing = useMissing()(unit);
  const parts = useParts()(unit);
  const seed = mix(unit.id);
  const score = m?.bestScore ?? null;
  const cords: [string, boolean, string][] = [
    [t("shelf.cord.subject"), unit.hasSubject, "1.1rem"],
    [t("shelf.cord.note"), unit.noteCount > 0, "1.9rem"],
    [t("shelf.cord.return"), unit.hasReturn, "calc(100% - 3.35rem)"],
  ];
  const style = {
    "--skin": skinOf(unit),
    "--h": `${(14.6 + ((seed >> 5) % 9) * 0.22 + (now ? 0.7 : 0)).toFixed(1)}rem`,
    "--thick": Math.min(1.7, 1 + unit.fileCount * 0.035).toFixed(2),
    "--known": score ?? 0,
    "--lean": (seed >> 3) % 9,
  } as CSSProperties;
  return (
    <li
      className={`book ${general ? "book-box" : ""}`}
      style={style}
      data-etched={bound ? undefined : ""}
      data-dim={dim || undefined}
      data-over={drop.over || undefined}
      onMouseEnter={() => onOver(unit.id)}
      onFocus={() => onOver(unit.id)}
      {...drop.props}
      {...menu}
    >
      <Link
        href={`/courses/${unit.id}`}
        aria-current={now ? "step" : undefined}
        aria-label={[name, now && t("shelf.now"), parts, missing, fresh && t("badge.newFiles"), score !== null && t("shelf.known", { p: Math.round(score * 100) })].filter(Boolean).join(". ")}
        title={drop.over ? t("ops.dropHere", { unit: general ? t("courses.general") : unit.label }) : unit.updatedAt ? fmtDateTime(unit.updatedAt) : undefined}
      >
        {missing && <span className="book-slip" />}
        <span className="book-back" />
        {score !== null && <span className="book-ribbon" />}
        {wide && !general && cords.map(([what, has, top]) => <span key={what} className="book-cord" data-gilt={has || undefined} style={{ top }} />)}
        {fresh && <Dot badge={{ tone: "new", hint: t("badge.newFiles") }} className="absolute right-1.5 top-1.5 z-[3] !size-2.5" />}
        {wide ? (
          <>
            <span className="book-title" style={general ? { inset: "0.4rem" } : undefined}>
              <span data-carry style={general ? { writingMode: "horizontal-tb", transform: "none", fontSize: 13.5 } : undefined}>
                {general ? t("courses.general") : unit.title || t("courses.noTitle")}
              </span>
            </span>
            {!general && <span className={`book-number figure ${bound ? "" : "etched"}`}>{unit.number}</span>}
          </>
        ) : (
          <span className="relative flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-[#f4ead6]">
            {general ? <Icon name="courses" className="size-6 shrink-0 opacity-70" /> : <span className={`figure w-8 shrink-0 text-center text-[2.1rem] ${bound ? "" : "etched"}`}>{unit.number}</span>}
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[15px] font-semibold leading-snug">{general ? t("courses.general") : unit.title || t("courses.noTitle")}</span>
              <span className="num block truncate text-[12.5px] opacity-75">{now ? t("shelf.now") : missing ? <span className="capitalize-first inline-block text-[#f6c48a]">{missing}</span> : parts}</span>
            </span>
            {score !== null && <span className="num pr-6 text-[13px] font-semibold">{Math.round(score * 100)} %</span>}
          </span>
        )}
      </Link>
    </li>
  );
}

function LadderHere() {
  const rungs = Array.from({ length: 9 }, (_, i) => 26 + i * 26);
  return (
    <li className="bay-ladder" aria-hidden="true">
      <svg viewBox="0 0 50 250" className="size-full overflow-visible">
        <path d="M12 6 5 250M38 6 45 250" stroke="#0b0805" strokeWidth="8" strokeLinecap="round" />
        <path d="M12 6 5 250M38 6 45 250" stroke="#8a6338" strokeWidth="5.4" strokeLinecap="round" />
        <path d="M11 6 4 250M37 6 44 250" stroke="#d9b57c" strokeWidth="1.1" />
        {rungs.map((y) => {
          const o = (y / 250) * 7;
          return (
            <g key={y}>
              <path d={`M${12 - o} ${y}H${38 + o}`} stroke="#0b0805" strokeWidth="6.6" />
              <path d={`M${12 - o} ${y}H${38 + o}`} stroke="#7a552e" strokeWidth="4" />
              <path d={`M${12 - o} ${y - 1.4}H${38 + o}`} stroke="#e3c28d" strokeWidth=".9" />
            </g>
          );
        })}
        <path d="M12 8c0-9 5-10 6-4M38 8c0-9 5-10 6-4" fill="none" stroke="#c49b56" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </li>
  );
}
function BookEnd() {
  return (
    <svg viewBox="0 0 70 92" className="h-24 w-[4.6rem]">
      <path d="M2 92V84H50V92Z" fill="#26262b" stroke="#0b0b0d" />
      <path d="M2 84H50" stroke="#cfc9be" />
      <path d="M6 84C6 40 12 16 34 6 26 26 28 46 46 60 34 62 22 74 22 84Z" fill="#3b3a40" stroke="#0b0b0d" strokeWidth="1.4" />
      <path d="M7 84C7 42 13 18 33 7" fill="none" stroke="#f2ede3" strokeWidth="1.3" />
      <path d="M12 80C12 50 16 32 25 22M17 82C16 58 19 42 25 32M20 74C20 62 22 52 26 44" fill="none" stroke="#17171a" strokeWidth="1.5" />
    </svg>
  );
}

/* ── The open book ─────────────────────────────────────────── */

/** Left page: where one is, and the page last read. Right page: what came last. */
export function OpenBook({ library, onAdd }: { library: LibraryOverview; onAdd: (unit: string) => void }) {
  const t = useT();
  const u = currentUnit(library);
  const last = useMemo(() => reads().find((r) => r.at < 0.97), []);
  const missing = useMissing();
  if (!u && !library.recent.length) return null;
  const days = u?.endsOn ? daysUntil(`${u.endsOn}T12:00:00`) : null;
  const start = u?.startsOn ? daysUntil(`${u.startsOn}T12:00:00`) : null;
  const when =
    start !== null && start > 0 ? t(start === 1 ? "open.starts1" : "open.startsN", { n: start }) : days === null ? "" : days < 0 ? t("open.returned", { d: fmtShortDate(u!.endsOn!) }) : days === 0 ? t("open.return0") : days === 1 ? t("open.return1") : t("open.returnN", { n: days });
  return (
    <section className="paper open-book -mx-2 mb-14 sm:mx-0" aria-label={t("open.title")}>
      <div className="flex flex-col items-start">
        {u ? (
          <>
            <p className="text-[14px] text-ivory-300">{[u.label, library.groups.find((g) => g.number === u.group)?.label].filter(Boolean).join(", ")}</p>
            <Link href={`/courses/${u.id}`} className="group mt-1.5 block">
              <h2 className="display title max-w-[16ch] text-[clamp(1.8rem,3.4vw,2.9rem)] !leading-[1.02] text-ivory-50 underline decoration-transparent decoration-[3px] underline-offset-[6px] transition-[text-decoration-color] group-hover:decoration-crimson-500">{u.title || u.label}</h2>
            </Link>
            {when && <p className="voice mt-3 text-[18px] text-ivory-200">{when}</p>}
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
              {([["note", u.noteCount > 0], ["subject", u.hasSubject], ["return", u.hasReturn]] as const).map(([k, has]) => (
                <li key={k} className={`flex items-center gap-2 text-[14.5px] ${has ? "font-semibold text-ivory-50" : "text-ivory-400"}`}>
                  <span className={`h-6 w-4 rounded-[2px] ${has ? "bg-[linear-gradient(90deg,#8a6a2c,#d9b76d_45%,#a97f36)] shadow-[inset_0_0_0_1px_#6b4f1d]" : "hatch text-ivory-500 shadow-[inset_0_0_0_1px_rgb(var(--ivory-500))]"}`} aria-hidden="true" />
                  {t(`shelf.cord.${k}`)}
                  <span className="sr-only">{t(has ? "open.has" : "open.hasNot")}</span>
                </li>
              ))}
            </ul>
            {unitMissing(u).length > 0 && <p className="mt-2 text-[14px] text-crimson-400"><span className="capitalize-first inline-block">{missing(u)}</span></p>}
            <div className="mt-auto flex flex-wrap gap-2.5 pt-6">
              <Link href={last && last.unitId === u.id ? readHref(last) : `/courses/${u.id}`} className="pill-red">
                <Icon name="courses" className="size-4" />
                {t("open.go")}
              </Link>
              <button className="pill-line" onClick={() => onAdd(u.id)}>
                {t("import.addHere")}
              </button>
            </div>
          </>
        ) : (
          <p className="voice text-lg">{t("open.none")}</p>
        )}
      </div>
      <div>
        {last && (
          <Link href={readHref(last)} className="open-line group relative mb-5 flex min-h-12 items-center gap-3 pb-1">
            <MarkGlyph at={last.at} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-ivory-50">{t("open.resume", { name: last.name.replace(/\.\w{1,5}$/, "") })}</span>
              <span className="num block truncate text-[13px] text-ivory-400">{t("open.at", { unit: last.unit, p: Math.round(last.at * 100) })}</span>
            </span>
          </Link>
        )}
        <h2 className="title mb-1 text-[16px] text-ivory-50">{t("courses.recent")}</h2>
        {library.recent.length ? (
          <ul>
            {library.recent.slice(0, last ? 4 : 5).map((r) => (
              <li key={`${r.root}:${r.path}`}>
                <Link href={`/courses/${r.unitId}?f=${encodeURIComponent(`${r.root}:${r.path}`)}`} className="open-line group relative flex min-h-11 items-center gap-3">
                  <Icon name="file" className="size-[17px] shrink-0 text-ivory-400" />
                  <span className="min-w-0 truncate text-[15px] text-ivory-100">{r.name}</span>
                  <span className="shrink-0 text-[13px] text-ivory-400 max-sm:hidden">{r.unitLabel || t("courses.general")}</span>
                  <span className="min-w-3 flex-1 translate-y-1 border-b border-dotted border-ivory-500/60" aria-hidden="true" />
                  <span className="num shrink-0 text-[13px] text-ivory-400" title={fmtDateTime(r.mtime)}>
                    {fmtAgo(r.mtime)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ivory-400">{t("open.noRecent")}</p>
        )}
      </div>
    </section>
  );
}
const readHref = (r: { unitId: string; root: string; path: string }) => `/courses/${r.unitId}?f=${encodeURIComponent(`${r.root}:${r.path}`)}`;
/** A page with its ribbon as low as one has read. */
function MarkGlyph({ at }: { at: number }) {
  return (
    <svg viewBox="0 0 24 30" className="h-9 w-7 shrink-0" aria-hidden="true">
      <path d="M2 2h20v26H2Z" fill="#fffaf0" stroke="#3a3128" strokeWidth="1.300" />
      <path d="M5 7h10M5 11h10M5 15h10M5 19h10M5 23h7" stroke="#3a3128" strokeWidth=".9" opacity=".55" />
      <path d={`M17 1h4v${(5 + at * 21).toFixed(1)}l-2-2.200-2 2.200Z`} fill="#D7263D" />
    </svg>
  );
}

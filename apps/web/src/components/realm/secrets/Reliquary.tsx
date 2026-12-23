import type { Relic, RelicRarity, RpgStat } from "@nocturne/shared";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useT } from "../../../i18n";
import { usePrefs } from "../../../lib/prefs";
import { StatGlyph } from "../../StatGlyph";
import { LoadError, Meter, PageHeader, Segmented, Skeleton, STATS } from "../../ui";
import { useReliquary } from "./queries";
import { RelicArt } from "./RelicArt";
import { RelicView } from "./RelicView";
import { roman, SHELVES } from "./shelves";
import { tale } from "./tales";

type Show = "all" | "found" | "missing";
const RARITIES: RelicRarity[] = ["pewter", "silver", "vermeil", "blood"];

/** The page /relics: a cabinet of niches. A relic opens with its address (/relics#chalice). */
export function Reliquary() {
  const t = useT();
  const { lang } = usePrefs();
  const { data, isError, refetch } = useReliquary();
  const [show, setShow] = useState<Show>("all");
  const [stat, setStat] = useState<RpgStat | "">("");
  const [rarity, setRarity] = useState<RelicRarity | "">("");
  const [open, setOpen] = useState<string | null>(() => location.hash.slice(1) || null);
  const cabinet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = () => setOpen(location.hash.slice(1) || null);
    window.addEventListener("hashchange", h);
    return () => window.removeEventListener("hashchange", h);
  }, []);
  const choose = useCallback((id: string | null) => {
    history.replaceState(history.state, "", id ? `#${id}` : location.pathname);
    setOpen(id);
  }, []);

  const by = useMemo(() => new Map(data?.relics.map((r) => [r.id, r])), [data]);
  const number = useMemo(() => new Map(SHELVES.flatMap(([, ids]) => [...ids]).map((id, i) => [id as string, roman(i + 1)])), []);
  const kept = (r: Relic) => (show === "all" || (show === "found") === !!r.foundAt) && (!stat || r.stat === stat) && (!rarity || (r.rarity === rarity && (!r.secret || !!r.foundAt)));
  const shelves = SHELVES.map(([name, ids]) => [name, ids.map((id) => by.get(id)).filter((r): r is Relic => !!r && kept(r))] as const).filter(([, list]) => list.length);
  const flat = shelves.flatMap(([, l]) => l);

  if (isError) return <LoadError onRetry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-96" />;

  const found = data.relics.filter((r) => r.foundAt);
  const quiet = found.filter((r) => r.secret).length;
  // The one nearest to be given, among those already begun.
  const next = data.relics
    .filter((r) => !r.foundAt && !r.secret && r.progress && r.progress.of > 1 && r.progress.at > 0)
    .sort((a, b) => b.progress!.at / b.progress!.of - a.progress!.at / a.progress!.of)[0];
  const shown = open ? by.get(open) : undefined;

  /** One niche takes Tab; the arrows go from one to the next, by where they stand. */
  const steer = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const from = (e.target as HTMLElement).closest<HTMLElement>(".niche");
    if (!dir || !from) return;
    e.preventDefault();
    const a = from.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let least = Infinity;
    for (const el of cabinet.current!.querySelectorAll<HTMLElement>(".niche")) {
      if (el === from) continue;
      const b = el.getBoundingClientRect();
      const dx = b.left + b.width / 2 - a.left - a.width / 2;
      const dy = b.top - a.top;
      const along = dx * dir[0]! + dy * dir[1]!;
      if (along < 12) continue;
      const cost = along + Math.abs(dir[0] ? dy : dx) * 4;
      if (cost < least) ((least = cost), (best = el));
    }
    best?.focus();
    best?.scrollIntoView({ block: "nearest" });
  };

  return (
    <>
      <PageHeader title={t("relics.title")} lead={t("relics.lead")} />
      <div className="mb-8 grid grid-cols-[minmax(0,1fr)] items-end gap-x-14 gap-y-6 md:grid-cols-2">
        <div>
          <p className="flex items-baseline gap-2.5">
            <span className="figure text-[4.5rem] text-ivory-50">{found.length}</span>
            <span className="voice text-lg text-ivory-300">{t("relics.count", { of: data.relics.length })}</span>
          </p>
          <Meter value={found.length / data.relics.length} label={t("relics.count", { of: data.relics.length })} className="mt-3 h-2" />
          <p className="mt-2.5 text-sm text-ivory-400">{t("relics.secretCount", { n: quiet, of: data.relics.filter((r) => r.secret).length })}</p>
        </div>
        {next && (
          <button className="tap group text-left" onClick={() => choose(next.id)}>
            <span className="text-sm text-ivory-400">{t("relics.next")}</span>
            <span className="title mt-0.5 block text-xl text-ivory-50 underline decoration-ink-600 decoration-1 underline-offset-[6px] group-hover:decoration-crimson-500">{tale(next.id, lang).name}</span>
            <Meter value={next.progress!.at / next.progress!.of} label={tale(next.id, lang).name} tone="ivory" className="mt-3 h-2" />
            <span className="num mt-2.5 block text-sm text-ivory-400">{t("relics.of", { at: next.progress!.at, of: next.progress!.of })}</span>
          </button>
        )}
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Segmented
          label={t("relics.show")}
          value={show}
          onChange={setShow}
          options={[
            ["all", t("relics.all")],
            ["found", t("relics.found")],
            ["missing", t("relics.missing")],
          ]}
        />
        <div className="flex items-center gap-1" role="group" aria-label={t("relics.stat")}>
          {STATS.map((s) => (
            <button key={s} aria-pressed={stat === s} aria-label={t(`stat.${s}`)} title={t(`stat.${s}`)} onClick={() => setStat(stat === s ? "" : s)} className={`grid size-10 place-items-center rounded-full transition-colors ${stat === s ? "bg-ivory-100 text-ink-950" : "text-ivory-400 hover:bg-ivory-100/[.07] hover:text-ivory-50"}`}>
              <StatGlyph stat={s} className="size-4" />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t("relics.rarity")}>
          {RARITIES.map((r) => (
            <button key={r} aria-pressed={rarity === r} onClick={() => setRarity(rarity === r ? "" : r)} className={`flex h-10 items-center gap-2 rounded-full px-3 text-sm transition-colors ${rarity === r ? "bg-ivory-100 text-ink-950" : "text-ivory-400 hover:bg-ivory-100/[.07] hover:text-ivory-50"}`}>
              <Gem rarity={r} />
              {t(`relics.r.${r}`)}
            </button>
          ))}
        </div>
      </div>

      <div ref={cabinet} className="cabinet night" onKeyDown={steer}>
        <Pediment />
        {shelves.length === 0 && <p className="voice px-6 py-20 text-center text-lg text-ivory-300">{t("relics.none")}</p>}
        {shelves.map(([name, list]) => (
          <section key={name} aria-label={t(`relics.s.${name}`)}>
            <h2 className="cabinet-shelf title">
              <span>{t(`relics.s.${name}`)}</span>
              <span className="num text-ivory-400">
                {list.filter((r) => r.foundAt).length}/{list.length}
              </span>
            </h2>
            <ul className="cabinet-row">
              {list.map((r) => (
                <li key={r.id}>
                  <Niche r={r} no={number.get(r.id)!} name={tale(r.id, lang).name} first={r === flat[0]} onOpen={choose} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {shown && <RelicView key="view" relic={shown} no={number.get(shown.id)!} list={flat.length ? flat : data.relics} all={data} onMove={choose} onClose={() => choose(null)} />}
    </>
  );
}

/** One to four facets: how rare. */
export function Gem({ rarity, className = "size-3.5" }: { rarity: RelicRarity; className?: string }) {
  const n = RARITIES.indexOf(rarity);
  return (
    <svg viewBox="0 0 16 16" className={`gem ${className}`} data-rarity={rarity} aria-hidden="true">
      <path d="M8 .8 15.200 8 8 15.200 .8 8Z" />
      <path d={["", "M.8 8H15.200", "M.8 8H15.200M8 .8V15.200", "M.8 8H15.200M8 .8V15.200M4.400 4.400 11.600 11.600M11.600 4.400 4.400 11.600"][n]} className="gem-cut" />
    </svg>
  );
}

function Niche({ r, no, name, first, onOpen }: { r: Relic; no: string; name: string; first: boolean; onOpen: (id: string) => void }) {
  const t = useT();
  const [lit, setLit] = useState(false);
  const empty = r.secret && !r.foundAt;
  const follow = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - box.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - box.top}px`);
  };
  const label = empty ? t("relics.a.empty", { no }) : r.foundAt ? t("relics.a.found", { name, rarity: t(`relics.r.${r.rarity}`) }) : t("relics.a.missing", { name });
  return (
    <button
      className="niche"
      data-state={r.foundAt ? "found" : empty ? "empty" : "missing"}
      data-rarity={r.foundAt ? r.rarity : undefined}
      tabIndex={first ? 0 : -1}
      aria-label={label}
      onClick={() => onOpen(r.id)}
      onPointerEnter={r.foundAt ? (e) => e.pointerType === "mouse" && (follow(e), setLit(true)) : undefined}
      onPointerMove={lit ? follow : undefined}
      onPointerLeave={() => setLit(false)}
      onFocus={(e) => {
        // The one just visited is where Tab comes back to.
        for (const el of e.currentTarget.closest(".cabinet")?.querySelectorAll<HTMLElement>('.niche[tabindex="0"]') ?? []) el.tabIndex = -1;
        e.currentTarget.tabIndex = 0;
      }}
    >
      <Stone empty={empty} found={!!r.foundAt} />
      {!empty && <RelicArt id={r.id} as={r.foundAt ? "solid" : "etched"} className="niche-art" />}
      {lit && (
        <span className="niche-light" aria-hidden="true">
          <RelicArt id={r.id} className="niche-art" />
        </span>
      )}
      {r.worn && <span className="niche-worn">{t("relics.worn")}</span>}
      <span className="niche-no num">{no}</span>
      <span className="niche-name">
        {empty ? <span className="niche-hole" /> : name}
        {!r.foundAt && r.progress && r.progress.of > 1 && (
          <span className="niche-rule" aria-hidden="true">
            <i style={{ width: `${(100 * Math.min(r.progress.at, r.progress.of)) / r.progress.of}%` }} />
          </span>
        )}
      </span>
    </button>
  );
}

const HOLE = "M14 150V66C14 42 36 26 60 8C84 26 106 42 106 66V150Z";
/** The niche: a pointed arch cut in the wall, lit from the upper left, with its ledge. */
function Stone({ empty, found }: { empty: boolean; found: boolean }) {
  return (
    <svg viewBox="0 0 120 168" className="niche-stone" aria-hidden="true">
      <path className="st-arch" d="M6 156V64C6 36 32 20 60 0C88 20 114 36 114 64V156Z" />
      <path className="st-hole" d={HOLE} />
      <path className="st-shade" d="M14 150V66C14 42 36 26 60 8C66 12 72 17 78 21C54 36 34 48 32 72V150Z" />
      <path className="st-far" d="M60 8C84 26 106 42 106 66V150H100V70C100 48 84 34 54 13Z" />
      <path className="st-line" d={HOLE} />
      {found && <path className="st-pool" d="M34 146.500H88M42 143H80M28 149.500H96" />}
      {empty && (
        <>
          <path className="st-web" d="M106 66C98 48 84 32 72 18M106 66C94 58 82 50 66 13M106 66L88 26M106 66L99 42M98 63C97 55 95 50 91 46M89 61C88 48 84 41 78 36M80 56C78 43 75 36 70 27" />
          <path className="st-ring" d="M42 146.500C42 142.500 78 142.500 78 146.500C78 150 42 150 42 146.500Z" />
        </>
      )}
      <path className="st-ledge" d="M2 150H118V160L114 168H6L2 160Z" />
      <path className="st-edge" d="M2 150H118" />
      <path className="st-under" d="M8 163H112" />
    </svg>
  );
}

/** The top of the cabinet: a cornice, two pinnacles, and the raven who counts. */
function Pediment() {
  return (
    <div className="pediment" aria-hidden="true">
      <span />
      <svg viewBox="0 0 320 74">
        <path className="pd-body" d="M0 74V58H70C96 58 112 46 128 30L160 2L192 30C208 46 224 58 250 58H320V74Z" />
        <path className="pd-line" d="M0 58H70C96 58 112 46 128 30L160 2L192 30C208 46 224 58 250 58H320" />
        <path className="pd-fine" d="M0 64H74C102 64 118 52 134 36L160 13L186 36C202 52 218 64 246 64H320M128 30L122 20L134 24M192 30L198 20L186 24" />
        <circle className="pd-moon" cx="160" cy="44" r="13" />
        <path className="pd-lit" d="M160 31A13 13 0 0 0 160 57A18 18 0 0 1 160 31Z" />
        <path className="pd-fine" d="M134 60C140 66 180 66 186 60M100 62L104 68M220 62L216 68" />
      </svg>
      <span />
    </div>
  );
}

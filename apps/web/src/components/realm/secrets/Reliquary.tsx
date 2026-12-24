import type { Relic, RelicRarity, RpgStat } from "@nocturne/shared";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { useT } from "../../../i18n";
import { fmtDayMonth } from "../../../lib/date";
import { toast } from "../../../lib/menu";
import { usePrefs } from "../../../lib/prefs";
import { sound } from "../../../lib/sound";
import { Drawing } from "../../hall/Drawing";
import { monthYear } from "../../hall/data";
import { cloth, CLOTH_BOX } from "../../hall/hoard/chamber";
import { Plinths, wornOf } from "../../hall/hoard/Plinths";
import "../../hall/hoard/hoard.css";
import { StatGlyph } from "../../StatGlyph";
import { LoadError, Meter, PageHeader, SectionTitle, Segmented, Skeleton, STATS } from "../../ui";
import { useReliquary, wear } from "./queries";
import { RelicArt } from "./RelicArt";
import { RelicView } from "./RelicView";
import { roman, SHELVES } from "./shelves";
import { tale } from "./tales";

type Show = "all" | "found" | "missing";
const RARITIES: RelicRarity[] = ["pewter", "silver", "vermeil", "blood"];

/** The page /relics: the strongroom and its shelves. A relic opens with its address (/relics#chalice). */
export function Reliquary() {
  const t = useT();
  const { lang } = usePrefs();
  const { data, isError, refetch } = useReliquary();
  const [show, setShow] = useState<Show>("all");
  const [order, setOrder] = useState<"shelf" | "date">("shelf");
  const [stat, setStat] = useState<RpgStat | "">("");
  const [rarity, setRarity] = useState<RelicRarity | "">("");
  const [open, setOpen] = useState<string | null>(() => location.hash.slice(1) || null);
  const shelvesBox = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<{ id: string; x: number; y: number } | null>(null);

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

  if (isError) return <LoadError onRetry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-96" />;

  const shelves: { key: string; name: string; tone: string; list: Relic[]; count?: string }[] =
    order === "shelf"
      ? SHELVES.map(([name, ids]) => {
          const list = ids.map((id) => by.get(id)).filter((r): r is Relic => !!r && kept(r));
          return { key: name, name: t(`relics.s.${name}`), tone: name, list, count: `${list.filter((r) => r.foundAt).length}/${list.length}` };
        }).filter((s) => s.list.length)
      : // By the month they were found, the last one first.
        [...data.relics]
          .filter((r) => r.foundAt && kept(r))
          .sort((a, b) => b.foundAt!.localeCompare(a.foundAt!))
          .reduce<{ key: string; name: string; tone: string; list: Relic[] }[]>((all, r) => {
            const key = r.foundAt!.slice(0, 7);
            if (all.at(-1)?.key !== key) all.push({ key, name: monthYear(r.foundAt!.slice(0, 10)), tone: "time", list: [] });
            all.at(-1)!.list.push(r);
            return all;
          }, []);
  const flat = shelves.flatMap((s) => s.list);
  const found = data.relics.filter((r) => r.foundAt);
  const quiet = found.filter((r) => r.secret).length;
  // Those nearest to be given, among the ones already begun.
  const soon = data.relics
    .filter((r) => !r.foundAt && !r.secret && r.progress && r.progress.of > 1 && r.progress.at > 0)
    .sort((a, b) => b.progress!.at / b.progress!.of - a.progress!.at / a.progress!.of)
    .slice(0, 3);
  const last = [...found].sort((a, b) => b.foundAt!.localeCompare(a.foundAt!))[0];
  const shown = open ? by.get(open) : undefined;
  const worn = wornOf(data).map((r) => r.id);

  const put = async (id: string, slot: number) => {
    const rest = worn.filter((x) => x !== id);
    rest.splice(Math.min(slot, rest.length), rest.length > 2 || slot < worn.length ? 1 : 0, id);
    sound.play("stone");
    await wear(rest.slice(0, 3)).catch(() => toast(t("common.error"), { tone: "err" }));
  };

  /** One relic takes Tab; the arrows go from one to the next, by where they stand. */
  const steer = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const from = (e.target as HTMLElement).closest<HTMLElement>(".stood");
    if (!dir || !from) return;
    e.preventDefault();
    const a = from.getBoundingClientRect();
    let best: HTMLElement | null = null;
    let least = Infinity;
    for (const el of shelvesBox.current!.querySelectorAll<HTMLElement>(".stood")) {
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
      <Plinths all={data} onOpen={choose}>
        <p className="flex items-baseline gap-3">
          <span className="figure text-[clamp(4.5rem,8vw,7rem)] leading-[0.85] text-ivory-50">{found.length}</span>
          <span className="voice text-lg text-ivory-200">{t("relics.count", { of: data.relics.length })}</span>
        </p>
        <Meter value={found.length / data.relics.length} label={t("relics.count", { of: data.relics.length })} className="mt-4 h-2" />
        <p className="mt-2.5 text-[15px] text-ivory-300">{t("relics.secretCount", { n: quiet, of: data.relics.filter((r) => r.secret).length })}</p>
        {last ? (
          <>
            <p className="mt-6 text-[15px] text-ivory-300">
              {t("hoard.last", { day: fmtDayMonth(new Date(last.foundAt!)) })}{" "}
              <button type="button" className="link text-ivory-50" onClick={() => choose(last.id)}>
                {tale(last.id, lang).name}
              </button>
            </p>
            <button type="button" className="pill-ivory mt-5" onClick={() => (sound.play("stone"), choose(found[Math.floor(Math.random() * found.length)]!.id))}>
              {t("hoard.random")}
            </button>
          </>
        ) : (
          <p className="voice mt-6 max-w-[32ch] text-[17px] text-ivory-200">{t("hoard.none")}</p>
        )}
      </Plinths>

      {soon.length > 0 && (
        <section className="mt-12" aria-labelledby="h-soon">
          <SectionTitle>
            <span id="h-soon">{t("hoard.soon")}</span>
          </SectionTitle>
          <ul className="veiled">
            {soon.map((r, i) => (
              <li key={r.id}>
                <button type="button" onClick={() => choose(r.id)}>
                  <span className="veiled-thing">
                    <RelicArt id={r.id} as="etched" className="veiled-art" />
                    <Drawing id={`cloth${i}`} box={CLOTH_BOX} draw={(g) => cloth(g, i)} className="veiled-cloth" />
                    <span className="veiled-foot" />
                  </span>
                  <span className="min-w-0 text-left">
                    <span className="title block text-[19px] leading-tight text-ivory-50">{tale(r.id, lang).name}</span>
                    <span className="voice mt-1.5 block text-[15px] leading-snug text-ivory-300">{tale(r.id, lang).riddle}</span>
                    <Meter value={r.progress!.at / r.progress!.of} label={tale(r.id, lang).name} tone="ivory" className="mt-3 h-2" />
                    <span className="num mt-2 block text-[14px] text-ivory-400">{t("relics.of", { at: r.progress!.at, of: r.progress!.of })}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div id="shelves" className="mb-5 mt-14 flex scroll-mt-24 flex-wrap items-center gap-x-4 gap-y-3">
        <Segmented
          label={t("hoard.order")}
          value={order}
          onChange={setOrder}
          options={[
            ["shelf", t("hoard.byShelf")],
            ["date", t("hoard.byDate")],
          ]}
        />
        {order === "shelf" && (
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
        )}
        <div className="flex items-center gap-1" role="group" aria-label={t("relics.stat")}>
          {STATS.map((s) => (
            <button key={s} aria-pressed={stat === s} aria-label={t(`stat.${s}`)} title={t(`stat.${s}`)} onClick={() => setStat(stat === s ? "" : s)} className={`grid size-10 place-items-center rounded-full transition-colors ${stat === s ? "bg-ivory-100 text-ink-950" : "text-ivory-400 hover:bg-ivory-100/[.07] hover:text-ivory-50"}`}>
              <StatGlyph stat={s} className="size-4" />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t("relics.rarity")}>
          {RARITIES.map((r) => (
            <button key={r} aria-pressed={rarity === r} onClick={() => setRarity(rarity === r ? "" : r)} className={`flex h-10 items-center gap-2 rounded-key px-3 text-sm transition-colors ${rarity === r ? "bg-ivory-100 text-ink-950" : "text-ivory-400 hover:bg-ivory-100/[.07] hover:text-ivory-50"}`}>
              <Gem rarity={r} />
              {t(`relics.r.${r}`)}
            </button>
          ))}
        </div>
      </div>
      {found.length > 0 && <p className="mb-5 text-[15px] text-ivory-400 max-md:hidden">{t("hoard.dragHint")}</p>}

      <div ref={shelvesBox} className="trove" onKeyDown={steer}>
        {shelves.length === 0 && <p className="voice px-6 py-20 text-center text-lg text-ivory-300">{t(order === "date" && !found.length ? "hoard.none" : "relics.none")}</p>}
        {shelves.map((s) => (
          <section key={s.key} aria-label={s.name} data-tone={s.tone} className="trove-case">
            <h2 className="trove-plaque">
              <span>{s.name}</span>
              {s.count && <span className="num">{s.count}</span>}
            </h2>
            <ul className="trove-row">
              {s.list.map((r) => (
                <li key={r.id}>
                  <Kept r={r} no={number.get(r.id)!} name={tale(r.id, lang).name} first={r === flat[0]} onOpen={choose} held={held?.id === r.id} onHold={setHeld} onDrop={put} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {held && (
        <>
          <div className="dock" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} data-slot={i}>
                {worn[i] && <RelicArt id={worn[i]!} className="dock-art" />}
              </span>
            ))}
          </div>
          <span className="held" style={{ transform: `translate(${held.x}px, ${held.y}px)` }} aria-hidden="true">
            <RelicArt id={held.id} className="size-full" />
          </span>
        </>
      )}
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

interface KeptProps {
  r: Relic;
  no: string;
  name: string;
  first: boolean;
  held: boolean;
  onOpen: (id: string) => void;
  onHold: (h: { id: string; x: number; y: number } | null) => void;
  onDrop: (id: string, slot: number) => void;
}
/** A relic on its shelf. With a mouse it can be carried to one of the three plinths. */
function Kept({ r, no, name, first, held, onOpen, onHold, onDrop }: KeptProps) {
  const t = useT();
  const empty = r.secret && !r.foundAt;
  const from = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const over = useRef<Element | null>(null);
  const label = empty ? t("relics.a.empty", { no }) : r.foundAt ? t("relics.a.found", { name, rarity: t(`relics.r.${r.rarity}`) }) : t("relics.a.missing", { name });
  const slotAt = (e: PointerEvent) => document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.hasAttribute("data-slot")) ?? null;
  const move = (e: PointerEvent<HTMLElement>) => {
    const f = from.current;
    if (!f || (!f.on && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 8)) return;
    if (!f.on) {
      f.on = true;
      sound.play("unseal");
    }
    onHold({ id: r.id, x: e.clientX, y: e.clientY });
    const slot = slotAt(e);
    if (slot !== over.current) {
      over.current?.removeAttribute("data-over");
      slot?.setAttribute("data-over", "");
      over.current = slot;
    }
  };
  const drop = (e: PointerEvent<HTMLElement>, take: boolean) => {
    const f = from.current;
    if (!f?.on) return void (from.current = null);
    const slot = take ? slotAt(e) : null;
    onHold(null);
    if (slot) onDrop(r.id, Number(slot.getAttribute("data-slot")));
    // The click that follows is only the end of the gesture.
    setTimeout(() => (from.current = null));
  };
  return (
    <button
      className="stood"
      data-state={r.foundAt ? "found" : empty ? "empty" : "missing"}
      data-rarity={r.foundAt ? r.rarity : undefined}
      data-held={held || undefined}
      tabIndex={first ? 0 : -1}
      aria-label={label}
      onClick={() => !from.current?.on && onOpen(r.id)}
      onPointerDown={(e) => {
        if (e.pointerType !== "mouse" || e.button || !r.foundAt) return;
        from.current = { x: e.clientX, y: e.clientY, on: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={(e) => drop(e, true)}
      onPointerCancel={(e) => drop(e, false)}
      onDragStart={(e) => e.preventDefault()}
      onFocus={(e) => {
        // The one just visited is where Tab comes back to.
        for (const el of e.currentTarget.closest(".trove")?.querySelectorAll<HTMLElement>('.stood[tabindex="0"]') ?? []) el.tabIndex = -1;
        e.currentTarget.tabIndex = 0;
      }}
    >
      <span className="stood-back" aria-hidden="true">
        {empty ? <span className="stood-ring" /> : <RelicArt id={r.id} as={r.foundAt ? "solid" : "etched"} className="stood-art" />}
      </span>
      <span className="stood-front">
        <span className="stood-name">{empty ? no : name}</span>
        {!r.foundAt && r.progress && r.progress.of > 1 && (
          <span className="stood-rule" aria-hidden="true" style={{ "--p": Math.min(1, r.progress.at / r.progress.of) } as CSSProperties} />
        )}
      </span>
      {r.worn && <span className="stood-worn">{t("relics.worn")}</span>}
    </button>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { fmtShortDate } from "../../lib/date";
import { toast } from "../../lib/menu";
import { useLibrary } from "../../lib/queries";
import { calmMotion } from "../../lib/transition";
import { emitXp } from "../../lib/xp";
import { Icon } from "../Icon";
import { useDueCards, type FlashCard } from "../Revision";
import type { StudyData } from "../StudyTracker";
import { Empty, Field, Segmented, Skeleton } from "../ui";
import { Ceremony, type Rite } from "./Ceremony";
import "./deck.css";

type Xp = Parameters<typeof emitXp>[0];
const PILES = [
  { grade: 1, key: "rev.g.again", way: [-1, 0.12], arrow: "ArrowLeft", sign: "←" },
  { grade: 3, key: "rev.g.hard", way: [-0.35, 1], arrow: "ArrowDown", sign: "↓" },
  { grade: 4, key: "rev.g.good", way: [1, 0.12], arrow: "ArrowRight", sign: "→" },
  { grade: 5, key: "rev.g.easy", way: [0.45, -1], arrow: "ArrowUp", sign: "↑" },
] as const;
const SIZES = [10, 20, 40] as const;
const sizeKept = () => {
  const n = Number(localStorage.getItem("nocturne.session"));
  return (SIZES as readonly number[]).includes(n) ? n : 20;
};
/** Where a card comes from, in words. */
export function useSource() {
  const t = useT();
  const lib = useLibrary().data;
  return (id: string) => {
    if (id.startsWith("exam:")) return t("deck.fromExam");
    const u = lib?.groups.flatMap((g) => g.units).find((x) => x.id === id);
    return u ? `${u.label}${u.title ? `, ${u.title}` : ""}` : "";
  };
}
const spread = (text: string) => (text.length > 260 ? "text-[15px]" : text.length > 130 ? "text-[17px]" : text.length > 60 ? "text-[20px]" : "text-[clamp(1.3rem,3vw,1.75rem)]");

/**
 * The cards due (of one unit, or all): a real card in the hand. Turned by a press or the space bar,
 * sorted into four piles by the keys, the arrows or a throw to one side; the last one can be taken back.
 */
export function CardDeck({ unitId, inline = false }: { unitId?: string; inline?: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const from = useSource();
  const [size, setSize] = useState(sizeKept);
  const due = useDueCards(unitId, size);
  const [queue, setQueue] = useState<FlashCard[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [past, setPast] = useState<{ card: FlashCard; pile: number; again: boolean }[]>([]);
  const [hit, setHit] = useState<{ pile: number; n: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [rite, setRite] = useState<Rite | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLDivElement>(null);
  const away = useRef(false);
  const drag = useRef<{ x: number; y: number; on: boolean } | null>(null);
  useEffect(() => {
    if (due.data && !due.isFetching && (queue === null || (!past.length && !flipped && due.data.cards.length !== queue.length))) setQueue(due.data.cards);
  }, [due.data, due.isFetching, queue, past.length, flipped]);

  const review = useMutation({
    mutationFn: ({ id, grade }: { id: string; grade: number }) => api<{ rpg: Xp; goal: Xp }>(`/api/cards/${id}/review`, { body: { grade } }),
    // The day's goal reached on this card: its XP too, and the candle is lit.
    onSuccess: async (r) => {
      emitXp(r.rpg);
      void qc.invalidateQueries({ queryKey: ["study"] });
      if (!r.goal) return;
      emitXp(r.goal);
      const s = await api<StudyData>("/api/study").catch(() => null);
      setRite({ kind: "candle", streak: s?.streak ?? 1 });
    },
  });
  const undo = useMutation({
    mutationFn: (id: string) => api<{ rpg: Xp }>(`/api/cards/${id}/undo`, { method: "POST" }),
    onSuccess: (r) => (emitXp(r.rpg), void qc.invalidateQueries({ queryKey: ["study"] })),
  });

  const card = queue?.[0];
  const done = past.length;
  const settle = () => {
    const s = el.current;
    if (s) (s.style.transform = "", s.style.transition = "", s.removeAttribute("data-way"));
  };
  const sort = (pile: number) => {
    if (!card || !flipped || away.current) return;
    const p = PILES[pile]!;
    away.current = true;
    const next = () => {
      away.current = false;
      settle();
      setFlipped(false);
      setHit((h) => ({ pile, n: (h?.n ?? 0) + 1 }));
      setPast((l) => [...l, { card, pile, again: p.grade < 3 }]);
      // A missed card comes back at the end of this session.
      setQueue((q) => (q ? [...q.slice(1), ...(p.grade < 3 ? [card] : [])] : q));
    };
    review.mutate({ id: card.id, grade: p.grade });
    const now = el.current?.style.transform;
    if (calmMotion() || !el.current) return next();
    const fly = el.current.animate([{ transform: now || "none", opacity: 1 }, { transform: `translate(${p.way[0] * 78}%, ${p.way[1] * 70 + 18}%) rotate(${p.way[0] * 17}deg) scale(.62)`, opacity: 0 }], { duration: 230, easing: "cubic-bezier(.4,0,.7,.4)" });
    fly.onfinish = next;
    fly.oncancel = next;
  };
  const takeBack = () => {
    const last = past.at(-1);
    if (!last || undo.isPending || away.current) return;
    undo.mutate(last.card.id);
    setPast((l) => l.slice(0, -1));
    setQueue((q) => {
      const list = [...(q ?? [])];
      if (last.again) list.splice(list.map((c) => c.id).lastIndexOf(last.card.id), 1);
      return [last.card, ...list];
    });
    setFlipped(true);
  };
  const sleep = async () => {
    if (!card) return;
    await api(`/api/cards/${card.id}`, { method: "PATCH", body: { asleep: true } });
    toast(t("deck.slept"));
    setFlipped(false);
    setQueue((q) => q?.filter((c) => c.id !== card.id) ?? null);
    void qc.invalidateQueries({ queryKey: ["cards"] });
  };
  useEffect(() => {
    if (queue && !queue.length && done) for (const k of ["revision", "cards-due", "exam-revision", "study-ahead", "cards"]) void qc.invalidateQueries({ queryKey: [k] });
  }, [queue, done, qc]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement;
      if (!card || editing || e.altKey || e.metaKey || at.closest("input, textarea, select")) return;
      // A sheet open over the table keeps the keys for itself; so does a button elsewhere on the page.
      const mine = root.current?.contains(at);
      const modal = [...document.querySelectorAll("[aria-modal]")].at(-1);
      if (modal && !modal.contains(root.current)) return;
      if (e.ctrlKey) return void (e.key === "z" && past.length && (e.preventDefault(), takeBack()));
      if (!mine && at.closest("button, a, [role=tab], [tabindex]:not([aria-modal])") && e.key === " ") return;
      const pile = PILES.findIndex((p, i) => p.arrow === e.key || String(i + 1) === e.key);
      if (e.key === " " || (e.key === "Enter" && at.closest(".flash"))) (e.preventDefault(), !away.current && setFlipped((f) => !f));
      else if (flipped && pile >= 0) (e.preventDefault(), sort(pile));
      else if (e.key === "u" && past.length) takeBack();
      else if (e.key === "e" && !e.repeat) (e.preventDefault(), setEditing(true));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* The card in the hand: a throw to the left or to the right sorts it. */
  const down = (e: PointerEvent) => {
    if (e.button || away.current) return;
    drag.current = { x: e.clientX, y: e.clientY, on: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || !flipped || !el.current) return;
    const dx = e.clientX - d.x;
    if (!d.on && Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(e.clientY - d.y)) (d.on = true, e.currentTarget.setPointerCapture(e.pointerId));
    if (!d.on) return;
    el.current.style.transition = "none";
    el.current.style.transform = `translate(${dx}px, ${Math.abs(dx) * 0.05}px) rotate(${dx * 0.035}deg)`;
    el.current.dataset.way = Math.abs(dx) < 70 ? "" : dx < 0 ? "no" : "yes";
  };
  const up = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (d.on) {
      if (Math.abs(dx) > 90) return sort(dx < 0 ? 0 : 2);
      settle();
    } else if (!(e.target as HTMLElement).closest("a, button") && !getSelection()?.toString()) setFlipped((f) => !f);
  };

  if (!queue) return <Skeleton className={inline ? "h-[27rem]" : "h-72"} />;
  const total = due.data?.totalDue ?? 0;
  if (!card)
    return (
      <>
        {rite && <Ceremony rite={rite} onEnd={() => setRite(null)} />}
        {done ? (
          <Sorted past={past} onMore={total > 0 ? () => (setPast([]), setHit(null), setQueue(null), void due.refetch()) : undefined} onBack={takeBack} />
        ) : inline ? (
          <div className="flash-bare">
            <span aria-hidden="true" />
            <h3 className="title text-2xl text-ivory-50">{t("deck.none")}</h3>
            <p className="max-w-[38ch] text-[15px] leading-relaxed text-ivory-200">{t("deck.noneLead")}</p>
            <button className="pill-ivory" onClick={() => setEditing(true)}>
              {t("deck.new")}
            </button>
            {editing && <CardForm onDone={() => setEditing(false)} />}
          </div>
        ) : (
          <Empty title={t("deck.none")}>{t("deck.noneLead")}</Empty>
        )}
      </>
    );
  const missed = past.filter((p) => p.again).length;
  return (
    <div ref={root} className="deck">
      {rite && <Ceremony rite={rite} onEnd={() => setRite(null)} />}
      <div className="mb-4 flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2">
        {done === 0 && !unitId && total > SIZES[0] ? (
          <Segmented
            label={t("deck.size")}
            value={size}
            onChange={(n) => (setSize(n), localStorage.setItem("nocturne.session", String(n)), setQueue(null))}
            options={SIZES.map((n) => [n, t("deck.sizeN", { n })])}
          />
        ) : (
          <div className="deck-line" role="progressbar" aria-label={t("deck.progress")} aria-valuemin={0} aria-valuemax={done + queue.length} aria-valuenow={done}>
            {[...past.map((p) => (p.again ? "no" : "yes")), ...queue.map((_, i) => (i ? "" : "now"))].slice(0, 80).map((s, i) => (
              <i key={i} data-s={s} />
            ))}
          </div>
        )}
        <p className="num ml-auto text-sm text-ivory-400">
          {t("rev.cardsLeft", { n: queue.length })}
          {missed > 0 && <span className="text-crimson-300">, {t("deck.missed", { n: missed })}</span>}
        </p>
      </div>
      <div className="flash-table">
        {queue.length > 2 && <span className="flash-under" style={{ transform: "translate(9px, 11px) rotate(1.8deg)" }} />}
        {queue.length > 1 && <span className="flash-under" style={{ transform: "translate(-5px, 6px) rotate(-1.1deg)" }} />}
        <div
          key={`${card.id}-${done}`}
          ref={el}
          className="flash night"
          data-flipped={flipped || undefined}
          role="button"
          tabIndex={0}
          aria-label={flipped ? `${card.front}. ${card.back}` : `${card.front}. ${t("rev.flip")}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={() => ((drag.current = null), settle())}
        >
          <div className="flash-turn">
            <div className="flash-face paper-card" aria-hidden={flipped}>
              <span className="flash-from">{from(card.unitId)}</span>
              <span className={`title m-auto text-center leading-snug ${spread(card.front)}`}>{card.front}</span>
              <span className="flash-foot">{t(matchMedia("(pointer: fine)").matches ? "rev.flipHint" : "deck.tap")}</span>
            </div>
            <div className="flash-face flash-back paper-card" aria-hidden={!flipped}>
              <span className="flash-asked">{card.front}</span>
              <span className={`m-auto whitespace-pre-line text-center font-medium leading-relaxed ${spread(card.back)}`}>{card.back}</span>
              <span className="flash-stamp flash-no">{t("rev.g.again")}</span>
              <span className="flash-stamp flash-yes">{t("rev.g.good")}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="piles" data-open={flipped || undefined}>
        {PILES.map((p, i) => {
          const n = past.filter((x) => x.pile === i).length;
          const days = card.returns?.[i] ?? 0;
          return (
            <button key={p.grade} type="button" disabled={!flipped} onClick={() => sort(i)} className="pile" data-no={p.grade === 1 || undefined}>
              <span key={hit?.pile === i ? hit.n : "still"} className="pile-cards" data-hit={hit?.pile === i || undefined} aria-hidden="true">
                {Array.from({ length: Math.min(n, 9) }, (_, k) => (
                  <i key={k} style={{ transform: `translateY(${-k * 3}px) rotate(${((k * 37) % 7) - 3}deg)` }} />
                ))}
                {n > 0 && <b className="num" style={{ transform: `translateY(${-Math.min(n, 9) * 3}px)` }}>{n}</b>}
              </span>
              <span className="pile-tray" aria-hidden="true" />
              <span className="block text-[14.5px] font-semibold">{t(p.key)}</span>
              <span className="num block text-[12.5px] text-ivory-400">{days === 0 ? t("deck.soon") : t(days === 1 ? "deck.tomorrow" : "deck.inDays", { n: days })}</span>
              <span className="pile-key max-md:hidden" aria-hidden="true">
                {i + 1} {p.sign}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-1">
        <button className="pill-ghost" disabled={!past.length || undo.isPending} onClick={takeBack}>
          <Icon name="back" className="size-4" />
          {t("deck.undo")}
        </button>
        <button className="pill-ghost" onClick={() => setEditing(true)}>
          <Icon name="note" className="size-4" />
          {t("deck.fix")}
        </button>
        <button className="pill-ghost" onClick={() => void sleep()} title={t("deck.sleepHint")}>
          {t("deck.sleep")}
        </button>
      </div>
      {editing && (
        <CardForm
          card={card}
          onDone={(c) => {
            setEditing(false);
            if (c) setQueue((q) => q?.map((x) => (x.id === card.id ? { ...x, front: c.front, back: c.back } : x)) ?? null);
          }}
        />
      )}
    </div>
  );
}

/** The session over: the four piles as they stand. */
function Sorted({ past, onMore, onBack }: { past: { pile: number; again: boolean }[]; onMore?: () => void; onBack: () => void }) {
  const t = useT();
  const max = Math.max(1, ...PILES.map((_, i) => past.filter((p) => p.pile === i).length));
  const good = past.filter((p) => !p.again).length;
  return (
    <div className="deck py-4 text-center">
      <div className="mx-auto flex h-52 max-w-md items-end justify-center gap-6" aria-hidden="true">
        {PILES.map((p, i) => {
          const n = past.filter((x) => x.pile === i).length;
          return (
            <span key={p.grade} className="flex w-20 flex-col items-center">
              <span className="relative block w-16" style={{ height: `${Math.min(n, 24) * (Math.min(130, 9 * max) / Math.min(24, max)) * 0.9 + 6}px` }}>
                {Array.from({ length: Math.min(n, 24) }, (_, k) => (
                  <i key={k} className="sorted-card" data-no={i === 0 || undefined} style={{ bottom: `${((k * Math.min(130, 9 * max)) / Math.min(24, max)) * 0.9}px`, transform: `rotate(${((k * 37) % 7) - 3}deg)`, animationDelay: `${k * 22 + i * 60}ms` }} />
                ))}
              </span>
              <span className="pile-tray !w-full" />
              <span className="figure mt-1 text-[1.7rem] text-ivory-50">{n}</span>
              <span className="text-[13px] text-ivory-400">{t(p.key as MessageKey)}</span>
            </span>
          );
        })}
      </div>
      <h3 className="title mt-6 text-2xl text-ivory-50">{t("rev.cardsDone", { n: past.length })}</h3>
      <p className="voice mt-2 text-[17px] text-ivory-300">{t("deck.rate", { p: Math.round((good / past.length) * 100) })}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {onMore && (
          <button className="pill-red" onClick={onMore} autoFocus>
            {t("deck.more")}
          </button>
        )}
        <button className="pill-ghost" onClick={onBack}>
          {t("deck.undo")}
        </button>
      </div>
    </div>
  );
}

/* ── Writing and correcting a card ── */
export function CardForm({ card, unitId, onDone }: { card?: { id: string; front: string; back: string }; unitId?: string; onDone: (c?: { front: string; back: string }) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const lib = useLibrary().data;
  const [front, setFront] = useState(card?.front ?? "");
  const [back, setBack] = useState(card?.back ?? "");
  const [unit, setUnit] = useState(unitId ?? "");
  const [added, setAdded] = useState(0);
  const first = useRef<HTMLTextAreaElement>(null);
  const save = useMutation({
    mutationFn: () => (card ? api(`/api/cards/${card.id}`, { method: "PATCH", body: { front, back } }) : api("/api/cards", { body: { unitId: unit, front, back } })),
    onSuccess: () => {
      for (const k of ["cards", "cards-due", "revision", "study-ahead"]) void qc.invalidateQueries({ queryKey: [k] });
      if (card) return onDone({ front: front.trim(), back: back.trim() });
      // One card leads to another: the form stays open, empty.
      setAdded((n) => n + 1);
      setFront("");
      setBack("");
      first.current?.focus();
    },
  });
  const units = (lib?.groups ?? []).filter((g) => g.units.some((u) => u.number !== null));
  return (
    <form
      className="panel-quiet mt-5 grid gap-3 p-4 text-left sm:p-5"
      onSubmit={(e: FormEvent) => (e.preventDefault(), save.mutate())}
      onKeyDown={(e) => {
        if (e.key === "Escape") (e.stopPropagation(), onDone());
        if (e.key === "Enter" && e.ctrlKey && front.trim() && back.trim()) (e.preventDefault(), save.mutate());
      }}
    >
      {!card && !unitId && (
        <Field label={t("deck.where")}>
          <select className="field" value={unit} onChange={(e) => setUnit(e.target.value)} required>
            <option value="">{t("deck.pickUnit")}</option>
            {units.map((g) => (
              <optgroup key={g.label} label={`${g.label}${g.title ? `, ${g.title}` : ""}`}>
                {g.units.filter((u) => u.number !== null).map((u) => (
                  <option key={u.id} value={u.id}>{`${u.label}${u.title ? `, ${u.title}` : ""}`}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("deck.front")}>
          <textarea ref={first} className="field h-24 py-2" value={front} onChange={(e) => setFront(e.target.value)} maxLength={400} required autoFocus />
        </Field>
        <Field label={t("deck.back")}>
          <textarea className="field h-24 py-2" value={back} onChange={(e) => setBack(e.target.value)} maxLength={2000} required />
        </Field>
      </div>
      {save.error && <p className="text-sm text-crimson-300">{(save.error as Error).message}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button className="pill-ivory" disabled={!front.trim() || !back.trim() || (!card && !unit) || save.isPending}>
          {t(card ? "common.save" : "deck.write")}
        </button>
        <button type="button" className="pill-ghost" onClick={() => onDone()}>
          {t(added ? "common.close" : "common.cancel")}
        </button>
        {added > 0 && <span className="text-sm text-sage-400" role="status">{t("deck.added", { n: added })}</span>}
        <span className="ml-auto text-[12.5px] text-ivory-500 max-sm:hidden">{t("deck.ctrlEnter")}</span>
      </div>
    </form>
  );
}

/* ── The card file ── */
export type Box = "fresh" | "learning" | "known" | "solid" | "asleep";
export const BOXES: Box[] = ["fresh", "learning", "known", "solid", "asleep"];
interface FiledCard {
  id: string;
  unitId: string;
  front: string;
  back: string;
  due: string;
  box: Box;
}
/** All the cards, box by box: found, corrected, put to sleep or thrown away. */
export function CardFile({ unitId, box: first }: { unitId?: string; box?: Box }) {
  const t = useT();
  const qc = useQueryClient();
  const from = useSource();
  const q = useQuery({ queryKey: ["cards", unitId ?? ""], queryFn: () => api<{ cards: FiledCard[] }>(`/api/cards${unitId ? `?unit=${encodeURIComponent(unitId)}` : ""}`) });
  const [box, setBox] = useState<Box | "all">(first ?? "all");
  const [text, setText] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [many, setMany] = useState(40);
  const all = q.data?.cards ?? [];
  const words = text.trim().toLowerCase();
  const list = all.filter((c) => (box === "all" || c.box === box) && (!words || `${c.front} ${c.back} ${from(c.unitId)}`.toLowerCase().includes(words)));
  const refresh = () => ["cards", "cards-due", "revision", "study-ahead"].forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
  const act = async (c: FiledCard, how: "sleep" | "wake" | "drop") => {
    if (how === "drop") {
      if (!confirm(t("deck.dropSure"))) return;
      await api(`/api/cards/${c.id}`, { method: "DELETE" });
    } else await api(`/api/cards/${c.id}`, { method: "PATCH", body: { asleep: how === "sleep" } });
    refresh();
  };
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input type="search" className="field min-w-0 flex-1 basis-56" value={text} onChange={(e) => (setText(e.target.value), setMany(40))} placeholder={t("deck.search")} aria-label={t("deck.search")} />
        <button className="pill-ivory" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
          {t("deck.new")}
        </button>
      </div>
      {adding && <CardForm unitId={unitId} onDone={() => setAdding(false)} />}
      <Segmented
        className="my-4 max-w-full overflow-x-auto scrollbar-none"
        label={t("deck.boxes")}
        value={box}
        onChange={(b) => (setBox(b), setMany(40))}
        options={(["all", ...BOXES] as const).map((b) => [b, <span key={b} className="whitespace-nowrap">{t(`deck.box.${b}`)} <span className="num text-[12px] opacity-70">{b === "all" ? all.length : all.filter((c) => c.box === b).length}</span></span>])}
      />
      {!q.data ? (
        <Skeleton className="h-48" />
      ) : !list.length ? (
        <Empty compact>{t("deck.nothing")}</Empty>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {list.slice(0, many).map((c) => (
            <li key={c.id} className={`filed ${open === c.id ? "sm:col-span-2" : ""}`} data-box={c.box}>
              {open === c.id ? (
                <CardForm card={c} onDone={() => setOpen(null)} />
              ) : (
                <>
                  <button className="block w-full p-3.5 text-left" onClick={() => setOpen(c.id)} title={t("deck.fix")}>
                    <span className="line-clamp-2 text-[15px] font-semibold leading-snug text-ivory-50">{c.front}</span>
                    <span className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-ivory-400">{c.back}</span>
                    <span className="num mt-2 block truncate text-[12.5px] text-ivory-500">{[from(c.unitId), c.box === "asleep" ? t("deck.box.asleep") : c.box === "fresh" ? t("deck.never") : t("deck.next", { d: fmtShortDate(c.due) })].filter(Boolean).join(", ")}</span>
                  </button>
                  <span className="flex border-t border-ivory-100/[.07]">
                    <button className="pill-ghost flex-1" onClick={() => void act(c, c.box === "asleep" ? "wake" : "sleep")}>
                      {t(c.box === "asleep" ? "deck.wake" : "deck.sleep")}
                    </button>
                    <button className="pill-ghost" onClick={() => void act(c, "drop")} aria-label={t("common.delete")}>
                      <Icon name="trash" className="size-4" />
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {list.length > many && (
        <button className="pill-line mt-4" onClick={() => setMany((n) => n + 80)}>
          {t("deck.showMore", { n: list.length - many })}
        </button>
      )}
    </div>
  );
}

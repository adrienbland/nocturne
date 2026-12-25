import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { Sheet } from "./Overlay";
import { Skeleton } from "./ui";

// What the other pages need of the revision, without the weight of its sheets (maths, markdown).
const CardDeck = lazy(() => import("./school/Deck").then((m) => ({ default: m.CardDeck })));

export interface Mastery {
  hasRevision: boolean;
  lastScore: number | null;
  bestScore: number | null;
  cardsDue: number;
  cardsTotal: number;
  cardsLearnt: number;
  state?: State;
}
export type State = "idle" | "queued" | "generating" | "failed";
export interface FlashCard {
  id: string;
  unitId: string;
  front: string;
  back: string;
  repetitions: number;
  /** Under each of the four answers, the days before it comes back (0: in this session). */
  returns?: number[];
}

/** Every unit's mastery, for chips and the home page. */
export function useMasteries() {
  return useQuery({
    queryKey: ["revision"],
    queryFn: () => api<{ available: boolean; units: Record<string, Mastery>; busy: string | null }>("/api/revision"),
    staleTime: 30_000,
    refetchInterval: (q) => (q.state.data?.busy ? 6000 : 5 * 60_000),
  });
}
export function useDueCards(unit?: string, limit = 30) {
  return useQuery({
    queryKey: ["cards-due", unit ?? "", limit],
    queryFn: () => api<{ cards: FlashCard[]; totalDue: number }>(`/api/cards/due?limit=${limit}${unit ? `&unit=${encodeURIComponent(unit)}` : ""}`),
    staleTime: 30_000,
  });
}

export const pct = (x: number | null | undefined) => (x === null || x === undefined ? "—" : `${Math.round(x * 100)} %`);

/** A unit's mastery in one word, the colour carrying it. */
export function MasteryChip({ m }: { m?: Mastery | null }) {
  const t = useT();
  if (!m || (!m.hasRevision && m.bestScore === null)) return null;
  const s = m.bestScore;
  const tone =
    s === null
      ? "text-ivory-400"
      : s >= 0.8
        ? "text-sage-400"
        : s >= 0.5
          ? "text-ember-400"
          : "text-crimson-300";
  return (
    <span className={`num inline-flex shrink-0 flex-col items-end text-[13px] font-semibold leading-tight ${tone}`} title={t("rev.masteryHint")}>
      {s === null ? t("rev.ready") : pct(s)}
      {m.cardsDue > 0 && <span className="text-xs font-normal text-ivory-400">{t("rev.dueN", { n: m.cardsDue })}</span>}
    </span>
  );
}

/** Home: today's cards, all units, in a sheet. */
export function TodayReview() {
  const t = useT();
  const due = useDueCards();
  const [open, setOpen] = useState(false);
  const n = due.data?.totalDue ?? 0;
  if (!n && !open) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="panel group flex w-full flex-wrap items-center gap-x-4 gap-y-3 p-4 text-left sm:p-5">
        <span className="figure text-[3.4rem] text-ivory-50">{n}</span>
        <span className="min-w-[8rem] flex-1">
          <span className="title block text-[17px] text-ivory-50">{t("rev.today")}</span>
          <span className="mt-0.5 block text-sm text-ivory-400">{t("shell.cardsDue")}</span>
        </span>
        <span className="pill-ivory h-10">{t("rev.start")}</span>
      </button>
      {open && (
        <Sheet title={t("rev.today")} onClose={() => setOpen(false)} wide>
          <Suspense fallback={<Skeleton className="h-64" />}>
            <CardDeck />
          </Suspense>
        </Sheet>
      )}
    </>
  );
}

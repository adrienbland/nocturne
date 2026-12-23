import type { BudgetCategory, BudgetEnvelopes, BudgetSummary, Container, ForgeCi, ForgePreviews, ForgeProjects, Honeypot, LabSummary, LearnSummary, ServerSummary } from "@nocturne/shared";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../../../lib/api";
import { useActiveFocus, useBosses, useContracts, useExams, useHabits, useLibrary, useRpg } from "../../../lib/queries";
import { useRecords } from "../../lab/api";
import { useDueCards, useMasteries } from "../../Revision";
import { useReliquary } from "../secrets/queries";
import { citadelOf, type Answer, type Citadel } from "./state";

/** What the app knows, asked with the keys the other pages use: coming here costs little. */
const answer = <T,>(q: UseQueryResult<T, unknown>): Answer<NonNullable<T>> => {
  if (q.data !== undefined) return { data: q.data as NonNullable<T> | null };
  const e = q.error;
  // No agent, or no such area: the room is closed for good reason. Anything else is only silence.
  if (e instanceof ApiError && (e.status === 404 || (e.body as { noAgent?: boolean } | null)?.noAgent)) return { absent: true };
  return { failed: !!e };
};
/** An area that may not be there: asked once, and not again while it says no. */
const useArea = <T,>(queryKey: readonly unknown[], path: string, every = 60_000) =>
  useQuery({ queryKey, queryFn: () => api<T>(path), retry: false, staleTime: 15_000, refetchInterval: (q) => (q.state.status === "error" ? false : every) });

const month = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export function useCitadel(): Citadel {
  // Days turn, and a focus session ends, without any answer changing.
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000));
  useEffect(() => {
    const id = setInterval(() => !document.hidden && setMinute(Math.floor(Date.now() / 60_000)), 20_000);
    return () => clearInterval(id);
  }, []);

  const profile = answer(useRpg());
  const contracts = answer(useContracts());
  const focus = answer(useActiveFocus());
  const library = answer(useLibrary());
  const mastery = answer(useMasteries());
  const due = answer(useDueCards());
  const exams = answer(useExams());
  const forge = answer(useArea<ForgeProjects>(["forge", "projects"], "/api/forge/projects", 30_000));
  const previews = answer(useArea<ForgePreviews>(["forge", "previews"], "/api/forge/previews", 20_000));
  const ci = answer(useArea<Record<string, ForgeCi | null>>(["forge", "ci"], "/api/forge/ci", 5 * 60_000));
  const server = answer(useArea<ServerSummary>(["server", "summary"], "/api/server/summary", 30_000));
  const containers = answer(useArea<Container[]>(["containers"], "/api/server/containers", 20_000));
  const budget = answer(useArea<BudgetSummary | null>(["budget", "summary"], "/api/budget/summary"));
  const envelopesPath = `/envelopes?month=${month(new Date(minute * 60_000))}`;
  const envelopes = answer(useArea<BudgetEnvelopes>(["budget", envelopesPath], `/api/budget${envelopesPath}`));
  const categories = answer(useArea<BudgetCategory[]>(["budget", "/categories"], "/api/budget/categories", 10 * 60_000));
  const habits = answer(useHabits());
  const lab = answer(useArea<LabSummary>(["lab", "summary"], "/api/lab/summary"));
  const records = answer(useRecords());
  const learn = answer(useArea<LearnSummary>(["learn", "summary"], "/api/learn/summary"));
  const bosses = answer(useBosses());
  const pot = answer(useArea<{ honeypot: Honeypot | null }>(["net-pot"], "/api/server/network/honeypot"));
  const found = useReliquary().data?.relics;
  const all = { profile, contracts, focus, library, mastery, due, exams, forge, previews, ci, server, containers, budget, envelopes, categories, habits, lab, records, learn, bosses, pot };
  return useMemo(
    () =>
      citadelOf(
        {
          ...all,
          relics: (found ?? [])
            .filter((r) => r.foundAt)
            .sort((a, b) => b.foundAt!.localeCompare(a.foundAt!))
            .map((r) => r.id),
        },
        Date.now(),
      ),
    // The answers are kept by the cache: the same object until something changes.
    [...Object.values(all).flatMap((a) => [a.data, a.absent, a.failed]), found, minute],
  );
}

import type { LangOverview, LearnLanguage, LearnProgress, LearnWord } from "@nocturne/shared";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../../../lib/api";

export const langKey = ["learn", "languages"] as const;
export const useLanguages = () => useQuery({ queryKey: langKey, queryFn: () => api<{ languages: LearnLanguage[]; chat: boolean }>("/api/learn/languages") });
export const useLearnProgress = (id: string) => useQuery({ queryKey: ["learn", "progress", id], queryFn: () => api<LearnProgress>(`/api/learn/languages/${id}/progress`) });
export type WordFilter = "all" | "fresh" | "learning" | "leech";
export const useWords = (id: string, q: string, filter: WordFilter, offset: number) =>
  useQuery({
    queryKey: ["learn", "words", id, q, filter, offset],
    queryFn: () => api<{ total: number; words: LearnWord[] }>(`/api/learn/languages/${id}/words?q=${encodeURIComponent(q)}&filter=${filter}&offset=${offset}`),
    placeholderData: (prev) => prev,
  });
/** The server's own sentence when there is one (they are written for the user), or the general one. */
export const said = (e: unknown, fallback: string) => (e instanceof ApiError && e.message && e.message !== "Bad Request" && e.status !== 500 ? e.message : fallback);

/** Languages offered by name; any other can be typed. */
export const KNOWN: [code: string, name: string][] = [
  ["en", "Anglais"],
  ["es", "Espagnol"],
  ["de", "Allemand"],
  ["it", "Italien"],
  ["pt", "Portugais"],
  ["nl", "Néerlandais"],
  ["sv", "Suédois"],
  ["no", "Norvégien"],
  ["da", "Danois"],
  ["pl", "Polonais"],
  ["cs", "Tchèque"],
  ["ro", "Roumain"],
  ["el", "Grec"],
  ["tr", "Turc"],
  ["ru", "Russe"],
  ["uk", "Ukrainien"],
  ["ar", "Arabe"],
  ["he", "Hébreu"],
  ["hi", "Hindi"],
  ["ja", "Japonais"],
  ["ko", "Coréen"],
  ["zh", "Chinois"],
];
/** The sea of its globe, the same everywhere. */
export const toneOf = (code: string) => Math.max(0, KNOWN.findIndex(([c]) => c === code));
export const WITH_DECK = new Set(["en", "es", "de"]);
export const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

/* ── Beyond the cards ── */

/** Anything of one language: "overview", "texts", "lessons/<id>"… All of it is refreshed when an exercise ends. */
export const useLang = <T,>(id: string, path: string, enabled = true) => useQuery({ queryKey: ["learn", "lang", id, path], queryFn: () => api<T>(`/api/lang/${id}/${path}`), enabled });
export const useOverview = (id: string) => useLang<LangOverview>(id, "overview");
export const refresh = (qc: QueryClient) => {
  for (const key of [["learn"], ["rpg"], ["today"]]) void qc.invalidateQueries({ queryKey: key });
};
/** Does this device speak the language? */
export const listens = (code: string) => typeof speechSynthesis !== "undefined" && speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(code));
/** Eight right answers in ten: a lesson is learnt. */
export const PASSED = 0.8;

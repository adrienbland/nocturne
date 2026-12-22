import type { LearnLanguage, LearnProgress, LearnWord } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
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
export const WITH_DECK = new Set(["en", "es", "de"]);
export const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

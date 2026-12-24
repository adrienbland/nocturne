import { getPrefs } from "../../lib/prefs";
import { useQuery } from "@tanstack/react-query";
import type { LibraryOverview, LibraryRoot, LibraryUnitSummary, PreviewMode } from "@nocturne/shared";
import { unitMissing } from "../../lib/badges";
import { todayLocal } from "../../lib/date";
import { api } from "../../lib/api";
import type { Mastery } from "../Revision";
import type { StudyData } from "../StudyTracker";
import type { Box } from "./Deck";

export const unitsOf = (lib?: LibraryOverview) => (lib?.groups ?? []).flatMap((g) => g.units).filter((u) => u.number !== null);

/** Cast: handed back, or said to be finished. The others are only etched. */
export const isBound = (u: LibraryUnitSummary) => u.hasReturn || (!!u.status && /termin|done|fini|ma[iî]tris/i.test(u.status));

/** Where one is: between aller and retour; else the last one touched that is not handed back; else the next to start. */
export function currentUnit(lib?: LibraryOverview): LibraryUnitSummary | undefined {
  const all = unitsOf(lib);
  const day = todayLocal();
  const by = (f: (u: LibraryUnitSummary) => string | null | undefined, dir: 1 | -1) => (a: LibraryUnitSummary, b: LibraryUnitSummary) => dir * (f(a) ?? "").localeCompare(f(b) ?? "");
  return (
    all.filter((u) => u.startsOn && u.startsOn <= day && (!u.endsOn || u.endsOn >= day) && !(isBound(u) && !u.endsOn)).sort(by((u) => u.startsOn, -1))[0] ??
    all.filter((u) => !isBound(u) && u.fileCount > 0 && u.updatedAt).sort(by((u) => u.updatedAt, -1))[0] ??
    all.filter((u) => u.startsOn && u.startsOn > day).sort(by((u) => u.startsOn, 1))[0] ??
    all.filter((u) => u.updatedAt).sort(by((u) => u.updatedAt, -1))[0]
  );
}

export type ShelfFilter = "all" | "todo" | "missing" | "revise";
export const keeps = (f: ShelfFilter, u: LibraryUnitSummary, m?: Mastery | null) =>
  f === "all" || (f === "todo" ? !isBound(u) : f === "missing" ? unitMissing(u).length > 0 : !!m && ((m.cardsDue ?? 0) > 0 || (m.hasRevision && (m.bestScore ?? 0) < 0.8)));

/* ── The last page read, kept on this device ── */
export interface LastRead {
  unitId: string;
  unit: string;
  name: string;
  root: LibraryRoot;
  path: string;
  preview: PreviewMode;
  /** How far down, 0 to 1. */
  at: number;
  when: number;
}
const KEY = "nocturne.read";
const MANY = 40;
export function reads(): LastRead[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as LastRead[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
export function markRead(r: Omit<LastRead, "when">) {
  const list = reads().filter((x) => x.path !== r.path || x.root !== r.root);
  try {
    localStorage.setItem(KEY, JSON.stringify([{ ...r, when: Date.now() }, ...list].slice(0, MANY)));
  } catch {
    /* a full or closed storage: the page simply opens at its top */
  }
}
export const readAt = (root: string, path: string) => reads().find((x) => x.root === root && x.path === path)?.at ?? 0;

/* ── What is studied, and what comes back ── */
export interface Ahead {
  boxes: Record<Box, number>;
  days: { date: string; due: number }[];
}
export const useStudy = () => useQuery({ queryKey: ["study"], queryFn: () => api<StudyData>("/api/study"), staleTime: 15_000 });
export const useAhead = () => useQuery({ queryKey: ["study-ahead"], queryFn: () => api<Ahead>("/api/study/ahead"), staleTime: 30_000 });

/** Dates are said in the language of the app, not of the browser. */
export const locale = () => (getPrefs().lang === "fr" ? "fr-FR" : "en-GB");

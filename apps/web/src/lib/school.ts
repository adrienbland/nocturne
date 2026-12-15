import type { DayBlock } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export interface Seance {
  code: string;
  startsAt: string;
  endsAt: string;
  title: string;
  subject: string | null;
  theme: string | null;
  room: string | null;
  teacher: string | null;
  /** The prosit a session is about ("Prosit 7 Retour"). */
  unitId?: string | null;
}
export interface TimetableData {
  seances: Seance[];
  lastRun: string | null;
  lastError: string | null;
  available: boolean;
}

export type ActivityKind =
  "file" | "file-updated" | "prosit" | "prosit-tab" | "deadline" | "deadline-moved" | "timetable" | "exam" | "grade" | "revision" | "sync-error";
export interface Activity {
  id: string;
  at: string;
  kind: ActivityKind;
  title: string;
  detail: string | null;
  unitId: string | null;
  link: string | null;
  read: boolean;
}

/** Two weeks back to two months ahead: enough for the day, the week and reminders. */
/** The timetable; a range (ISO dates) for another week than the coming ones. */
export function useTimetable(range?: { from: string; to: string }) {
  return useQuery({
    queryKey: ["timetable", range?.from ?? "", range?.to ?? ""],
    queryFn: () => api<TimetableData>(`/api/timetable${range ? `?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}` : ""}`),
    placeholderData: (prev) => prev,
    staleTime: 5 * 60_000,
    refetchInterval: 15 * 60_000,
  });
}

export function useActivity() {
  return useQuery({ queryKey: ["activity"], queryFn: () => api<Activity[]>("/api/activity"), refetchInterval: 5 * 60_000 });
}

const hm = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
export const localDay = (iso: string) => new Date(iso).toLocaleDateString("sv-SE");

/** A day's classes as read-only day blocks, so the day plan shows them with the rest. */
export function seanceBlocks(seances: Seance[] | undefined, day: string): DayBlock[] {
  return (seances ?? [])
    .filter((s) => localDay(s.startsAt) === day)
    .map(
      (s) =>
        ({
          id: `tt:${s.code}`,
          date: day,
          start: hm(s.startsAt),
          end: hm(s.endsAt),
          title: [s.title === s.subject || !s.subject ? s.title : `${s.title} · ${s.subject}`, s.room].filter(Boolean).join(" · "),
          kind: "school",
        }) as DayBlock,
    );
}

export const mergeBlocks = (a: DayBlock[], b: DayBlock[]) => [...a, ...b].sort((x, y) => x.start.localeCompare(y.start));

export interface GradeItem {
  title: string;
  kind: string | null;
  grade: string | null;
  note: number | null;
  coeff: number | null;
}
export interface GradeUnit {
  semester: number;
  code: string;
  title: string;
  grade: string | null;
  ects: number | null;
  group: number | null;
  items: GradeItem[];
}
export interface GradesData {
  units: GradeUnit[];
  lastRun: string | null;
  lastError: string | null;
  available: boolean;
}

export function useGrades() {
  return useQuery({ queryKey: ["grades"], queryFn: () => api<GradesData>("/api/grades"), staleTime: 10 * 60_000 });
}

/** A block's CCTL grades, for the exam they belong to. */
export function cctlGrades(units: GradeUnit[] | undefined, group: number | null): GradeItem[] {
  if (group === null) return [];
  return (units ?? []).filter((u) => u.group === group).flatMap((u) => u.items.filter((i) => /cctl/i.test(i.kind ?? "")));
}

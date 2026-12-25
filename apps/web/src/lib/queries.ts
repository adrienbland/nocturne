import { afterwards } from "../components/realm/spells/hold";
import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  BossFight,
  DailyContract,
  DayBlock,
  DeadlineItem,
  FocusSession,
  HabitItem,
  RpgEvent,
  RpgProfile,
  RpgStat,
  Scratchpad,
  TodaySummary,
  XpChange,
} from "@nocturne/shared";
import { api, ApiError } from "./api";
import { emitXp } from "./xp";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // A page seen this hour opens on what it said, then says the new.
      gcTime: 60 * 60_000,
      refetchOnWindowFocus: true,
      retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
    },
  },
});

export const qk = {
  today: ["today"] as const,
  contracts: ["contracts"] as const,
  history: ["contracts", "history"] as const,
  deadlines: ["deadlines"] as const,
  bosses: ["bosses"] as const,
  habits: ["habits"] as const,
  rpg: ["rpg"] as const,
  events: ["rpg", "events"] as const,
  focus: ["focus"] as const,
  day: (date: string) => ["day", date] as const,
  scratch: ["scratchpad"] as const,
};

export const useToday = () => useQuery({ queryKey: qk.today, queryFn: () => api<TodaySummary>("/api/today") });
export const useContracts = () => useQuery({ queryKey: qk.contracts, queryFn: () => api<DailyContract[]>("/api/contracts") });
export const useHistory = () => useQuery({ queryKey: qk.history, queryFn: () => api<DailyContract[]>("/api/contracts/history?limit=50") });
export const useDeadlines = () => useQuery({ queryKey: qk.deadlines, queryFn: () => api<DeadlineItem[]>("/api/deadlines") });
/** Asked once the last embers are out: a boss that dies on the page is not taken away in the middle. */
export const useBosses = () => useQuery({ queryKey: qk.bosses, queryFn: () => new Promise<void>((go) => afterwards(go)).then(() => api<BossFight[]>("/api/bosses")) });
export const useHabits = () => useQuery({ queryKey: qk.habits, queryFn: () => api<HabitItem[]>("/api/habits") });
export const useRpg = () => useQuery({ queryKey: qk.rpg, queryFn: () => api<RpgProfile>("/api/rpg") });
export const useEvents = () => useQuery({ queryKey: qk.events, queryFn: () => api<RpgEvent[]>("/api/rpg/events?limit=40") });
export const useActiveFocus = () => useQuery({ queryKey: qk.focus, queryFn: () => api<FocusSession | null>("/api/focus/active"), refetchInterval: 60_000 });
export const useDay = (date: string) => useQuery({ queryKey: qk.day(date), queryFn: () => api<DayBlock[]>(`/api/day?date=${date}`) });
export const useScratchpad = () => useQuery({ queryKey: qk.scratch, queryFn: () => api<Scratchpad>("/api/scratchpad"), staleTime: Infinity });

/** Mutation that refreshes everything game-related and forwards any XP change to the feedback layer. */
export function useAction<TVars, TRes extends { rpg?: XpChange | null } | unknown>(fn: (v: TVars) => Promise<TRes>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (res) => {
      const rpg = (res as { rpg?: XpChange | null } | null)?.rpg;
      emitXp(rpg ?? null);
      void qc.invalidateQueries();
    },
  });
}

export const actions = {
  createContract: (b: { title: string; priority?: number; stat?: RpgStat }) => api<DailyContract>("/api/contracts", { body: b }),
  toggleContract: (id: string) => api<{ id: string; completed: boolean; rpg: XpChange | null }>(`/api/contracts/${id}/toggle`, { method: "POST" }),
  updateContract: (id: string, b: Partial<Pick<DailyContract, "title" | "priority" | "stat">>) =>
    api<DailyContract>(`/api/contracts/${id}`, { method: "PATCH", body: b }),
  deleteContract: (id: string) => api(`/api/contracts/${id}`, { method: "DELETE" }),

  createDeadline: (b: { title: string; category: DeadlineItem["category"]; dueAt: string; url?: string }) => api<DeadlineItem>("/api/deadlines", { body: b }),
  toggleDeadline: (id: string) => api<{ id: string; completed: boolean; rpg: XpChange | null }>(`/api/deadlines/${id}/toggle`, { method: "POST" }),
  deleteDeadline: (id: string) => api(`/api/deadlines/${id}`, { method: "DELETE" }),

  createBoss: (b: { title: string; stat: RpgStat; dueAt?: string; subtasks: Array<{ title: string; damage?: number }> }) =>
    api<BossFight>("/api/bosses", { body: b }),
  toggleSubtask: (id: string, subId: string) => api<{ rpg: XpChange | null }>(`/api/bosses/${id}/subtasks/${subId}/toggle`, { method: "POST" }),
  addSubtask: (id: string, b: { title: string; damage?: number }) => api(`/api/bosses/${id}/subtasks`, { body: b }),
  updateBoss: (id: string, b: { title?: string; stat?: RpgStat; dueAt?: string | null; order?: string[] }) => api<BossFight>(`/api/bosses/${id}`, { method: "PATCH", body: b }),
  updateStep: (id: string, subId: string, b: { title?: string; damage?: number }) => api<BossFight>(`/api/bosses/${id}/subtasks/${subId}`, { method: "PATCH", body: b }),
  deleteStep: (id: string, subId: string) => api<BossFight>(`/api/bosses/${id}/subtasks/${subId}`, { method: "DELETE" }),
  deleteBoss: (id: string) => api(`/api/bosses/${id}`, { method: "DELETE" }),

  createHabit: (b: { name: string; stat: RpgStat }) => api<HabitItem>("/api/habits", { body: b }),
  logHabit: (id: string, date?: string) =>
    api<{ completed: boolean; rpg: XpChange | null }>(`/api/habits/${id}/log`, date ? { body: { date } } : { method: "POST" }),
  archiveHabit: (id: string) => api(`/api/habits/${id}`, { method: "DELETE" }),

  startFocus: (b: { minutes: number; contractId?: string; stat?: RpgStat }) => api<FocusSession>("/api/focus/start", { body: b }),
  completeFocus: (id: string) => api<{ session: FocusSession; rpg: XpChange | null }>(`/api/focus/${id}/complete`, { method: "POST" }),
  cancelFocus: (id: string) => api<FocusSession>(`/api/focus/${id}/cancel`, { method: "POST" }),

  createBlock: (b: Omit<DayBlock, "id">) => api<DayBlock>("/api/day/blocks", { body: b }),
  deleteBlock: (id: string) => api(`/api/day/blocks/${id}`, { method: "DELETE" }),

  saveScratchpad: (content: string) => api<Scratchpad>("/api/scratchpad", { method: "PUT", body: { content } }),
};

// ── Course library ──
export const useLibrary = () =>
  useQuery({ queryKey: ["library"], queryFn: () => api<import("@nocturne/shared").LibraryOverview>("/api/library"), staleTime: 60_000 });
export const useUnit = (id: string) =>
  useQuery({
    queryKey: ["library", "unit", id],
    queryFn: () => api<import("@nocturne/shared").LibraryUnit>(`/api/library/units/${id}`),
    staleTime: 60_000,
    enabled: !!id,
  });
export const useLibrarySearch = (q: string) =>
  useQuery({
    queryKey: ["library", "search", q],
    queryFn: () => api<import("@nocturne/shared").LibrarySearchHit[]>(`/api/library/search?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length >= 2,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

export function fileUrl(root: string, path: string, opts: { download?: boolean; preview?: boolean } = {}) {
  const q = `root=${root}&path=${encodeURIComponent(path)}${opts.download ? "&download=1" : ""}`;
  return `/api/library/${opts.preview ? "preview" : "file"}?${q}`;
}

export const useInbox = () => useQuery({ queryKey: ["library", "inbox"], queryFn: () => api<import("@nocturne/shared").InboxItem[]>("/api/library/inbox") });

export interface UploadResult {
  inbox: import("@nocturne/shared").InboxItem[];
  filed: { path: string; unitId: string }[];
  /** Zip entries left out (encrypted, too big). */
  skipped?: number;
}

/** File operations in the course folder (right-click menu, drag and drop). */
export const libraryActions = {
  move: (path: string, unitId: string) => api<{ path: string }>("/api/library/files/move", { body: { path, unitId } }),
  rename: (path: string, name: string) => api<{ path: string }>("/api/library/files/rename", { body: { path, name } }),
  trash: (path: string) => api<{ trashPath: string; originalPath: string }>("/api/library/files/trash", { body: { path } }),
  restore: (b: { trashPath: string; originalPath: string }) => api<{ path: string }>("/api/library/files/restore", { body: b }),
  setKind: (path: string, kind: import("@nocturne/shared").LibraryFileKind) => api("/api/library/file-kind", { method: "PUT", body: { path, kind } }),
  fileInbox: (id: string, b: { group: number | null; unit: number | null; kind?: import("@nocturne/shared").LibraryFileKind }) =>
    api<{ path: string; unitId: string }>(`/api/library/inbox/${id}/file`, { body: b }),
  deleteInbox: (id: string) => api(`/api/library/inbox/${id}`, { method: "DELETE" }),
  addLink: (unitId: string, url: string, label?: string) => api(`/api/library/units/${unitId}/links`, { body: label ? { url, label } : { url } }),
};

/** "b2-u7" → { group: 2, unit: 7 }; "nogroup-general" → nulls. */
export function parseUnitId(id: string): { group: number | null; unit: number | null } {
  const m = /^(?:b(\d+)|nogroup)-(?:u(\d+)|general)$/.exec(id);
  return { group: m?.[1] ? Number(m[1]) : null, unit: m?.[2] ? Number(m[2]) : null };
}

/** Multipart upload with progress (fetch has no upload progress). */
export function uploadFiles(files: File[], opts: { unit?: string; onProgress?: (ratio: number) => void } = {}): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    // A file from a dropped folder keeps its path ("Prosit 7/sujet.pdf"): the server uses it to guess the unit.
    for (const f of files) form.append("files", f, (f as File & { relPath?: string }).relPath || f.webkitRelativePath || f.name);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/library/inbox${opts.unit ? `?unit=${opts.unit}` : ""}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && opts.onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* empty */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as UploadResult);
      else reject(new ApiError(xhr.status, (body as { error?: string } | null)?.error ?? xhr.statusText, body));
    };
    xhr.onerror = () => reject(new ApiError(0, "network"));
    xhr.send(form);
  });
}

// ── Exams & timeline ──
export const useExams = () => useQuery({ queryKey: ["exams"], queryFn: () => api<import("@nocturne/shared").ExamItem[]>("/api/exams") });
export const useTimeline = () => useQuery({ queryKey: ["timeline"], queryFn: () => api<import("@nocturne/shared").TimelineItem[]>("/api/timeline") });
export const usePastExams = (group: number | null) =>
  useQuery({
    queryKey: ["library", "past-exams", group],
    queryFn: () => api<(import("@nocturne/shared").LibraryFile & { unitId: string; unitLabel: string })[]>(`/api/library/past-exams?group=${group}`),
    enabled: group !== null,
    staleTime: 60_000,
  });

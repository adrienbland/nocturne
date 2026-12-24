import type { LabBase, LabChecks, LabDataset, LabExamRow, LabHostState, LabJobState, LabLines, LabOllamaModel, LabQuality, LabQueue, LabRecipe, LabRowsPage, LabRun, LabScore, LabSmall, LabSmallFull, LabSource, LabUse } from "@nocturne/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "../../../i18n";
import { api, ApiError } from "../../../lib/api";
import { toast } from "../../../lib/menu";

export type DatasetFull = LabDataset & { checks: LabChecks };
export type Only = "all" | "issues" | "test";

/** What the server says about its card, the tools and the trainings; often while something runs. */
export const useHost = () =>
  useQuery({
    queryKey: ["lab", "models"],
    queryFn: () => api<LabHostState>("/api/lab/models"),
    refetchInterval: (q) => (q.state.data?.job ? 1500 : 20_000),
    retry: false,
  });
/** Every subject with its versions and their marks. */
export const useLines = (busy = false) => useQuery({ queryKey: ["lab", "lines"], queryFn: () => api<LabLines>("/api/lab/lines"), refetchInterval: (q) => (q.state.data?.exam ? 2000 : busy ? 5000 : 30_000) });
export const usePaper = (run: string | undefined, stamp: string) =>
  useQuery({ queryKey: ["lab", "paper", run, stamp], queryFn: () => api<{ scores: LabScore[]; rows: LabExamRow[] }>(`/api/lab/runs/${run}/paper`), enabled: !!run, placeholderData: keepPreviousData, retry: false });
export const useJobs = () => useQuery({ queryKey: ["lab", "jobs"], queryFn: () => api<LabJobState[]>("/api/lab/jobs"), refetchInterval: 30_000 });
export const useOllama = () => useQuery({ queryKey: ["lab", "ollama"], queryFn: () => api<LabOllamaModel[]>("/api/lab/ollama"), staleTime: 60_000, retry: false });
export const useSources = () => useQuery({ queryKey: ["lab", "sources"], queryFn: () => api<LabSource[]>("/api/lab/sources") });
export const useDatasets = () => useQuery({ queryKey: ["lab", "datasets"], queryFn: () => api<LabDataset[]>("/api/lab/datasets") });
export const useDataset = (id: string | undefined) => useQuery({ queryKey: ["lab", "dataset", id], queryFn: () => api<DatasetFull>(`/api/lab/datasets/${id}`), enabled: !!id, placeholderData: keepPreviousData });
export const useRows = (id: string, q: string, only: Only, limit: number) =>
  useQuery({
    queryKey: ["lab", "dataset", id, "rows", q, only, limit],
    queryFn: () => api<LabRowsPage>(`/api/lab/datasets/${id}/rows?${new URLSearchParams({ limit: String(limit), ...(q ? { q } : {}), ...(only !== "all" ? { only } : {}) })}`),
    placeholderData: keepPreviousData,
  });
export const useRecipes = () => useQuery({ queryKey: ["lab", "recipes"], queryFn: () => api<LabRecipe[]>("/api/lab/recipes"), refetchInterval: 60_000 });
export const useSmalls = () => useQuery({ queryKey: ["lab", "small"], queryFn: () => api<LabSmall[]>("/api/lab/small"), refetchInterval: 60_000 });
/** Its report; `open` is the administrator mode, which some of them ask for. */
export const useSmall = (id: string | undefined, open: boolean) => useQuery({ queryKey: ["lab", "small", id, open], queryFn: () => api<LabSmallFull>(`/api/lab/small/${id}`), enabled: !!id, placeholderData: keepPreviousData, retry: false });
export const useQuality = (id: string) => useQuery({ queryKey: ["lab", "dataset", id, "quality"], queryFn: () => api<LabQuality>(`/api/lab/datasets/${id}/quality`), placeholderData: keepPreviousData, staleTime: 20_000 });
export const useQueue = () => useQuery({ queryKey: ["lab", "queue"], queryFn: () => api<LabQueue>("/api/lab/queue"), refetchInterval: 30_000 });
export const useUses = () => useQuery({ queryKey: ["lab", "uses"], queryFn: () => api<LabUse[]>("/api/lab/uses"), refetchInterval: 60_000 });

/** One call, then everything of the lab is read again; a failure says why. */
export function useAct<A, R = unknown>(run: (a: A) => Promise<R>, done?: (r: R, a: A) => void) {
  const qc = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: run,
    onSuccess: (r, a) => done?.(r, a),
    onError: (e) => toast(e instanceof ApiError ? e.message : t("common.error"), { tone: "err" }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["lab"] }),
  });
}

/** The step where the test was best, when the rest of the training made it clearly worse. */
export function recites(run: Pick<LabRun, "evalLoss" | "status">): number | null {
  if (run.evalLoss.length < 5) return null;
  const best = run.evalLoss.reduce((a, b) => (b.loss < a.loss ? b : a));
  const last = run.evalLoss.at(-1)!;
  return last.loss > best.loss * 1.08 && best.step < last.step * 0.75 ? best.step : null;
}

export const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/, "");
/** About ten readings of the examples, four at a time. */
export const goodSteps = (rows: number) => Math.max(20, Math.min(1000, Math.round((rows * (rows < 200 ? 5 : 3)) / 4 / 10) * 10));
export const baseName = (bases: LabBase[] | undefined, id: string) => bases?.find((b) => b.id === id)?.label ?? id;
/** "42 %" or, for sentences, "0,42 en commun". */
export const percent = (v: number) => `${Math.round(v * 100)}\u00a0%`;
/** The settings a ready-made idea advises, on their way to the training form. */
export interface Order {
  dataset: string;
  settings: { base: string; steps: number; lr: number; rank: number };
}
export const fr = (v: number, d = 1) => (+v.toFixed(d) || 0).toLocaleString("fr-FR", { maximumFractionDigits: d });

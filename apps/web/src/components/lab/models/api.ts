import type { LabBase, LabChecks, LabDataset, LabHostState, LabRowsPage, LabRun } from "@nocturne/shared";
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
export const useDatasets = () => useQuery({ queryKey: ["lab", "datasets"], queryFn: () => api<LabDataset[]>("/api/lab/datasets") });
export const useDataset = (id: string | undefined) => useQuery({ queryKey: ["lab", "dataset", id], queryFn: () => api<DatasetFull>(`/api/lab/datasets/${id}`), enabled: !!id, placeholderData: keepPreviousData });
export const useRows = (id: string, q: string, only: Only, limit: number) =>
  useQuery({
    queryKey: ["lab", "dataset", id, "rows", q, only, limit],
    queryFn: () => api<LabRowsPage>(`/api/lab/datasets/${id}/rows?${new URLSearchParams({ limit: String(limit), ...(q ? { q } : {}), ...(only !== "all" ? { only } : {}) })}`),
    placeholderData: keepPreviousData,
  });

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

/** Learning and test errors on one axis: the test is only measured now and then, the line joins its points. */
export function errorCurves(run: Pick<LabRun, "loss" | "evalLoss">) {
  const x = [...new Set([...run.loss, ...run.evalLoss].map((p) => p.step))].sort((a, b) => a - b);
  const along = (pts: { step: number; loss: number }[]) => {
    let k = 0;
    return x.map((s) => {
      while (k < pts.length - 2 && pts[k + 1]!.step < s) k++;
      const a = pts[k]!;
      const b = pts[k + 1] ?? a;
      if (s <= a.step || a === b) return a.loss;
      return s >= b.step ? b.loss : a.loss + ((b.loss - a.loss) * (s - a.step)) / (b.step - a.step);
    });
  };
  let m = run.loss[0]?.loss ?? 0;
  const soft = run.loss.map((p) => ({ step: p.step, loss: (m += (p.loss - m) * 0.35) }));
  return { x, learn: run.loss.length ? along(soft) : [], test: run.evalLoss.length > 1 ? along(run.evalLoss) : [] };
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
    .slice(0, 40)
    .replace(/-+$/, "");
/** About ten readings of the examples, four at a time. */
export const goodSteps = (rows: number) => Math.max(20, Math.min(1000, Math.round((rows * (rows < 200 ? 5 : 3)) / 4 / 10) * 10));
export const baseName = (bases: LabBase[] | undefined, id: string) => bases?.find((b) => b.id === id)?.label ?? id;

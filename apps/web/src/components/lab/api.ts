import type { LabBrain, LabBrainFull, LabRecordResult, LabRecords, LabWorld } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api } from "../../lib/api";

export const useBrains = () => useQuery({ queryKey: ["lab", "brains"], queryFn: () => api<LabBrain[]>("/api/lab/brains") });
export const brainApi = {
  get: (id: string) => api<LabBrainFull>(`/api/lab/brains/${id}`),
  save: (b: { world: LabWorld; name: string; score: number; generation: number; thumb: string | null; data: unknown }) => api<LabBrain>("/api/lab/brains", { body: b }),
  rename: (id: string, name: string) => api<LabBrain>(`/api/lab/brains/${id}`, { method: "PATCH", body: { name } }),
  remove: (id: string) => api(`/api/lab/brains/${id}`, { method: "DELETE" }),
};

export const useRecords = () => useQuery({ queryKey: ["lab", "records"], queryFn: () => api<LabRecords>("/api/lab/records") });
export const sendRecord = (r: { world: LabWorld; score: number; generation: number; seed: number; challenge?: boolean }) => api<LabRecordResult>("/api/lab/records", { body: r });

const mq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
/** Less motion asked for, right now. */
export const calm = () => !!mq?.matches;
/** Follows the system setting while the page is open. */
export const useStill = () =>
  useSyncExternalStore(
    (l) => (mq?.addEventListener("change", l), () => mq?.removeEventListener("change", l)),
    () => !!mq?.matches,
  );

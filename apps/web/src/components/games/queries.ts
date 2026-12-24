import type { ArcadePack, ArcadeState, GateRun, GateRunResult } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { queryClient } from "../../lib/queries";

const KEY = ["arcade"];
export const useArcade = () => useQuery({ queryKey: KEY, queryFn: () => api<ArcadeState>("/api/arcade"), staleTime: 60_000 });
export const usePack = () => useQuery({ queryKey: ["arcade-pack"], queryFn: () => api<ArcadePack>("/api/arcade/pack"), staleTime: 5 * 60_000 });
export async function keepRun(run: GateRun): Promise<GateRunResult> {
  const r = await api<GateRunResult>("/api/arcade/runs", { body: run });
  queryClient.setQueryData(KEY, r.state);
  return r;
}

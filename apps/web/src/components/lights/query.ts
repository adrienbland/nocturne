import type { LightScene, LightSettings, LightsState } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { say } from "../server/kit";

type Patch = Partial<Omit<LightSettings, "scenes">> & { scenes?: Partial<Record<LightScene, boolean>> };

export const useLightsState = (every: number | false = false) => useQuery({ queryKey: ["lights"], queryFn: () => api<LightsState>("/api/lights"), staleTime: 60_000, refetchInterval: every, retry: false });

/** Changes a choice; the switch moves at once and comes back if the server refuses. */
export function useLightsSave() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Patch) => api<LightsState>("/api/lights", { method: "PUT", body }),
    onMutate: (b) =>
      qc.setQueryData<LightsState>(["lights"], (s) =>
        s && {
          ...s,
          settings: { ...s.settings, ...b, scenes: { ...s.settings.scenes, ...b.scenes }, outputs: { ...s.settings.outputs, ...b.outputs } },
          outputs: s.outputs.map((o) => ({ ...o, enabled: b.outputs?.[o.id] ?? o.enabled })),
        },
      ),
    onSuccess: (s) => qc.setQueryData(["lights"], s),
    onError: (e) => (say(e), void qc.invalidateQueries({ queryKey: ["lights"] })),
  });
}

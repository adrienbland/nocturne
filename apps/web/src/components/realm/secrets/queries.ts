import type { NightStats, Relic, Reliquary, SecretTold } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { queryClient } from "../../../lib/queries";

const KEY = ["realm"];
export const useReliquary = (enabled = true) => useQuery({ enabled, queryKey: KEY, queryFn: () => api<Reliquary>("/api/realm"), staleTime: 60_000 });
export const useNight = () => useQuery({ queryKey: ["realm", "night"], queryFn: () => api<NightStats>("/api/realm/night"), staleTime: 60_000 });
export const refreshReliquary = () => queryClient.invalidateQueries({ queryKey: KEY });

export const fetchUnseen = () => api<Relic[]>("/api/realm/unseen");
export const markSeen = (ids: string[]) => api("/api/realm/seen", { body: { ids } });
export const tellSecret = (id: string) => api<SecretTold>("/api/realm/secrets", { body: { id } });
export async function wear(ids: string[]) {
  queryClient.setQueryData(KEY, await api<Reliquary>("/api/realm/worn", { method: "PUT", body: { ids } }));
}

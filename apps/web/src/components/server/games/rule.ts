import type { GameRule, GameServer, GamesState } from "@nocturne/shared";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { useSend } from "../kit";
import { url } from "./shared";

/** Changes what Nocturne does by itself with this server. */
export function useRule(s: GameServer) {
  const qc = useQueryClient();
  return useSend(
    (p: Partial<GameRule>) => api<GameRule>(url(s.id), { method: "PUT", body: { ...s.rule, ...p } }),
    ["games"],
    (rule) => qc.setQueryData<GamesState>(["games"], (g) => g && { ...g, servers: g.servers.map((o) => (o.id === s.id ? { ...o, rule } : o)) }),
  );
}

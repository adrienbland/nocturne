import type { ServerMarks } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { say } from "../kit";

/** What one noted here: names of devices, doors one knows, how far one read. The same on every device. */
const KEY = ["server-marks"];
export function useMarks() {
  const qc = useQueryClient();
  const marks = useQuery({ queryKey: KEY, queryFn: () => api<ServerMarks>("/api/server/marks"), staleTime: 60_000, retry: false }).data;
  const set = (change: Partial<ServerMarks>) => {
    qc.setQueryData<ServerMarks>(KEY, (m) => m && { ...m, ...change });
    api<ServerMarks>("/api/server/marks", { method: "PUT", body: change }).then(
      (m) => qc.setQueryData(KEY, m),
      (e) => (say(e), void qc.invalidateQueries({ queryKey: KEY })),
    );
  };
  return { marks, set };
}

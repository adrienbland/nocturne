import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { BulkRun, Container } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Meter } from "../../ui";
import { Confirm, useSend } from "../kit";
import { Impact, VITAL } from "./common";

/** One action on a chosen group: done one by one by the server, in the order they need each other. */
export function Bulk({ names, all, admin }: { names: string[] | null; all: Container[]; admin: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const [ask, setAsk] = useState<"stop" | "restart" | null>(null);
  const q = useQuery({ queryKey: ["container-bulk"], queryFn: () => api<BulkRun | null>("/api/server/docker/bulk"), refetchInterval: (x) => (x.state.data && !x.state.data.endedAt ? 1000 : false), retry: false });
  const run = useSend((b: { action: BulkRun["action"]; names: string[] }) => api<BulkRun>("/api/server/docker/bulk", { body: b }), ["container-bulk"]);
  const now = q.data && !q.data.endedAt ? q.data : null;
  const was = useRef(false);
  useEffect(() => {
    if (was.current && q.data?.endedAt) {
      const bad = q.data.items.filter((i) => i.state === "failed");
      void qc.invalidateQueries({ queryKey: ["containers"] });
      toast(bad.length ? t("dk.bulk.bad", { names: bad.map((i) => `${i.name} (${i.error})`).join(", ").slice(0, 300) }) : t("dk.bulk.done", { n: q.data.items.length }), bad.length ? { tone: "err", ms: 9000 } : {});
    }
    was.current = !!now;
  }, [q.data, now, qc, t]);
  if (!names && !now) return null;
  const picked = all.filter((c) => names?.includes(c.name));
  const start = picked.filter((c) => c.state !== "running" && c.state !== "paused");
  const stop = picked.filter((c) => (c.state === "running" || c.state === "paused") && !c.self);
  const restart = picked.filter((c) => c.state === "running");
  const go = (action: BulkRun["action"], list: Container[]) => run.mutate({ action, names: list.map((c) => c.name) });
  const target = ask === "stop" ? stop : restart;
  const vital = target.find((c) => VITAL.test(c.name));
  // The question is outside the bar: inside, it would lie under the phone's tab bar.
  return (
    <>
      <div className="panel sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 mx-auto mt-4 flex w-full max-w-3xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 shadow-lift md:bottom-5" role="region" aria-label={t("dk.bulk.start")}>
        {now ? (
          <div className="w-full" role="status">
            <p className="mb-2 flex justify-between gap-4 text-[15px] text-ivory-100">
              <span className="min-w-0 truncate">{t(`dk.bulk.${now.action}ing`, { name: now.items.find((i) => i.state === "running")?.name ?? "" })}</span>
              <span className="num shrink-0 text-ivory-400">
                {now.items.filter((i) => i.state === "done" || i.state === "failed").length} / {now.items.length}
              </span>
            </p>
            <Meter value={now.items.filter((i) => i.state === "done" || i.state === "failed").length / now.items.length} label={t("server.jobs")} tone="ivory" />
          </div>
        ) : (
          <>
            <span className="mr-auto w-full text-[15px] text-ivory-200 sm:w-auto">{picked.length ? t(picked.length > 1 ? "dk.bulk.n" : "dk.bulk.one", { n: picked.length }) : t("dk.bulk.choose")}</span>
            <button className="pill-line" disabled={!admin || !start.length || run.isPending} onClick={() => go("start", start)}>
              {t("server.do.start")}
            </button>
            <button className="pill-line" disabled={!admin || !restart.length || run.isPending} onClick={() => setAsk("restart")}>
              {t("server.do.restart")}
            </button>
            <button className="pill-red" disabled={!admin || !stop.length || run.isPending} onClick={() => setAsk("stop")}>
              {t("server.do.stop")}
            </button>
            {!admin && <p className="w-full text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
          </>
        )}
      </div>
      {ask && (
        <Confirm title={t(ask === "stop" ? "dk.bulk.stopTitle" : "dk.bulk.restartTitle", { n: target.length })} action={t(`server.do.${ask}`)} typed={ask === "stop" ? vital?.name : undefined} onYes={() => go(ask, target)} onClose={() => setAsk(null)}>
          <p className="break-words text-ivory-100">{target.map((c) => c.name).join(", ")}</p>
          <p>{t(vital ? "server.vital.lead" : ask === "stop" ? "server.stop.lead" : "dk.restart.lead")}</p>
          <Impact names={target.map((c) => c.name)} restart={ask === "restart"} />
        </Confirm>
      )}
    </>
  );
}

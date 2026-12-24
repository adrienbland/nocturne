import type { Container } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Confirm, useSend } from "../kit";
import { Impact, VITAL } from "./common";
import { lng } from "../engine/lng";

/** What can be done to one container, the same from its lantern, its line and its sheet: the serious ones ask first. */
export type Action = "start" | "stop" | "restart" | "pause" | "unpause" | "crash" | "remove";

export const actionsOf = (c: Container): Action[] =>
  c.state === "running" || c.state === "restarting" ? (c.self ? ["restart"] : ["restart", "stop", "pause", ...(c.chaos ? (["crash"] as const) : [])]) : c.state === "paused" ? ["unpause", "stop"] : ["start"];

export function useActs(onRemoved?: () => void) {
  const t = useT();
  const [ask, setAsk] = useState<{ c: Container; a: Action } | null>(null);
  const act = useSend(
    ({ c, a }: { c: Container; a: Action }) =>
      a === "remove"
        ? api(`/api/server/docker/containers/${c.name}`, { method: "DELETE" })
        : a === "crash"
          ? api<{ recovered: boolean; ms: number | null }>(`/api/server/containers/${c.name}/crash`, { method: "POST" })
          : api(`/api/server/containers/${c.name}`, { body: { action: a } }),
    ["containers", "container", "pulse", "hub-events", "docker-storage"],
    (r, { c, a }) => {
      if (a === "remove") return toast(t("dk.removed", { name: c.name })), onRemoved?.();
      if (a !== "crash") return void toast(t(`server.done.${a}`, { name: c.name }));
      const x = r as { recovered: boolean; ms: number | null };
      toast(x.recovered ? t("server.done.crash", { s: ((x.ms ?? 0) / 1000).toLocaleString(lng(), { maximumFractionDigits: 1 }) }) : t("server.done.dead"), { tone: x.recovered ? "ok" : "err", ms: 9000 });
    },
  );
  const press = (c: Container, a: Action) => (a === "stop" || a === "crash" || a === "remove" || (a === "restart" && (c.self || VITAL.test(c.name))) ? setAsk({ c, a }) : act.mutate({ c, a }));
  const c = ask?.c;
  const a = ask?.a;
  return {
    press,
    busy: act.isPending,
    doing: act.isPending ? act.variables : null,
    dialog: c && a && (
      <Confirm
        title={t(a === "remove" ? "dk.remove.title" : a === "crash" ? "server.crash.title" : a === "stop" ? "server.stop.title" : "server.restart.title", { name: c.name })}
        action={a === "remove" ? t("dk.remove") : t(`server.do.${a}`)}
        typed={a === "stop" && VITAL.test(c.name) ? c.name : undefined}
        onYes={() => act.mutate({ c, a })}
        onClose={() => setAsk(null)}
      >
        <p>{t(a === "remove" ? "dk.remove.lead" : a === "crash" ? "server.crash.lead" : c.self ? "server.self.lead" : VITAL.test(c.name) ? "server.vital.lead" : a === "restart" ? "dk.restart.lead" : c.owner === "portainer" ? "dk.stop.portainer" : "server.stop.lead")}</p>
        {a === "remove" && c.owner === "compose" && <p>{t("dk.remove.compose")}</p>}
        {(a === "stop" || a === "restart") && <Impact names={[c.name]} restart={a === "restart"} />}
      </Confirm>
    ),
  };
}

import type { GameServer } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { copyText } from "../../../lib/menu";
import { Group, SwitchRow } from "../../ui";
import { useAdmin } from "../admin";
import { useSend } from "../kit";
import { useRule } from "./rule";
import { url } from "./shared";

interface Rule {
  id: string;
  onType: string;
  contains: string | null;
  action: string;
}
const TELL: [string, MessageKey][] = [
  ["game.joined", "gm.a.joined"],
  ["game.started", "gm.a.started"],
  ["game.stopped", "gm.a.stopped"],
  ["game.crashed", "gm.a.crashed"],
];

/** What this server does by itself, whom it tells, and the link that lets friends start it. */
export function Auto({ s }: { s: GameServer }) {
  const t = useT();
  const admin = useAdmin();
  const rule = useRule(s);
  const link = useSend((on: boolean) => api(url(s.id, "/link"), { method: "PUT", body: { on } }), ["games"]);
  const rules = useQuery({ queryKey: ["rules"], queryFn: () => api<Rule[]>("/api/server/rules") }).data;
  const mine = (type: string) => rules?.find((r) => r.onType === type && r.contains === s.id && r.action === "notify");
  const tell = useSend(
    ({ type, on, label }: { type: string; on: boolean; label: string }) =>
      on
        ? api("/api/server/rules", { body: { name: `${s.name} : ${label}`.slice(0, 80), enabled: true, onType: type, contains: s.id, action: "notify", params: { channel: "homelab", message: "{title}" }, cooldownS: type === "game.joined" ? 600 : 0 } })
        : api(`/api/server/rules/${mine(type)!.id}`, { method: "DELETE" }),
    ["rules"],
  );
  const at = `${location.origin}/play/${s.link}`;
  const minutes = [0, 10, 20, 30, 60, 120];
  return (
    <div className="[&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
      <Group title={t("gm.a.empty")} lead={t("server.g.hint")}>
        <div className="row flex min-h-14 flex-wrap items-center justify-between gap-3 py-2">
          <label htmlFor="gm-stop" className="text-[15px] text-ivory-100">
            {t("gm.a.stop")}
          </label>
          <select id="gm-stop" className="field w-auto pr-8" value={s.rule.autoStop} disabled={!admin.open} onChange={(e) => rule.mutate({ autoStop: Number(e.target.value) })}>
            {[...new Set([...minutes, s.rule.autoStop])]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n ? t("server.g.after", { n }) : t("server.g.never")}
                </option>
              ))}
          </select>
        </div>
        <SwitchRow label={t("watch.g.onStop")} checked={!!s.rule.backup} disabled={!admin.open} onChange={(backup) => rule.mutate({ backup })} />
        {s.state === "running" && s.players === null && <p className="mt-3 text-[13px] leading-relaxed text-ember-400">{t(s.kind === "palworld" ? "gm.a.palworld" : "gm.a.blind")}</p>}
      </Group>
      <Group title={t("gm.a.friends")} lead={t("gm.a.friendsLead")}>
        <SwitchRow label={t("gm.a.link")} checked={!!s.link} disabled={!admin.open || link.isPending} onChange={(on) => link.mutate(on)} />
        {s.link && (
          <div className="py-3">
            <div className="flex flex-wrap items-center gap-2">
              <input className="field min-w-0 flex-1 basis-60 font-mono text-[13px]" readOnly value={at} aria-label={t("gm.a.link")} onFocus={(e) => e.currentTarget.select()} />
              <button className="pill-red" onClick={() => void copyText(at, t("gm.copied"))}>
                {t("server.copy")}
              </button>
            </div>
            <p className="mt-2.5 text-[13px] leading-relaxed text-ivory-400">{t("gm.a.linkOff")}</p>
            {!s.rule.autoStop && (
              <p className="mt-2 text-[13px] text-ember-400">
                {t("gm.a.linkStop")}{" "}
                <button className="link" disabled={!admin.open} onClick={() => rule.mutate({ autoStop: 30 })}>
                  {t("gm.a.linkStopDo")}
                </button>
              </p>
            )}
          </div>
        )}
      </Group>
      <Group title={t("gm.a.tell")} lead={t("gm.a.tellLead")}>
        {TELL.map(([type, label]) => (
          <SwitchRow key={type} label={t(label)} checked={!!mine(type)} disabled={!admin.open || !rules || tell.isPending} onChange={(on) => tell.mutate({ type, on, label: t(label) })} />
        ))}
      </Group>
    </div>
  );
}

import type { GameBackup, GameServer } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { openMenu, toast } from "../../../lib/menu";
import { Icon } from "../../Icon";
import { Empty, LoadError, SectionTitle, Skeleton, SwitchRow } from "../../ui";
import { bytes, useAdmin } from "../admin";
import { Confirm, dayClock, useSend } from "../kit";
import { url } from "./shared";
import { useRule } from "./rule";

/** The copies of a game's world, kept by the panel. */
export function Copies({ s }: { s: GameServer }) {
  const t = useT();
  const admin = useAdmin();
  const rule = useRule(s);
  const [name, setName] = useState("");
  const [ask, setAsk] = useState<{ b: GameBackup; what: "restore" | "remove" } | null>(null);
  const q = useQuery({
    queryKey: ["game-copies", s.id],
    queryFn: () => api<{ limit: number; items: GameBackup[] }>(url(s.id, "/backups")),
    refetchInterval: (x) => (x.state.data?.items.some((b) => b.ok === null) ? 3000 : false),
    retry: false,
  });
  const now = useSend(() => api(url(s.id, "/backups"), { body: name.trim() ? { name: name.trim() } : {} }), ["game-copies"], () => (setName(""), toast(t("watch.g.copyStarted"), { tone: "ok" })));
  const act = useSend(({ b, what }: { b: string; what: "lock" | "restore" | "remove" }) => (what === "remove" ? api(url(s.id, `/backups/${b}`), { method: "DELETE" }) : api(url(s.id, `/backups/${b}/${what}`), { method: "POST" })), ["game-copies"], (_r, v) => {
    if (v.what === "restore") toast(t("gm.b.restoring"), { tone: "ok" });
  });
  // The panel's address is signed for a few minutes: asked at the last moment.
  const get = useSend((b: string) => api<{ url: string }>(url(s.id, `/backups/${b}/link`), { method: "POST" }), [], (r) => void window.open(r.url, "_blank", "noopener"));
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-48" />;
  const { limit } = q.data;
  const items = [...q.data.items].sort((a, b) => b.at.localeCompare(a.at));
  if (!limit) return <Empty title={t("gm.b.none")}>{t("watch.g.noLimit")}</Empty>;
  return (
    <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section>
        <SectionTitle>{t("gm.b.title", { n: items.length, m: limit })}</SectionTitle>
        <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => (e.preventDefault(), now.mutate())}>
          <input className="field min-w-0 flex-1 basis-52" maxLength={100} placeholder={t("gm.b.name")} aria-label={t("gm.b.name")} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="pill-red" disabled={!admin.open || now.isPending || items.some((b) => b.ok === null)}>
            {t("watch.g.copyNow")}
          </button>
        </form>
        <ul>
          {items.map((b) => (
            <li key={b.id} className="row flex min-h-14 items-center gap-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] text-ivory-100">{/^Backup at /.test(b.name) ? dayClock(b.at) : b.name}</span>
                <span className="num block text-[13px] text-ivory-400">
                  {!/^Backup at /.test(b.name) && `${dayClock(b.at)}, `}
                  {b.ok === null ? <span className="text-ember-400">{t("watch.g.making")}</span> : b.ok ? bytes(b.bytes) : <span className="text-crimson-400">{t("watch.g.failed")}</span>}
                  {b.locked && `, ${t("watch.g.locked")}`}
                </span>
              </span>
              <button
                className="pill-ghost shrink-0"
                disabled={!admin.open || b.ok === null}
                aria-label={t("gm.b.more", { n: dayClock(b.at) })}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  openMenu({
                    x: r.right,
                    y: r.bottom + 4,
                    touch: false,
                    entries: [
                      b.ok && { label: t("gm.b.download"), icon: "download", run: () => get.mutate(b.id) },
                      { label: t(b.locked ? "gm.b.unlock" : "gm.b.lock"), icon: "shield", run: () => act.mutate({ b: b.id, what: "lock" }) },
                      b.ok && { label: t("gm.b.restore"), icon: "refresh", run: () => setAsk({ b, what: "restore" }) },
                      !b.locked && "sep",
                      !b.locked && { label: t("gm.b.remove"), icon: "trash", danger: true, run: () => setAsk({ b, what: "remove" }) },
                    ],
                  });
                }}
              >
                <Icon name="more" className="size-5" />
              </button>
            </li>
          ))}
        </ul>
        {!items.length && <p className="py-3 text-sm text-ivory-400">{t("watch.g.noCopy")}</p>}
      </section>
      <section>
        <SectionTitle>{t("gm.b.auto")}</SectionTitle>
        <SwitchRow label={t("gm.b.onRestart")} hint={t("gm.b.onRestartHint")} checked={!!s.rule.copyRestart} disabled={!admin.open} onChange={(copyRestart) => rule.mutate({ copyRestart })} />
        <SwitchRow label={t("watch.g.onStop")} checked={!!s.rule.backup} disabled={!admin.open} onChange={(backup) => rule.mutate({ backup })} />
        <p className="mt-3 text-[13px] leading-relaxed text-ivory-400">{t("watch.g.limit", { n: limit })}</p>
      </section>
      {ask && (
        <Confirm title={t(ask.what === "restore" ? "gm.b.restore" : "gm.b.remove")} action={t(ask.what === "restore" ? "gm.b.restore" : "gm.b.remove")} typed={ask.what === "restore" ? s.name : undefined} onYes={() => act.mutate({ b: ask.b.id, what: ask.what })} onClose={() => setAsk(null)}>
          <p>{t(ask.what === "restore" ? "gm.b.restoreText" : "gm.b.removeText", { d: dayClock(ask.b.at), s: s.name })}</p>
          {ask.what === "restore" && s.state !== "offline" && <p className="text-ember-400">{t("gm.b.stopFirst")}</p>}
        </Confirm>
      )}
    </div>
  );
}

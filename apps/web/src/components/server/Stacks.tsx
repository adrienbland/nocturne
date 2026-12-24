import { useQuery } from "@tanstack/react-query";
import type { Stack, StacksState } from "@nocturne/shared";
import { useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { Empty, LoadError, PlusIcon, SectionTitle, Skeleton, Switch, SwitchRow } from "../ui";
import { useAdmin } from "./admin";
import { Impact } from "./docker/common";
import { NewService, ServiceSheet } from "./docker/Service";
import { Confirm, Jobs, StateDot, useAgo, useSend } from "./kit";

/** Services described in Git: the repository says what must run, this page shows the gap and closes it. */

const STATE: Record<Stack["state"], MessageKey> = { synced: "server.s.synced", drift: "server.s.drift", extra: "server.s.extra", off: "server.s.off", error: "server.s.error" };

export function StacksView() {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["stacks"], queryFn: () => api<StacksState>("/api/server/stacks"), refetchInterval: 20_000, retry: false });
  const [off, setOff] = useState<Stack | null>(null);
  const [making, setMaking] = useState(false);
  // "?s=name" opens a service; "from" and "to" bring a newer version of one of its images.
  const [loc, go] = useLocation();
  const asked = new URLSearchParams(useSearch());
  const open = asked.get("s");
  const [from, to] = [asked.get("from"), asked.get("to")];
  const show = (name: string | null) => go(`${loc}?t=stacks${name ? `&s=${name}` : ""}`, { replace: true });
  const run = useSend((b: { name?: string; action: string }) => api<{ jobs?: unknown[] }>("/api/server/stacks", { body: b }), ["server-jobs", "stacks"], (r, b) => {
    if (b.action === "sync" && !r.jobs?.length) toast(t("server.s.already"));
  });
  const auto = useSend((v: boolean) => api("/api/server/stacks", { method: "PUT", body: { auto: v } }), ["stacks"]);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const { repo, stacks, root } = q.data;
  const maker = making && <NewService onClose={() => setMaking(false)} onCreated={() => setMaking(false)} />;
  const add = (
    <button className="pill-line" onClick={() => setMaking(true)}>
      <PlusIcon /> {t("dk.new")}
    </button>
  );
  if (!root || !repo || !stacks.length)
    return (
      <>
        <Jobs onDone={() => void q.refetch()} />
        <Empty title={t("server.s.noneTitle")} action={add}>
          {t("dk.none")}
        </Empty>
        {maker}
      </>
    );
  const gap = stacks.filter((s) => s.state === "drift" || s.state === "extra").length;
  const cats = [...new Set(stacks.map((s) => s.category))].sort((a, b) => a.localeCompare(b));
  return (
    <>
      <p className="voice mb-6 max-w-[42ch] text-[clamp(1.2rem,2.2vw,1.6rem)] text-ivory-100">{gap ? t(gap > 1 ? "server.s.gapN" : "server.s.gap1", { n: gap }) : t("server.s.ok")}</p>
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <button className={gap || repo.behind ? "pill-red" : "pill-line"} disabled={!admin.open || run.isPending} onClick={() => run.mutate({ action: "sync" })}>
          <Icon name="refresh" className="size-4" /> {t("server.s.sync")}
        </button>
        {add}
        {!admin.open && <span className="text-[13px] text-ivory-500">{t("server.needAdmin")}</span>}
      </div>
      <Jobs onDone={() => void q.refetch()} />
      {cats.map((cat) => (
        <section key={cat} className="mb-9">
          <h3 className="mb-1 text-sm font-medium text-ivory-400">{cat}</h3>
          <ul>
            {stacks
              .filter((s) => s.category === cat)
              .map((s) => (
                <li key={s.name} className="row flex gap-4 py-4">
                  <Logo kind="app" name={s.title} hint={s.services.map((x) => x.name).join(" ")} size={36} pick className="self-start" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <button className="title text-left text-lg text-ivory-50 underline-offset-4 hover:underline" onClick={() => show(s.name)}>
                        {s.title}
                      </button>
                      <span className={`flex items-center gap-2 text-sm ${s.state === "error" || s.state === "drift" ? "text-ember-400" : "text-ivory-400"}`}>
                        <StateDot tone={s.state === "synced" ? "on" : s.state === "off" ? "off" : s.state === "error" ? "bad" : "wait"} />
                        {t(STATE[s.state])}
                      </span>
                    </p>
                    <p className="mt-1 max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{s.about}</p>
                    {s.note && <p className="mt-1.5 max-w-[60ch] text-[13px] leading-relaxed text-ivory-500">{s.note}</p>}
                    {s.error && <p className="mt-2 break-words font-mono text-xs text-crimson-400">{s.error}</p>}
                    {s.missing.length > 0 && <p className="mt-2 text-sm text-ember-400">{t("server.s.missing", { file: `${s.name}/.env`, keys: s.missing.join(", ") })}</p>}
                    {(s.state === "drift" || s.state === "extra") && (
                      <ul className="mt-2 space-y-0.5 text-[13px] text-ivory-400">
                        {s.services
                          .filter((x) => x.sync !== "ok" || x.state !== "running")
                          .map((x) => (
                            <li key={x.name}>
                              {x.name} : {t(x.sync === "drift" ? "server.s.changed" : x.sync === "removed" ? "server.s.removed" : x.state === "paused" ? "server.c.paused" : "server.s.absent")}
                            </li>
                          ))}
                      </ul>
                    )}
                    <p className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                        {s.enabled && s.url && (
                          <a className="link text-ivory-100" href={s.url} target="_blank" rel="noopener">
                            {t("server.s.open")}
                          </a>
                        )}
                        <button className="link" onClick={() => show(s.name)}>
                          {t("dk.sv.edit")}
                        </button>
                        {s.enabled && (
                          <button className="link" disabled={!admin.open || run.isPending} onClick={() => run.mutate({ name: s.name, action: "update" })}>
                            {t("server.s.update")}
                          </button>
                        )}
                    </p>
                  </div>
                  <Switch label={s.title} checked={s.enabled} disabled={!admin.open || run.isPending} onChange={(on) => (on ? run.mutate({ name: s.name, action: "enable" }) : setOff(s))} />
                </li>
              ))}
          </ul>
        </section>
      ))}
      <SectionTitle>{t("server.s.repo")}</SectionTitle>
      <div className="grid gap-x-12 gap-y-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 break-all font-mono text-[13px] text-ivory-500">{root}</p>
          <SwitchRow label={t("server.s.auto")} hint={t("server.s.autoHint")} checked={q.data.auto} disabled={!admin.open} onChange={(v) => auto.mutate(v)} />
          {repo.dirty > 0 && <p className="mt-2 text-sm text-ember-400">{t("server.s.dirty", { n: repo.dirty })}</p>}
        </div>
        <ol className="text-sm">
          {repo.commits.map((c) => (
            <li key={c.hash} className="row flex items-baseline gap-3 py-2">
              <span className="font-mono text-xs text-ivory-500">{c.hash}</span>
              <span className="min-w-0 flex-1 truncate text-ivory-200">{c.subject}</span>
              <span className="num shrink-0 text-ivory-500">{ago(c.date)}</span>
            </li>
          ))}
        </ol>
      </div>
      {off && (
        <Confirm title={t("server.s.offTitle", { name: off.title })} action={t("server.do.stop")} onYes={() => run.mutate({ name: off.name, action: "disable" })} onClose={() => setOff(null)}>
          <p>{t("server.s.offLead")}</p>
          <Impact names={off.services.flatMap((x) => (x.container ? [x.container] : []))} />
        </Confirm>
      )}
      {maker}
      {open && stacks.some((s) => s.name === open) && <ServiceSheet key={open} name={open} swap={from && to ? { from, to } : undefined} onClose={() => show(null)} />}
    </>
  );
}

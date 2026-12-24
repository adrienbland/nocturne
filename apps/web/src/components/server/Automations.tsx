import { useQuery } from "@tanstack/react-query";
import type { Container, StacksState } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { copyText, toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog, Empty, Field, LoadError, SectionTitle, Skeleton, Switch } from "../ui";
import { useAdmin } from "./admin";
import { Confirm, useAgo, useSend } from "./kit";

type ActionKind = "notify" | "container" | "stack" | "game" | "eco" | "webhook" | "capture" | "backup" | "chaos";
interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  onType: string;
  contains: string | null;
  action: ActionKind;
  params: Record<string, string>;
  cooldownS: number;
  at: string | null;
  days: string | null;
  lastRunAt: string | null;
  lastResult: string | null;
}
type Draft = Omit<Rule, "id" | "lastRunAt" | "lastResult" | "at" | "days"> & { id?: string; at?: string | null; days?: string | null };

const WHEN: [string, MessageKey][] = [
  ["schedule", "watch.a.schedule"],
  ["app.down", "watch.a.appDown"],
  ["app.up", "watch.a.appUp"],
  ["container.stopped", "server.when.stopped"],
  ["container.unhealthy", "server.when.sick"],
  ["container.looping", "server.when.looping"],
  ["network.alert", "server.when.alert"],
  ["honeypot.visit", "server.when.pot"],
  ["game.joined", "server.when.joined"],
  ["game.stopped", "server.when.gameStopped"],
  ["git.commit", "server.when.commit"],
  ["preview.ready", "server.when.preview"],
  ["preview.failed", "server.when.previewFailed"],
  ["budget.low_balance", "server.when.lowBalance"],
  ["budget.envelope_exceeded", "server.when.envelope"],
  ["budget.price_rise", "server.when.price"],
  ["budget.envelope_low", "watch.a.envelopeLow"],
  ["budget.unusual_spending", "watch.a.unusual"],
  ["budget.renewal", "watch.a.renewal"],
  ["budget.charged_after_end", "watch.a.charged"],
  ["budget.loan_due", "watch.a.loan"],
  ["budget.imported", "watch.a.imported"],
  ["budget.bank_expiring", "watch.a.bank"],
  ["build.failed", "watch.a.buildFailed"],
  ["build.done", "watch.a.buildDone"],
  ["git.push", "watch.a.push"],
  ["lab.training_done", "server.when.training"],
  ["eco.sleep", "server.when.eco"],
  ["backup.failed", "watch.a.backupFailed"],
  ["backup.done", "watch.a.backupDone"],
  ["chaos.down", "watch.a.chaosDown"],
];
const THEN: [ActionKind, MessageKey][] = [
  ["notify", "server.then.notify"],
  ["container", "server.then.container"],
  ["stack", "server.then.stack"],
  ["game", "server.then.game"],
  ["eco", "server.then.eco"],
  ["capture", "server.then.capture"],
  ["backup", "watch.a.backup"],
  ["chaos", "watch.a.chaos"],
  ["webhook", "server.then.webhook"],
];
const DO: Record<string, MessageKey> = {
  start: "server.do.start",
  stop: "server.do.stop",
  restart: "server.do.restart",
  pause: "server.do.pause",
  unpause: "server.do.unpause",
  enable: "server.do.start",
  disable: "server.do.stop",
  update: "server.do.update",
  sleep: "server.q.sleep",
  wake: "server.q.wake",
  backup: "watch.a.copyWorld",
};
const DOS: Partial<Record<ActionKind, string[]>> = { container: ["restart", "start", "stop", "pause", "unpause"], stack: ["enable", "disable", "update"], game: ["start", "stop", "restart", "backup"], eco: ["sleep", "wake"] };

const useRules = () => useQuery({ queryKey: ["rules"], queryFn: () => api<Rule[]>("/api/server/rules"), refetchInterval: 20_000 });
const useGames = (on: boolean) => useQuery({ queryKey: ["ptero"], queryFn: () => api<{ servers: { id: string; name: string }[] }>("/api/ptero/servers"), enabled: on, retry: false }).data?.servers ?? [];

const EXAMPLES: [MessageKey, Omit<Draft, "name">][] = [
  ["server.ex.crash", { enabled: true, onType: "container.stopped", contains: null, action: "notify", params: { channel: "homelab", message: "{title}" }, cooldownS: 300 }],
  ["watch.a.exDown", { enabled: true, onType: "app.down", contains: null, action: "notify", params: { channel: "homelab", message: "{title}" }, cooldownS: 300 }],
  ["watch.a.exChaos", { enabled: true, onType: "schedule", contains: null, action: "chaos", params: {}, cooldownS: 0, at: "15:00", days: "6" }],
  ["server.ex.alert", { enabled: true, onType: "network.alert", contains: null, action: "notify", params: { channel: "homelab", message: "{title} ({data.from})" }, cooldownS: 600 }],
  ["server.ex.pause", { enabled: true, onType: "manual", contains: null, action: "eco", params: { do: "sleep" }, cooldownS: 0 }],
];

export function AutomationsView() {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const q = useRules();
  const games = useGames(!!q.data?.some((r) => r.action === "game"));
  const [edit, setEdit] = useState<Draft | null>(null);
  const run = useSend((r: Rule) => api<{ ok: boolean; result: string }>(`/api/server/rules/${r.id}/run`, { method: "POST" }), ["rules", "containers", "eco"], (x) => void toast(x.result, { tone: x.ok ? "ok" : "err" }));
  const save = useSend((r: Draft) => {
    const { name, enabled, onType, contains, action, params, cooldownS } = r;
    const timed = onType === "schedule" ? { at: r.at ?? "08:00", days: r.days ?? "1234567" } : {};
    const body = { name, enabled, onType, contains, action, params, cooldownS, ...timed };
    return r.id ? api(`/api/server/rules/${r.id}`, { method: "PUT", body }) : api("/api/server/rules", { body });
  }, ["rules"], () => setEdit(null));
  const drop = useSend((id: string) => api(`/api/server/rules/${id}`, { method: "DELETE" }), ["rules"], () => setEdit(null));
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72" />;
  const quick = q.data.filter((r) => r.onType === "manual");
  const rules = q.data.filter((r) => r.onType !== "manual");
  const blank = (onType: string): Draft => ({ name: "", enabled: true, onType, contains: null, action: onType === "manual" ? "container" : "notify", params: onType === "manual" ? { do: "restart" } : { channel: "homelab", message: "{title}" }, cooldownS: onType === "manual" ? 0 : 60 });
  const what = (r: Rule) => {
    const d = r.params.do && DO[r.params.do] ? t(DO[r.params.do]!) : "";
    const target = r.action === "game" ? (games.find((g) => g.id === r.params.id)?.name ?? "") : (r.params.name ?? "");
    return r.action === "container" || r.action === "stack" || r.action === "game" ? `${d} ${target}` : r.action === "eco" ? d : t(THEN.find(([k]) => k === r.action)![1]);
  };
  const hours = (r: Rule) => {
    const days = r.days ?? "1234567";
    const at = { t: r.at ?? "" };
    if (days === "1234567") return t("watch.a.everyDay", at);
    if (days === "12345") return t("watch.a.weekdays", at);
    if (days === "67") return t("watch.a.weekend", at);
    return t("watch.a.someDays", { ...at, d: [...days].map((d) => t(`watch.a.dayName${d as "1"}`)).join(", ") });
  };
  const when = (type: string) => {
    const k = WHEN.find(([id]) => id === type)?.[1];
    return k ? t(k) : type;
  };
  return (
    <>
      <section className="mb-12">
        <SectionTitle
          action={
            <button className="pill-line" disabled={!admin.open} onClick={() => setEdit(blank("manual"))}>
              {t("server.a.add")}
            </button>
          }
        >
          {t("server.a.quick")}
        </SectionTitle>
        {quick.length ? (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {quick.map((r) => (
              <li key={r.id} className="relative">
                <button className="panel tactile flex h-full min-h-28 w-full flex-col justify-between p-4 pr-11 text-left shadow-[0_4px_0_#000] disabled:opacity-50" disabled={!admin.open || run.isPending} onClick={() => run.mutate(r)}>
                  <span className="title break-words text-[17px] leading-tight text-ivory-50">{r.name}</span>
                  <span className="mt-3 text-[13px] text-ivory-400">{run.isPending && run.variables?.id === r.id ? "…" : what(r)}</span>
                </button>
                <button className="absolute right-1 top-1 grid size-10 place-items-center text-ivory-500 hover:text-ivory-100 disabled:opacity-30" disabled={!admin.open} aria-label={t("server.a.editName", { name: r.name })} onClick={() => setEdit(r)}>
                  <Icon name="more" className="size-5" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="max-w-[60ch] text-[15px] leading-relaxed text-ivory-400">{t("server.a.noQuick")}</p>
        )}
      </section>
      <section>
        <SectionTitle
          action={
            <button className="pill-line" disabled={!admin.open} onClick={() => setEdit(blank("container.stopped"))}>
              {t("server.a.add")}
            </button>
          }
        >
          {t("server.a.rules")}
        </SectionTitle>
        {rules.length ? (
          <ul>
            {rules.map((r) => (
              <li key={r.id} className="row flex items-center gap-4 py-3">
                <button className="min-w-0 flex-1 text-left disabled:cursor-default" disabled={!admin.open} onClick={() => setEdit(r)}>
                  <span className={`block text-[15px] font-medium ${r.enabled ? "text-ivory-100" : "text-ivory-500"}`}>{r.name}</span>
                  <span className="mt-0.5 block text-sm text-ivory-400">
                    {r.onType === "schedule" ? hours(r) : when(r.onType)}
                    {r.contains && ` « ${r.contains} »`} : {what(r)}
                  </span>
                  {r.lastRunAt && (
                    <span className={`mt-0.5 block text-[13px] ${r.lastResult?.startsWith("Échec") ? "text-crimson-400" : "text-ivory-500"}`}>
                      {t("server.ago", { t: ago(r.lastRunAt) })} : {r.lastResult}
                    </span>
                  )}
                </button>
                <Switch label={r.name} checked={r.enabled} disabled={!admin.open} onChange={(enabled) => save.mutate({ ...r, enabled })} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty compact title={t("server.a.noRules")}>
            {t("server.a.noRulesLead")}
          </Empty>
        )}
        {q.data.length < 3 && (
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <span className="text-sm text-ivory-500">{t("server.a.try")}</span>
            {EXAMPLES.map(([k, d]) => (
              <button key={k} className="pill-line h-8 px-3 text-[13px]" disabled={!admin.open} onClick={() => setEdit({ ...d, name: t(k) })}>
                {t(k)}
              </button>
            ))}
          </div>
        )}
        {!admin.open && <p className="mt-6 text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
      </section>
      {edit && <Editor draft={edit} busy={save.isPending} onClose={() => setEdit(null)} onSave={(d) => save.mutate(d)} onDrop={edit.id ? () => drop.mutate(edit.id!) : undefined} />}
    </>
  );
}

function Editor({ draft, busy, onClose, onSave, onDrop }: { draft: Draft; busy: boolean; onClose: () => void; onSave: (d: Draft) => void; onDrop?: () => void }) {
  const t = useT();
  const [d, setD] = useState(draft);
  const manual = d.onType === "manual";
  const timed = d.onType === "schedule";
  const days = d.days ?? "1234567";
  const containers = useQuery({ queryKey: ["containers"], queryFn: () => api<Container[]>("/api/server/containers"), enabled: d.action === "container" || d.action === "chaos", retry: false }).data;
  const stacks = useQuery({ queryKey: ["stacks"], queryFn: () => api<StacksState>("/api/server/stacks"), enabled: d.action === "stack", retry: false }).data;
  const games = useGames(d.action === "game");
  const p = (k: string, v: string) => setD({ ...d, params: { ...d.params, [k]: v } });
  const targets: [string, string][] =
    d.action === "container" ? (containers ?? []).filter((c) => c.owner !== "game").map((c) => [c.name, c.name]) : d.action === "stack" ? (stacks?.stacks ?? []).map((s) => [s.name, s.title]) : d.action === "game" ? games.map((g) => [g.id, g.name]) : [];
  const key = d.action === "game" ? "id" : "name";
  const ready = d.name.trim() && (!timed || days) && (!["container", "stack", "game"].includes(d.action) || d.params[key]) && (d.action !== "webhook" || d.params.url) && (d.action !== "capture" || d.params.text);
  return (
    <Dialog
      title={t(manual ? "server.a.quickOne" : "server.a.rule")}
      onClose={onClose}
      footer={
        <div className="flex items-center gap-2">
          {onDrop && (
            <button className="pill-ghost text-crimson-400" onClick={onDrop}>
              {t("server.remove")}
            </button>
          )}
          <button className="pill-ghost ml-auto" onClick={onClose}>
            {t("server.cancel")}
          </button>
          <button className="pill-red" disabled={!ready || busy} onClick={() => onSave({ ...d, name: d.name.trim() })}>
            {t("server.save")}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <Field label={t("server.a.name")}>
          <input className="field" autoFocus value={d.name} maxLength={80} onChange={(e) => setD({ ...d, name: e.target.value })} />
        </Field>
        {!manual && (
          <>
            <Field label={t("server.a.when")}>
              <select className="field" value={WHEN.some(([id]) => id === d.onType) ? d.onType : "?"} onChange={(e) => setD({ ...d, onType: e.target.value === "?" ? "" : e.target.value })}>
                {WHEN.map(([id, k]) => (
                  <option key={id} value={id}>
                    {t(k)}
                  </option>
                ))}
                <option value="?">{t("server.when.other")}</option>
              </select>
            </Field>
            {timed && (
              <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
                <Field label={t("watch.a.at")}>
                  <input className="field w-32" type="time" required value={d.at ?? "08:00"} onChange={(e) => e.target.value && setD({ ...d, at: e.target.value })} />
                </Field>
                <fieldset>
                  <legend className="mb-2 text-sm text-ivory-300">{t("watch.a.days")}</legend>
                  <div className="flex gap-1.5">
                    {(["1", "2", "3", "4", "5", "6", "7"] as const).map((n) => {
                      const on = days.includes(n);
                      return (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={on}
                          aria-label={t(`watch.a.dayName${n}`)}
                          onClick={() => setD({ ...d, days: on ? days.replace(n, "") : [...days, n].sort().join("") })}
                          className={`size-10 rounded-full text-sm ${on ? "bg-ivory-100 font-semibold text-ink-950" : "bg-ivory-100/[.06] text-ivory-300 hover:bg-ivory-100/[.12]"}`}
                        >
                          {t(`watch.a.day${n}`)}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              </div>
            )}
            {!WHEN.some(([id]) => id === d.onType) && (
              <Field label={t("server.a.type")} hint={t("server.a.typeHint")}>
                <input className="field font-mono" value={d.onType} placeholder="deploy.*" autoCapitalize="none" onChange={(e) => setD({ ...d, onType: e.target.value.trim() })} />
              </Field>
            )}
            {!timed && (
              <Field label={t("server.a.contains")} hint={t("server.optional")}>
                <input className="field" value={d.contains ?? ""} onChange={(e) => setD({ ...d, contains: e.target.value || null })} />
              </Field>
            )}
          </>
        )}
        <Field label={t("server.a.then")}>
          <select
            className="field"
            value={d.action}
            onChange={(e) => {
              const action = e.target.value as ActionKind;
              setD({ ...d, action, params: action === "notify" ? { channel: "homelab", message: "{title}" } : DOS[action] ? { do: DOS[action]![0]! } : {} });
            }}
          >
            {THEN.map(([id, k]) => (
              <option key={id} value={id}>
                {t(k)}
              </option>
            ))}
          </select>
        </Field>
        {DOS[d.action] && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("server.a.do")}>
              <select className="field" value={d.params.do} onChange={(e) => p("do", e.target.value)}>
                {DOS[d.action]!.map((x) => (
                  <option key={x} value={x}>
                    {t(DO[x]!)}
                  </option>
                ))}
              </select>
            </Field>
            {d.action !== "eco" && (
              <Field label={t("server.a.target")}>
                <select className="field" value={d.params[key] ?? ""} onChange={(e) => p(key, e.target.value)}>
                  <option value="" disabled>
                    …
                  </option>
                  {targets.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
        )}
        {d.action === "notify" && (
          <>
            <Field label={t("server.a.channel")}>
              <select className="field" value={d.params.channel} onChange={(e) => p("channel", e.target.value)}>
                {["homelab", "git", "deadlines", "rpg", "default"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label={t("server.a.message")} hint={t("server.a.fill")}>
              <input className="field" value={d.params.message ?? ""} onChange={(e) => p("message", e.target.value)} />
            </Field>
          </>
        )}
        {d.action === "capture" && (
          <Field label={t("server.a.text")} hint={t("server.a.fill")}>
            <textarea className="field h-24 py-2" value={d.params.text ?? ""} onChange={(e) => p("text", e.target.value)} />
          </Field>
        )}
        {d.action === "chaos" && (
          <Field label={t("watch.a.chaosWho")} hint={t("watch.a.chaosHint")}>
            <select className="field" value={d.params.name ?? ""} onChange={(e) => setD({ ...d, params: e.target.value ? { name: e.target.value } : {} })}>
              <option value="">{t("watch.a.chaosAny")}</option>
              {(containers ?? [])
                .filter((c) => c.chaos)
                .map((c) => (
                  <option key={c.name}>{c.name}</option>
                ))}
            </select>
          </Field>
        )}
        {d.action === "webhook" && (
          <Field label={t("server.a.url")}>
            <input className="field" type="url" placeholder="https://" value={d.params.url ?? ""} onChange={(e) => p("url", e.target.value)} />
          </Field>
        )}
        {!manual && !timed && (
          <Field label={t("server.a.rest")}>
            <select className="field" value={d.cooldownS} onChange={(e) => setD({ ...d, cooldownS: Number(e.target.value) })}>
              {[...new Set([0, 60, 300, 600, 3600, 86_400, d.cooldownS])]
                .sort((a, b) => a - b)
                .map((s) => (
                  <option key={s} value={s}>
                    {s === 0 ? t("server.a.always") : s < 3600 ? `${s / 60} min` : s < 86_400 ? `${s / 3600} h` : `${s / 86_400} ${t("server.day")}`}
                  </option>
                ))}
            </select>
          </Field>
        )}
      </div>
    </Dialog>
  );
}

/* ── Phone and keys ─────────────────────────────────────── */

type Scope = "read" | "actions" | "capture" | "events" | "server" | "budget" | "search" | "share" | "lights" | "models";
interface Key {
  id: string;
  name: string;
  scopes: Scope[];
  createdAt: string;
  lastUsedAt: string | null;
  lastIp: string | null;
}
const SCOPES: [Scope, MessageKey][] = [
  ["read", "server.k.read"],
  ["actions", "server.k.actions"],
  ["capture", "server.k.capture"],
  ["server", "watch.k.server"],
  ["budget", "watch.k.budget"],
  ["search", "watch.k.search"],
  ["share", "watch.k.share"],
  ["events", "server.k.events"],
  ["lights", "lights.settings"],
  ["models", "watch.k.models"],
];

export function KeysView() {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["api-keys"], queryFn: () => api<Key[]>("/api/server/keys") });
  const rules = useRules().data?.filter((r) => r.onType === "manual" && r.enabled) ?? [];
  const [name, setName] = useState<string | null>(null);
  const [scopes, setScopes] = useState<Scope[]>(["read", "actions", "capture", "budget", "share"]);
  const [fresh, setFresh] = useState<string | null>(null);
  const [gone, setGone] = useState<Key | null>(null);
  const add = useSend((b: { name: string; scopes: Scope[] }) => api<Key & { token: string }>("/api/server/keys", { body: b }), ["api-keys"], (k) => (setFresh(k.token), setName(null)));
  const drop = useSend((id: string) => api(`/api/server/keys/${id}`, { method: "DELETE" }), ["api-keys"]);
  const base = location.origin;
  const token = fresh ?? "nct_…";
  const copy = (s: string) => void copyText(s, t("server.copied"));
  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-[1.2fr_1fr]">
      <section>
        <SectionTitle>{t("server.k.phone")}</SectionTitle>
        <ol className="space-y-7">
          <Step n={1} title={t("server.k.s1")}>
            {fresh ? (
              <div className="panel mt-3 p-4">
                <p className="mb-2 text-sm text-ember-400">{t("server.k.once")}</p>
                <p className="mb-3 break-all font-mono text-[13px] text-ivory-50">{fresh}</p>
                <button className="pill-red" onClick={() => copy(fresh)}>
                  {t("server.copy")}
                </button>
              </div>
            ) : name === null ? (
              <button className="pill-red mt-3" disabled={!admin.open} onClick={() => setName(t("server.k.myPhone"))}>
                {t("server.k.make")}
              </button>
            ) : (
              <form className="panel mt-3 space-y-4 p-4" onSubmit={(e) => (e.preventDefault(), add.mutate({ name: name.trim(), scopes }))}>
                <Field label={t("server.a.name")}>
                  <input className="field" value={name} autoFocus maxLength={60} onChange={(e) => setName(e.target.value)} />
                </Field>
                <fieldset>
                  <legend className="mb-1 text-sm font-medium text-ivory-200">{t("server.k.may")}</legend>
                  {SCOPES.map(([s, k]) => (
                    <label key={s} className="flex min-h-10 items-center gap-3 text-[15px] text-ivory-200">
                      <input type="checkbox" className="size-4" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} />
                      {t(k)}
                    </label>
                  ))}
                </fieldset>
                <div className="flex gap-2">
                  <button className="pill-red" disabled={!name.trim() || !scopes.length || add.isPending}>
                    {t("server.k.create")}
                  </button>
                  <button type="button" className="pill-ghost" onClick={() => setName(null)}>
                    {t("server.cancel")}
                  </button>
                </div>
              </form>
            )}
            {!admin.open && !fresh && <p className="mt-2 text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
          </Step>
          <Step n={2} title={t("server.k.s2")}>
            <p>{t("server.k.s2lead")}</p>
            <button className="pill-line mt-3" onClick={() => copy(widget(base, token))}>
              {t("server.k.copyWidget")}
            </button>
            {!fresh && <p className="mt-2 text-[13px] text-ivory-500">{t("server.k.fill")}</p>}
          </Step>
          <Step n={3} title={t("server.k.s3")}>
            <p>{t("server.k.s3lead")}</p>
            <dl className="mt-3 text-sm">
              {[
                [t("server.k.capture"), `${base}/api/v1/capture`, `{ "text": … }`],
                [t("watch.k.spend"), `${base}/api/v1/expenses`, `{ "amount": "4,50", "label": … }`],
                [t("watch.k.share"), `${base}/api/v1/share`, t("watch.k.file")],
                ...rules.map((r) => [r.name, `${base}/api/v1/actions/${r.id}`, ""]),
              ].map(([label, url, body]) => (
                <div key={url} className="row flex items-center gap-3 py-2">
                  <dt className="w-36 shrink-0 truncate text-ivory-200">{label}</dt>
                  <dd className="min-w-0 flex-1 truncate font-mono text-xs text-ivory-500" title={url}>
                    POST {url!.replace(base, "")} {body}
                  </dd>
                  <button className="link shrink-0" onClick={() => copy(url!)}>
                    {t("server.copy")}
                  </button>
                </div>
              ))}
            </dl>
            <p className="mt-3 flex items-center gap-3 font-mono text-xs text-ivory-500">
              Authorization: Bearer {token.slice(0, 8)}…
              {fresh && (
                <button className="link font-sans" onClick={() => copy(`Bearer ${fresh}`)}>
                  {t("server.copy")}
                </button>
              )}
            </p>
            <p className="mt-3 text-[13px]">
              <a className="link" href="/api/v1/openapi.json" target="_blank" rel="noopener">
                {t("watch.k.doc")}
              </a>
            </p>
          </Step>
        </ol>
      </section>
      <section>
        <SectionTitle>{t("server.k.keys")}</SectionTitle>
        {q.data?.length ? (
          <ul>
            {q.data.map((k) => (
              <li key={k.id} className="row flex items-center gap-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] text-ivory-100">{k.name}</span>
                  <span className="block text-[13px] text-ivory-400">{k.scopes.map((s) => t(SCOPES.find(([id]) => id === s)![1])).join(", ")}</span>
                  <span className="block text-[13px] text-ivory-500">{k.lastUsedAt ? t("server.k.used", { t: ago(k.lastUsedAt), ip: k.lastIp ?? "" }) : t("server.k.never")}</span>
                </span>
                <button className="pill-ghost text-crimson-400" disabled={!admin.open} onClick={() => setGone(k)}>
                  {t("server.remove")}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] leading-relaxed text-ivory-400">{t("server.k.none")}</p>
        )}
        <CaptureFolder />
      </section>
      {gone && (
        <Confirm title={t("server.k.goneTitle", { name: gone.name })} action={t("server.remove")} onYes={() => drop.mutate(gone.id)} onClose={() => setGone(null)}>
          <p>{t("server.k.goneLead")}</p>
        </Confirm>
      )}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-5">
      <span className="figure w-8 shrink-0 text-4xl text-ivory-500" aria-hidden="true">
        {n}
      </span>
      <div className="min-w-0 flex-1 text-[15px] leading-relaxed text-ivory-300">
        <h3 className="title mb-1 text-[17px] text-ivory-50">{title}</h3>
        {children}
      </div>
    </li>
  );
}

function CaptureFolder() {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["capture-to"], queryFn: () => api<{ root: string; folder: string }>("/api/capture") });
  const [v, setV] = useState<string | null>(null);
  const save = useSend((folder: string) => api("/api/capture", { method: "PUT", body: { root: q.data!.root, folder } }), ["capture-to"], () => (setV(null), void toast(t("server.saved"))));
  if (!q.data) return null;
  return (
    <form className="mt-10" onSubmit={(e) => (e.preventDefault(), v && save.mutate(v))}>
      <Field label={t("server.k.folder")} hint={q.data.root}>
        <span className="flex gap-2">
          <input className="field flex-1" value={v ?? q.data.folder} disabled={!admin.open} onChange={(e) => setV(e.target.value)} />
          <button className="pill-line" disabled={!v || v === q.data.folder || save.isPending}>
            {t("server.save")}
          </button>
        </span>
      </Field>
    </form>
  );
}

/**
 * The home screen widget, for the free app Scriptable (iPhone). Small: the day in short. Medium:
 * the server beside it and the quick actions as buttons. Lock screen: one line. A button opens
 * the script, which runs the action and says how it went.
 */
const widget = (base: string, token: string) => `// Nocturne, widget pour Scriptable
const BASE = ${JSON.stringify(base)};
const KEY = ${JSON.stringify(token)};
const C = { ink: new Color("#0E0E10"), panel: new Color("#1D1D21"), ivory: new Color("#F2EDE3"), dim: new Color("#9A958D"), crimson: new Color("#D7263D"), sage: new Color("#4FA884") };
const call = async (path, method = "GET", body) => {
  const r = new Request(BASE + "/api/v1/" + path);
  r.method = method;
  r.headers = { Authorization: "Bearer " + KEY, ...(body ? { "Content-Type": "application/json" } : {}) };
  if (body) r.body = JSON.stringify(body);
  r.timeoutInterval = 15;
  const j = await r.loadJSON();
  if (j.error) throw new Error(j.error);
  return j;
};
const say = async (title, message) => {
  const a = new Alert();
  a.title = title;
  a.message = message;
  a.addAction("OK");
  await a.present();
};
const ask = async (title, fields) => {
  const a = new Alert();
  a.title = title;
  for (const f of fields) a.addTextField(f);
  a.addAction("OK");
  a.addCancelAction("Annuler");
  return (await a.present()) === 0 ? fields.map((_, i) => a.textFieldValue(i)) : null;
};
const line = (box, s, size, color, bold) => {
  const x = box.addText(s);
  x.font = bold ? Font.blackSystemFont(size) : Font.systemFont(size);
  x.textColor = color;
  x.lineLimit = 1;
  x.minimumScaleFactor = 0.7;
  return x;
};
const hour = (iso) => {
  const d = new Date(iso);
  const today = d.toDateString() === new Date().toDateString();
  return d.toLocaleString("fr-FR", today ? { hour: "2-digit", minute: "2-digit" } : { weekday: "short", day: "numeric" });
};
const bad = (d) => (d.server ? d.server.containers.unhealthy + d.server.containers.stopped : 0);
const health = (d) => (!d.server ? "Serveur muet" : bad(d) ? bad(d) + " en panne" : "Serveur en ordre");

function day(box, d) {
  if (d.next) {
    line(box, hour(d.next.at), 26, C.ivory, true);
    line(box, d.next.title, 13, C.dim);
  } else line(box, "Rien de prévu", 18, C.ivory, true);
  box.addSpacer();
  if (d.budget) line(box, Math.round(d.budget.remaining / 100) + " € pour " + d.budget.daysLeft + " j", 14, C.ivory, true);
  if (d.cards) line(box, d.cards + " carte" + (d.cards > 1 ? "s" : "") + " à revoir", 12, C.dim);
}
function gauge(box, name, v) {
  const r = box.addStack();
  r.centerAlignContent();
  const n = r.addStack();
  n.size = new Size(38, 0);
  line(n, name, 11, C.dim);
  n.addSpacer();
  const ctx = new DrawContext();
  ctx.size = new Size(180, 12);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  const bar = (w, c) => {
    const p = new Path();
    p.addRoundedRect(new Rect(0, 0, w, 12), 6, 6);
    ctx.addPath(p);
    ctx.setFillColor(c);
    ctx.fillPath();
  };
  bar(180, C.panel);
  bar(Math.max(12, 180 * v), v > 0.9 ? C.crimson : C.ivory);
  r.addImage(ctx.getImage()).imageSize = new Size(90, 6);
}

const todo = args.queryParameters;
if (todo.action) {
  try {
    await say("Nocturne", (await call("actions/" + encodeURIComponent(todo.action), "POST")).message);
  } catch (e) {
    await say("Raté", String(e.message || e));
  }
} else if (todo.do === "depense") {
  const v = await ask("Dépense", ["Montant", "Où, ou quoi"]);
  if (v) await call("expenses", "POST", { amount: v[0], label: v[1] || "Sans nom" }).then((j) => say("Noté", j.message), (e) => say("Raté", String(e.message || e)));
} else if (todo.do === "note") {
  const v = await ask("Note", ["Ta note"]);
  if (v && v[0]) await call("capture", "POST", { text: v[0] }).then((j) => say("Gardée", j.message), (e) => say("Raté", String(e.message || e)));
} else {
  const w = new ListWidget();
  const family = config.widgetFamily || "medium";
  const lock = family.startsWith("accessory");
  if (!lock) {
    w.backgroundColor = C.ink;
    w.setPadding(14, 14, 12, 14);
    w.url = BASE;
  }
  try {
    const d = await call("summary");
    if (lock) {
      line(w, d.next ? hour(d.next.at) + " " + d.next.title : "Rien de prévu", 13, Color.white(), true);
      line(w, health(d), 12, Color.white());
    } else if (family === "small") {
      day(w, d);
      line(w, health(d), 12, bad(d) || !d.server ? C.crimson : C.dim);
    } else {
      const cols = w.addStack();
      const left = cols.addStack();
      left.layoutVertically();
      left.size = new Size(140, 0);
      day(left, d);
      cols.addSpacer();
      const right = cols.addStack();
      right.layoutVertically();
      right.spacing = 5;
      line(right, health(d), 13, bad(d) || !d.server ? C.crimson : C.sage, true);
      if (d.server) {
        gauge(right, "Proc", d.server.cpu || 0);
        gauge(right, "Mém", d.server.mem);
        for (const x of d.server.disks.slice(0, family === "large" ? 4 : 1)) gauge(right, x.label.slice(0, 5), x.use);
      }
      w.addSpacer();
      const row = w.addStack();
      row.spacing = 6;
      const here = URLScheme.forRunningScript();
      const buttons = [["Dépense", "do=depense"], ["Note", "do=note"], ...d.actions.map((a) => [a.name, "action=" + encodeURIComponent(a.id)])];
      for (const [name, q] of buttons.slice(0, 4)) {
        const b = row.addStack();
        b.backgroundColor = C.panel;
        b.cornerRadius = 11;
        b.setPadding(6, 9, 6, 9);
        b.url = here + (here.includes("?") ? "&" : "?") + q;
        line(b, name, 12, C.ivory);
      }
    }
  } catch (e) {
    line(w, "Nocturne", 18, C.ivory, true);
    line(w, String(e.message || e), 12, C.crimson);
  }
  w.refreshAfterDate = new Date(Date.now() + 15 * 60000);
  Script.setWidget(w);
  if (!config.runsInWidget) await w.presentMedium();
}
Script.complete();
`;

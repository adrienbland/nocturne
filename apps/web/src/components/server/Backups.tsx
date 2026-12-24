import type { BackupItem, BackupSettings, BackupsState, Job, Snapshot, SnapshotFolder } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtShortDate, todayLocal } from "../../lib/date";
import { copyText, toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog, LoadError, SectionTitle, Skeleton, Switch, SwitchRow } from "../ui";
import { bytes, useAdmin } from "./admin";
import { type Night, nights, Safes } from "./engine/Safes";
import { clock, dayClock, Jobs, StateDot, useAgo, useSend } from "./kit";
import { lng } from "./engine/lng";

/** Encrypted copies on the S3 storage: what is copied, when, and how to get something back. */

/** What nobody wants to lose, against what can be downloaded again. */
const PRECIOUS = /vault|obsidian|nextcloud|forgejo|gitea|portainer|_db|postgres|database|mysql|maria|n8n|nginx-proxy|npm|letsencrypt|adguard\/conf|homarr|syncthing\/config|stacks|nocturne\/data|server\/data$|romm_config/i;
const HEAVY = /cinema|downloads|medias|library|resources|assets|roms|\/logs?$|redis|backups?\/|\/work$|cowrie|suricata|cache/i;
const essential = (i: BackupItem) => PRECIOUS.test(`${i.name} ${i.containers.join(" ")}`) && !HEAVY.test(i.name);
const short = (i: BackupItem) => (i.kind === "folder" ? i.name.split("/").slice(-3).join("/") : i.name);

const useSnapshots = (on: boolean) => useQuery({ queryKey: ["backups", "snapshots"], queryFn: () => api<Snapshot[]>("/api/server/backups/snapshots"), enabled: on, retry: false, staleTime: 60_000 });

export function BackupsView() {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["backups"], queryFn: () => api<BackupsState>("/api/server/backups"), refetchInterval: 20_000, retry: false });
  const [picking, setPicking] = useState(false);
  const [find, setFind] = useState("");
  const [secret, setSecret] = useState(false);
  const [night, setNight] = useState<string | null | undefined>(undefined);
  const [folder, setFolder] = useState<Snapshot | null>(null);
  const snaps = useSnapshots(admin.open && !!q.data?.ready);
  const go = useSend((what: "setup" | "run" | "check") => api<Job>(`/api/server/backups/${what}`, { method: "POST" }), ["backups", "server-jobs"]);
  const save = useSend((s: BackupSettings) => api("/api/server/backups", { method: "PUT", body: s }), ["backups"]);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const { ready, items, last, running, restoreDir } = q.data;
  const s = save.isPending ? save.variables : q.data.settings;
  if (!ready)
    return (
      <section className="max-w-2xl">
        <Jobs onDone={() => void q.refetch()} />
        <h2 className="title text-2xl text-ivory-50">{t("watch.b.intro")}</h2>
        <p className="mt-3 text-[15px] leading-relaxed text-ivory-300">{t("watch.b.introLead")}</p>
        <button className="pill-red mt-6" disabled={!admin.open || go.isPending} onClick={() => go.mutate("setup")}>
          {t("watch.b.setup")}
        </button>
        {!admin.open && <p className="mt-4 text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
      </section>
    );
  const chosen = new Map(s.items.map((i) => [i.id, i]));
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const list = items.filter((i) => (picking ? words.every((w) => `${i.name} ${i.containers.join(" ")}`.toLowerCase().includes(w)) : chosen.has(i.id)));
  const set = (p: Partial<BackupSettings>) => save.mutate({ ...s, ...p });
  const toggle = (id: string) => set({ items: chosen.has(id) ? s.items.filter((x) => x.id !== id) : [...s.items, { id, pause: false }] });
  const wall = nights(snaps.data, s, items);
  // The last night that holds something is open when one comes in.
  const open = night === undefined ? (wall.filter((n) => n.list.length).at(-1)?.day ?? null) : night;
  const seen = wall.find((n) => n.day === open && n.list.length);
  return (
    <>
      <Jobs onDone={() => (void q.refetch(), void snaps.refetch())} />
      <div className="mb-8 flex flex-wrap items-center gap-x-8 gap-y-4">
        <p className={`voice min-w-0 flex-1 basis-72 text-[clamp(1.2rem,2.2vw,1.6rem)] ${last && !last.ok ? "text-crimson-400" : "text-ivory-100"}`}>
          {running ? t("watch.b.running") : last ? t(last.ok ? "watch.b.ok" : "watch.b.bad", { t: ago(last.at) }) : t("watch.b.never")}
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="pill-red" disabled={!admin.open || !!running || !s.items.length || go.isPending} onClick={() => go.mutate("run")}>
            {t("watch.b.now")}
          </button>
          <button className="pill-line" disabled={!admin.open || go.isPending} onClick={() => go.mutate("check")}>
            {t("watch.b.check")}
          </button>
        </div>
      </div>
      <Safes list={wall} at={s.on ? s.at : null} picked={seen?.day ?? null} running={!!running} sealed={last?.ok ? last.at : null} onPick={(d) => setNight(open === d ? null : d)} />
      {!admin.open && <p className="mt-4 text-[14px] text-ivory-400">{t("watch.b.needAdmin")}</p>}
      {seen && <Held key={seen.day} night={seen} items={items} missing={seen.state === "part" ? s.items.flatMap((x) => items.filter((i) => i.id === x.id && !seen.list.some((y) => y.path === i.path))) : []} onOpen={setFolder} />}
      <div className="mt-14 grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
        <section className="min-w-0">
          <SectionTitle
            action={
              <button className="pill-line" disabled={!admin.open} onClick={() => setPicking(!picking)} aria-expanded={picking}>
                {t(picking ? "watch.b.doneChoosing" : "watch.b.choose")}
              </button>
            }
          >
            {t("watch.b.what")}
          </SectionTitle>
          {!s.items.length && (
            <div className="mb-5">
              <p className="max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{t("watch.b.none")}</p>
              <button className="pill-red mt-4" disabled={!admin.open} onClick={() => set({ on: true, items: items.filter(essential).map((i) => ({ id: i.id, pause: false })) })}>
                {t("watch.b.suggest")}
              </button>
            </div>
          )}
          {picking && <input className="field mb-3" type="search" placeholder={t("watch.b.find")} aria-label={t("watch.b.find")} value={find} onChange={(e) => setFind(e.target.value)} />}
          <ul>
            {list.map((i) => {
              const on = chosen.get(i.id);
              return (
                <li key={i.id} className="row py-3">
                  <div className="flex items-center gap-4">
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[15px] ${on ? "text-ivory-100" : "text-ivory-400"}`} title={i.name}>
                        {short(i)}
                      </span>
                      {i.containers.length > 0 && <span className="block truncate text-[13px] text-ivory-500">{t("watch.b.usedBy", { n: i.containers.join(", ") })}</span>}
                    </span>
                    {!picking && snaps.data && <Fortnight list={snaps.data.filter((x) => x.path === i.path)} />}
                    {picking && <Switch label={i.name} checked={!!on} disabled={!admin.open} onChange={() => toggle(i.id)} />}
                  </div>
                  {picking && on && i.containers.length > 0 && (
                    <label className="mt-2 flex items-start gap-3 text-[13px] leading-relaxed text-ivory-400">
                      <input type="checkbox" className="mt-1 accent-crimson-500" checked={on.pause} disabled={!admin.open} onChange={(e) => set({ items: s.items.map((x) => (x.id === i.id ? { ...x, pause: e.target.checked } : x)) })} />
                      <span>
                        <span className="text-ivory-200">{t("watch.b.pause")}.</span> {t("watch.b.pauseHint")}
                      </span>
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        <aside className="space-y-8">
          <div>
            <SwitchRow label={t("watch.b.auto")} hint={t("watch.b.autoHint")} checked={s.on} disabled={!admin.open} onChange={(on) => set({ on })} />
            {s.on && (
              <label className="flex items-center gap-3 pb-3 text-sm text-ivory-300">
                {t("watch.b.at")}
                <input className="field w-28" type="time" value={s.at} disabled={!admin.open} onChange={(e) => e.target.value && set({ at: e.target.value })} />
              </label>
            )}
          </div>
          <fieldset disabled={!admin.open}>
            <legend className="mb-3 text-[15px] text-ivory-100">{t("watch.b.keep")}</legend>
            <div className="grid grid-cols-3 gap-3">
              {(["daily", "weekly", "monthly"] as const).map((k) => (
                <label key={k} className="text-[13px] text-ivory-400">
                  <input className="field mb-1.5" type="number" min={1} max={400} defaultValue={s.keep[k]} onBlur={(e) => Number(e.target.value) >= 1 && Number(e.target.value) !== s.keep[k] && set({ keep: { ...s.keep, [k]: Math.round(Number(e.target.value)) } })} />
                  {t(`watch.b.${k}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <p className="text-[15px] text-ivory-100">{t("watch.b.password")}</p>
            <p className="mb-3 mt-1 text-[13px] leading-relaxed text-ivory-400">{t("watch.b.passwordLead")}</p>
            <button className="pill-line" disabled={!admin.open} onClick={() => setSecret(true)}>
              {t("watch.b.show")}
            </button>
          </div>
        </aside>
      </div>
      <Versions items={items} dir={restoreDir} open={admin.open} onOpen={setFolder} />
      {folder && <Folder snap={folder} onClose={() => setFolder(null)} />}
      {secret && <Password onClose={() => setSecret(false)} />}
    </>
  );
}

/** What one night holds, laid out under its safe. */
function Held({ night, items, missing, onOpen }: { night: Night; items: BackupItem[]; missing: BackupItem[]; onOpen: (s: Snapshot) => void }) {
  const t = useT();
  const total = night.list.reduce((a, s) => a + (s.bytes ?? 0), 0);
  const added = night.list.reduce((a, s) => a + (s.added ?? 0), 0);
  return (
    <section className="paper mt-3 px-5 py-5 sm:px-8" aria-live="polite">
      <h2 className="title text-[21px] text-ivory-50 first-letter:uppercase">{night.date.toLocaleDateString(lng(), { weekday: "long", day: "numeric", month: "long" })}</h2>
      <p className="num mt-1 text-[14px] text-ivory-400">
        {t("eng.safe.holds", { n: night.list.length, s: bytes(total) })}
        {added > 0 && `, ${t("eng.safe.added", { s: bytes(added) })}`}
      </p>
      {missing.length > 0 && <p className="mt-2 text-[14.5px] font-semibold text-crimson-400">{t("eng.safe.missing", { names: missing.map(short).join(", ") })}</p>}
      <ul className="mt-3 gap-x-12 md:columns-2">
        {night.list.map((s) => {
          const i = items.find((x) => x.path === s.path);
          return (
            <li key={s.id} className="row break-inside-avoid">
              <button className="group flex min-h-12 w-full items-center gap-4 py-1.5 text-left" onClick={() => onOpen(s)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-ivory-100 group-hover:text-ivory-50">{i ? short(i) : s.path.replace("/data/", "")}</span>
                  <span className="num block text-[13px] text-ivory-400">
                    {clock(s.at)}
                    {s.files !== null && `, ${t("watch.b.files", { n: s.files.toLocaleString(lng()), s: bytes(s.bytes) })}`}
                  </span>
                </span>
                <span className="link shrink-0 text-[13px]">{t("watch.b.open")}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The last fourteen days of one thing: solid when a copy was made, hatched when not. */
function Fortnight({ list }: { list: Snapshot[] }) {
  const t = useT();
  const made = new Set(list.map((s) => todayLocal(new Date(s.at))));
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - 13 + i);
    return d;
  });
  const n = days.filter((d) => made.has(todayLocal(d))).length;
  return (
    <span className="flex shrink-0 gap-[3px]" role="img" aria-label={t("tower.fortnight", { n })} title={t("tower.fortnight", { n })}>
      {days.map((d) => {
        const on = made.has(todayLocal(d));
        return (
          <span key={d.getTime()} title={`${fmtShortDate(d.toISOString())}${on ? "" : `, ${t("tower.nocopy")}`}`} className={`relative h-5 w-[7px] overflow-hidden rounded-[1px] sm:w-2.5 ${on ? "bg-ivory-200" : "shadow-[inset_0_0_0_1px_rgb(var(--ink-600))]"}`}>
            {!on && <span className="hatch absolute inset-0 text-ink-600" />}
          </span>
        );
      })}
    </span>
  );
}

function Password({ onClose }: { onClose: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["backup-password"], queryFn: () => api<{ password: string | null; file: string }>("/api/server/backups/password"), gcTime: 0, staleTime: 0 });
  return (
    <Dialog title={t("watch.b.password")} onClose={onClose}>
      <p className="mb-4 text-[15px] leading-relaxed text-ivory-300">{t("watch.b.passwordLead")}</p>
      <div className="flex items-center gap-3">
        <code className="field flex min-w-0 flex-1 items-center overflow-x-auto font-mono text-sm">{q.data?.password ?? "…"}</code>
        <button className="pill-red" disabled={!q.data?.password} onClick={() => copyText(q.data!.password!, t("watch.s3.copied"))}>
          {t("watch.b.copy")}
        </button>
      </div>
    </Dialog>
  );
}

function Versions({ items, dir, open, onOpen }: { items: BackupItem[]; dir: string; open: boolean; onOpen: (s: Snapshot) => void }) {
  const t = useT();
  const q = useSnapshots(open);
  const [shown, setShown] = useState<string | null>(null);
  const groups = new Map<string, Snapshot[]>();
  for (const s of q.data ?? []) groups.set(s.path, [...(groups.get(s.path) ?? []), s]);
  return (
    <section className="mt-12">
      <SectionTitle>{t("watch.b.versions")}</SectionTitle>
      <p className="mb-4 max-w-[64ch] text-sm leading-relaxed text-ivory-400">{open ? `${t("watch.b.versionsLead")} ${t("watch.b.restoreLead", { d: dir })}` : t("watch.b.needAdmin")}</p>
      {q.isLoading && <Skeleton className="h-32" />}
      <ul>
        {[...groups].map(([path, list]) => {
          const i = items.find((x) => x.path === path);
          const all = shown === path;
          return (
            <li key={path} className="row py-1">
              <button className="flex min-h-12 w-full items-center gap-4 py-2 text-left" onClick={() => setShown(all ? null : path)} aria-expanded={all}>
                <StateDot tone="on" />
                <span className="min-w-0 flex-1 truncate text-[15px] text-ivory-100">{i ? short(i) : path.replace("/data/", "")}</span>
                <span className="num text-sm text-ivory-400">{dayClock(list[0]!.at)}</span>
                <span className="figure w-8 text-right text-lg text-ivory-300">{list.length}</span>
              </button>
              {all && (
                <ul className="mb-3 ml-6">
                  {list.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 py-1.5 text-sm">
                      <span className="num w-40 text-ivory-200">{dayClock(s.at)}</span>
                      <span className="num flex-1 text-ivory-400">
                        {s.files !== null && t("watch.b.files", { n: s.files.toLocaleString(lng()), s: bytes(s.bytes) })}
                        {s.added !== null && <span className="ml-3 text-ivory-500">{t("watch.b.added", { s: bytes(s.added) })}</span>}
                      </span>
                      <button className="pill-line h-9" onClick={() => onOpen(s)}>
                        {t("watch.b.open")}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Folder({ snap, onClose }: { snap: Snapshot; onClose: () => void }) {
  const t = useT();
  const [path, setPath] = useState(snap.path);
  const q = useQuery({ queryKey: ["snapshot", snap.id, path], queryFn: () => api<SnapshotFolder>(`/api/server/backups/files?id=${snap.id}&path=${encodeURIComponent(path)}`), staleTime: Infinity, retry: false });
  const back = useSend((p: string) => api<{ file: string; job: Job | null }>("/api/server/backups/restore", { body: { id: snap.id, path: p } }), ["server-jobs"], (r) => void toast(t("watch.b.restored", { f: r.file }), { tone: "ok", ms: 9000 }));
  return (
    <Dialog
      wide
      title={dayClock(snap.at)}
      onClose={onClose}
      footer={
        <button className="pill-line ml-auto block" disabled={back.isPending} onClick={() => back.mutate(path)}>
          {t("watch.b.restoreAll")}
        </button>
      }
    >
      <p className="mb-3 truncate font-mono text-xs text-ivory-500">{path.replace("/data/", "")}</p>
      {q.isError && <LoadError onRetry={() => void q.refetch()} />}
      {q.isLoading && <Skeleton className="h-64" />}
      <ul className="scrollbar-thin max-h-[52vh] overflow-y-auto">
        {path !== snap.path && (
          <li>
            <button className="flex min-h-11 w-full items-center gap-3 text-left text-sm text-ivory-300" onClick={() => setPath(path.slice(0, path.lastIndexOf("/")))}>
              <Icon name="back" className="size-4" /> {t("watch.b.up")}
            </button>
          </li>
        )}
        {q.data?.entries.map((e) => (
          <li key={e.path} className="row flex items-center gap-3">
            {e.dir ? (
              <button className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left text-[15px] text-ivory-100" onClick={() => setPath(e.path)}>
                <Icon name="folder" className="size-4 shrink-0 text-ivory-500" />
                <span className="truncate">{e.name}</span>
              </button>
            ) : (
              <span className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-[15px] text-ivory-300">
                <Icon name="file" className="size-4 shrink-0 text-ivory-500" />
                <span className="truncate">{e.name}</span>
                <span className="num ml-auto text-[13px] text-ivory-500">{bytes(e.size)}</span>
              </span>
            )}
            <button className="pill-ghost h-9 shrink-0" disabled={back.isPending} onClick={() => back.mutate(e.path)}>
              {t("watch.b.restore")}
            </button>
          </li>
        ))}
        {q.data && !q.data.entries.length && <li className="py-4 text-sm text-ivory-500">{t("watch.b.emptyFolder")}</li>}
      </ul>
    </Dialog>
  );
}

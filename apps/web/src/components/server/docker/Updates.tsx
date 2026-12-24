import { useQuery } from "@tanstack/react-query";
import type { ContainerDetails, ImageUpdate, ImageUpdates, Job } from "@nocturne/shared";
import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Icon } from "../../Icon";
import { LoadError, Meter, Skeleton } from "../../ui";
import { useAdmin } from "../admin";
import { Confirm, Jobs, useAgo, useSend } from "../kit";
import { Crate } from "../engine/Crates";
import { OWNER } from "./common";

/** Which containers have a newer image. Registries are asked on demand, once an hour at most. */

const useUpdates = () =>
  useQuery({ queryKey: ["docker-updates"], queryFn: () => api<ImageUpdates>("/api/server/docker/updates"), refetchInterval: (q) => (q.state.data?.checking ? 1500 : 60_000), retry: false });
const useCheck = () => useSend((name?: string) => api<ImageUpdates>("/api/server/docker/updates", { body: name ? { name } : {} }), ["docker-updates"]);
/** A service in Git is updated as a whole; a container of a compose file, alone. */
const useApply = () =>
  useSend(
    (u: Pick<ImageUpdate, "container" | "stack" | "owner">) =>
      u.owner === "git" && u.stack ? api<Job>("/api/server/stacks", { body: { name: u.stack, action: "update" } }) : api<Job>(`/api/server/docker/containers/${u.container}/update`, { method: "POST" }),
    ["server-jobs", "docker-updates"],
  );
const major = (image: string, tag: string) => (/:v?(\d+)/.exec(image)?.[1] ?? "") !== (/^v?(\d+)/.exec(tag)?.[1] ?? "");
/** One at a time, with a backup before: the data of the others, and what the house stands on (names, addresses, passwords, files). */
const CARE = /postgres|mysql|mariadb|mongo|influxdb|(^|[-_/])(db|database)([-_:]|$)|adguard|pihole|unbound|nginx-proxy|traefik|caddy|vaultwarden|authelia|authentik|nextcloud|gitea|forgejo|garage|minio|home-?assistant|portainer/i;
const WHY: Record<string, MessageKey> = { private: "dk.up.private", busy: "dk.up.busy", unreachable: "dk.up.unreachable", untagged: "dk.up.untagged" };

export function UpdatesView() {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const q = useUpdates();
  const check = useCheck();
  const apply = useApply();
  const [ask, setAsk] = useState<ImageUpdate[] | null>(null);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const { items, checking, checkedAt } = q.data;
  const fresh = items.filter((i) => i.state === "new");
  const higher = items.filter((i) => i.state !== "new" && i.newer);
  const never = items.filter((i) => i.state === null);
  const unsure = items.filter((i) => i.state === "unknown");
  const fine = items.filter((i) => (i.state === "ok" || i.state === "fixed") && !i.newer);
  const local = items.filter((i) => i.state === "local");
  const safe = fresh.filter((i) => i.can);
  const all = safe.filter((i) => !CARE.test(i.container) && !CARE.test(i.image));
  const alone = safe.filter((i) => !all.includes(i));
  const n = fresh.length + higher.length;
  // One line per service of the repository, even when several of its containers are behind.
  const jobs = (list: ImageUpdate[]) => list.filter((u, i) => u.owner !== "git" || list.findIndex((x) => x.stack === u.stack) === i);
  return (
    <>
      <p className="voice mb-3 max-w-[42ch] text-[clamp(1.2rem,2.2vw,1.6rem)] text-ivory-100">{!checkedAt ? t("dk.up.never") : n ? t(n > 1 ? "dk.up.n" : "dk.up.one", { n }) : t("dk.up.none")}</p>
      <p className="mb-6 text-[13.5px] text-ivory-400">{checkedAt ? t("dk.up.last", { t: ago(checkedAt) }) : t("dk.up.lead")}</p>
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <button className={checkedAt ? "pill-line" : "pill-red"} disabled={!admin.open || !!checking || check.isPending} onClick={() => check.mutate(undefined)}>
          <Icon name="refresh" className="size-4" /> {t("dk.up.check")}
        </button>
        {all.length > 1 && (
          <button className="pill-red" disabled={!admin.open || apply.isPending} onClick={() => setAsk(all)}>
            {t("dk.up.all", { n: all.length })}
          </button>
        )}
        {!admin.open && <span className="text-[13px] text-ivory-500">{t("server.needAdmin")}</span>}
      </div>
      {alone.length > 0 && all.length > 1 && <p className="-mt-4 mb-8 max-w-[64ch] text-[13.5px] text-ivory-400">{t("dk.up.alone", { names: alone.map((u) => u.container).join(", ") })}</p>}
      {checking && (
        <div className="mb-8 max-w-md" role="status">
          <Meter value={checking.total ? checking.done / checking.total : 0} label={t("dk.up.checking")} tone="ivory" />
          <p className="num mt-2 text-[13px] text-ivory-400">
            {t("dk.up.checking")} {checking.done} / {checking.total}
          </p>
        </div>
      )}
      <Jobs onDone={() => void q.refetch()} />
      {fresh.length > 0 && (
        <Part title={t("dk.up.fresh")} lead={t("dk.up.freshLead")}>
          {fresh.map((u) => (
            <Boxed key={u.container} u={u} care={CARE.test(u.container) || CARE.test(u.image)}>
              {u.can ? (
                <button className="pill-line" disabled={!admin.open || apply.isPending} onClick={() => setAsk([u])}>
                  {t("server.do.update")}
                </button>
              ) : (
                <span className="text-[13px] text-ivory-500">{t("dk.up.in", { where: t(OWNER[u.owner]) })}</span>
              )}
            </Boxed>
          ))}
        </Part>
      )}
      {higher.length > 0 && (
        <Part title={t("dk.up.higher")} lead={t("dk.up.higherLead")}>
          {higher.map((u) => (
            <Boxed key={u.container} u={u} strapped note={t(major(u.image, u.newer!) ? "dk.up.major" : "dk.up.version", { v: u.newer! })}>
              {u.stack ? (
                <Link className="pill-line" href={`/server/services?t=stacks&s=${u.stack}&from=${encodeURIComponent(u.image)}&to=${encodeURIComponent(u.newer!)}`}>
                  {t("dk.up.to", { v: u.newer! })}
                </Link>
              ) : (
                <span className="text-[13px] text-ivory-500">{t("dk.up.in", { where: t(OWNER[u.owner]) })}</span>
              )}
            </Boxed>
          ))}
        </Part>
      )}
      {(
        [
          ["dk.up.unsure", unsure],
          ["dk.up.local", local],
          ["dk.up.fine", fine],
          ["dk.up.unasked", checkedAt ? never : []],
        ] as [MessageKey, ImageUpdate[]][]
      )
        .filter(([, l]) => l.length)
        .map(([k, l]) => (
          <details key={k} className="row py-1">
            <summary className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] text-ivory-200">
              {t(k)} <span className="num text-ivory-500">{l.length}</span>
            </summary>
            <ul className="pb-3">
              {l.map((u) => (
                <Row key={u.container} u={u} note={u.error ? t(WHY[u.error] ?? "dk.up.unreachable") : undefined} />
              ))}
            </ul>
          </details>
        ))}
      {ask && (
        <Confirm title={ask.length > 1 ? t("dk.up.allTitle", { n: ask.length }) : t("dk.up.title", { name: ask[0]!.container })} action={t("server.do.update")} onYes={() =>
            void Promise.allSettled(jobs(ask).map((u) => apply.mutateAsync(u))).then((r) => r.some((x) => x.status === "fulfilled") && toast(t("dk.up.started")))
          } onClose={() => setAsk(null)}>
          <p>{t("dk.up.confirm")}</p>
          {ask.length > 1 && <p className="break-words text-ivory-100">{ask.map((u) => u.container).join(", ")}</p>}
        </Confirm>
      )}
    </>
  );
}

function Part({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <section className="mb-14">
      <h2 className="title text-[19px] text-ivory-50">{title}</h2>
      <p className="mb-6 mt-1 max-w-[64ch] text-[13.5px] leading-relaxed text-ivory-300">{lead}</p>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-8 lg:grid-cols-2">{children}</ul>
    </section>
  );
}
/** A newer image, in its crate. What the house stands on is marked: opened alone, with a copy first. */
function Boxed({ u, note, care, strapped, children }: { u: ImageUpdate; note?: string; care?: boolean; strapped?: boolean; children: ReactNode }) {
  const t = useT();
  return (
    <Crate name={u.container} image={u.image} strapped={strapped} fragile={care ? t("eng.up.care") : undefined}>
      <Link href={`/server/containers?c=${u.container}`} className="title block break-words text-[17px] leading-tight text-ivory-50 underline-offset-4 hover:underline">
        {u.container}
      </Link>
      <span className="mt-1 block break-all text-[13px] text-ivory-300">{u.image}</span>
      {note && <span className="mt-0.5 block text-[14px] text-ember-400">{note}</span>}
      <div className="mt-3">{children}</div>
    </Crate>
  );
}
function Row({ u, note, children }: { u: ImageUpdate; note?: string; children?: ReactNode }) {
  return (
    <li className="row flex flex-wrap items-center gap-x-5 gap-y-2 py-3">
      <span className="min-w-0 flex-1 basis-56">
        <Link href={`/server/containers?c=${u.container}`} className="block truncate text-[15px] text-ivory-100 hover:text-ivory-50">
          {u.container}
        </Link>
        <span className="block break-all text-[13px] text-ivory-500">{u.image}</span>
        {note && <span className="block text-[13px] text-ivory-300">{note}</span>}
      </span>
      {children}
    </li>
  );
}

/** In a container's sheet: is its image the latest? */
export function UpdateLine({ d }: { d: ContainerDetails }) {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const q = useUpdates();
  const check = useCheck();
  const apply = useApply();
  const [ask, setAsk] = useState(false);
  const u = q.data?.items.find((i) => i.container === d.name);
  if (!u) return null;
  const old = !u.checkedAt || Date.now() - Date.parse(u.checkedAt) > 3_600_000;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px]">
      <span className={u.state === "new" || u.newer ? "text-ember-400" : "text-ivory-300"}>
        {u.state === null ? t("dk.up.unknownYet") : u.state === "new" ? t("dk.up.isNew") : u.newer ? t("dk.up.version", { v: u.newer }) : u.state === "ok" ? t("dk.up.isOk") : u.state === "local" ? t("dk.up.isLocal") : u.state === "fixed" ? t("dk.up.isFixed") : t(WHY[u.error ?? ""] ?? "dk.up.unreachable")}
        {u.checkedAt && <span className="text-ivory-500">, {t("dk.up.seen", { t: ago(u.checkedAt) })}</span>}
      </span>
      {u.state === "new" && (d.can.update || (u.owner === "git" && u.stack)) ? (
        <button className="pill-line" disabled={!admin.open || apply.isPending} onClick={() => setAsk(true)}>
          {t("server.do.update")}
        </button>
      ) : (
        old &&
        u.state !== "local" && (
          <button className="link" disabled={!admin.open || !!q.data?.checking || check.isPending} onClick={() => check.mutate(d.name)}>
            {t(q.data?.checking ? "dk.up.checking" : "dk.up.checkOne")}
          </button>
        )
      )}
      {ask && (
        <Confirm title={t("dk.up.title", { name: d.name })} action={t("server.do.update")} onYes={() => apply.mutate(u, { onSuccess: () => toast(t("dk.up.started")) })} onClose={() => setAsk(false)}>
          <p>{t("dk.up.confirm")}</p>
        </Confirm>
      )}
    </div>
  );
}

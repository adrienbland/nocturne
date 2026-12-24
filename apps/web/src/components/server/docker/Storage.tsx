import { useQuery } from "@tanstack/react-query";
import type { DockerImage, DockerNetwork, DockerStorage, DockerVolume, StorageRemoval } from "@nocturne/shared";
import { useState, type ReactNode } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { LoadError, SectionTitle, Segmented, Skeleton } from "../../ui";
import { bytes, useAdmin } from "../admin";
import { Confirm, Jobs, useAgo, useSend } from "../kit";
import { calmMotion } from "../../../lib/transition";
import { Hold } from "../engine/Crates";
import { Tick } from "./common";

/** Images, volumes, networks: what they weigh, who uses them, and what can go. */

type What = "image" | "volume" | "network";
const short = (id: string) => (/^(sha256:)?[0-9a-f]{64}$/.test(id) ? id.replace("sha256:", "").slice(0, 12) : id);
const imageName = (i: DockerImage) => i.tags[0] ?? `${i.repo ?? ""} ${short(i.id)}`.trim();

export function DockerStorageView() {
  const t = useT();
  const ago = useAgo();
  const admin = useAdmin();
  const [what, setWhat] = useState<What>("image");
  const [only, setOnly] = useState<"all" | "free">("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<{ what: What; ids: string[] } | null>(null);
  const q = useQuery({ queryKey: ["docker-storage"], queryFn: () => api<DockerStorage>("/api/server/docker/storage"), refetchInterval: (x) => (x.state.data?.measuring ? 4000 : 60_000), retry: false });
  const drop = useSend(
    (b: { what: What; ids: string[]; confirm?: string }) => api<StorageRemoval>("/api/server/docker/storage/remove", { body: b }),
    ["docker-storage", "docker-disk"],
    (r) => {
      setPicked(new Set());
      if (r.removed.length) toast(t(r.removed.length > 1 ? "dk.st.goneN" : "dk.st.gone1", { n: r.removed.length }));
      if (r.failed.length) toast(t("dk.st.failed", { what: r.failed.map((f) => `${short(f.id)} (${f.error})`).join(", ").slice(0, 300) }), { tone: "err", ms: 9000 });
    },
  );
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const d = q.data;
  const pick = (id: string, on: boolean) => {
    const s = new Set(picked);
    if (on) s.add(id);
    else s.delete(id);
    setPicked(s);
  };
  const images = [...d.images].sort((a, b) => b.size - a.size).filter((i) => only === "all" || !i.usedBy.length);
  const volumes = [...d.volumes].sort((a, b) => (b.size ?? 0) - (a.size ?? 0)).filter((v) => only === "all" || !v.usedBy.length);
  const networks = [...d.networks].sort((a, b) => a.name.localeCompare(b.name)).filter((n) => only === "all" || (!n.usedBy.length && !n.builtin));
  const free = what === "image" ? d.images.filter((i) => !i.usedBy.length).map((i) => i.id) : what === "network" ? d.networks.filter((n) => !n.usedBy.length && !n.builtin).map((n) => n.name) : [];
  const chosen = [...picked].filter((id) => free.includes(id));
  const asked = ask && ask.what === "image" ? d.images.filter((i) => ask.ids.includes(i.id)) : [];
  const vol = ask?.what === "volume" ? d.volumes.find((v) => v.name === ask.ids[0]) : null;
  const typed = vol ? short(vol.name) : undefined;
  return (
    <>
      <Jobs onDone={() => void q.refetch()} />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Segmented
          label={t("dk.st.what")}
          value={what}
          options={[
            ["image", t("server.disk.images")],
            ["volume", t("server.disk.volumes")],
            ["network", t("dk.st.networks")],
          ]}
          onChange={(v) => (setWhat(v), setPicked(new Set()))}
        />
        <Segmented
          label={t("server.c.show")}
          value={only}
          options={[
            ["all", t("server.c.all")],
            ["free", t("dk.st.unused")],
          ]}
          onChange={setOnly}
        />
      </div>
      <p className="mb-4 max-w-[70ch] text-[13.5px] leading-relaxed text-ivory-400">
        {t(what === "image" ? "dk.st.imageLead" : what === "volume" ? "dk.st.volumeLead" : "dk.st.networkLead")}{" "}
        {what !== "network" && (d.measuring ? t("dk.st.measuring") : d.sizesAt ? t("dk.st.measured", { t: ago(d.sizesAt) }) : "")}
      </p>
      {what !== "network" && (what === "image" ? images : volumes).length > 0 && (
        <>
          <Hold
            kind={what}
            label={t(what === "image" ? "server.disk.images" : "server.disk.volumes")}
            picked={picked}
            list={what === "image" ? images.map((i) => ({ id: i.id, name: imageName(i), size: i.size, free: !i.usedBy.length })) : volumes.map((v) => ({ id: v.name, name: v.anonymous ? short(v.name) : v.name, size: v.size ?? 0, free: !v.usedBy.length }))}
            onPress={(c) => {
              if (c.free && what === "image" && admin.open) return pick(c.id, !picked.has(c.id));
              const el = document.getElementById(`cargo-${c.id}`);
              el?.scrollIntoView({ block: "center", behavior: calmMotion() ? "auto" : "smooth" });
              el?.animate([{ backgroundColor: "rgb(228 207 159 / 0.35)" }, { backgroundColor: "rgb(228 207 159 / 0)" }], { duration: 1600, easing: "ease-out" });
            }}
          />
          <p className="mb-6 mt-2.5 text-[13px] text-ivory-300">{t(what === "image" ? "eng.hold.image" : "eng.hold.volume")}</p>
        </>
      )}
      {what !== "volume" && free.length > 0 && (
        <div className="sticky top-0 z-10 -mx-2 mb-1 flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 bg-ink-950/95 px-2 py-1.5">
          <Tick checked={chosen.length === free.length} disabled={!admin.open} onChange={(on) => setPicked(new Set(on ? free : []))} label={t("dk.st.allUnused")} />
          <span className="text-[15px] text-ivory-300">{chosen.length ? t("dk.st.picked", { n: chosen.length }) : t("dk.st.allUnused")}</span>
          <button className="pill-red ml-auto" disabled={!admin.open || !chosen.length || drop.isPending} onClick={() => setAsk({ what, ids: chosen })}>
            {drop.isPending ? t("dk.doing") : t("dk.st.remove")}
          </button>
          {!admin.open && <p className="w-full text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
        </div>
      )}
      <ul>
        {what === "image"
          ? images.map((i) => (
              <Item
                key={i.id}
                id={i.id}
                name={imageName(i)}
                more={i.tags.slice(1).join(", ") || undefined}
                size={i.size}
                note={[i.created && t("dk.st.age", { t: ago(i.created) }), i.local && t("dk.st.local")]}
                usedBy={i.usedBy}
                tick={!i.usedBy.length ? <Tick checked={picked.has(i.id)} disabled={!admin.open} onChange={(on) => pick(i.id, on)} label={imageName(i)} /> : null}
              />
            ))
          : what === "volume"
            ? volumes.map((v) => (
                <Item
                  key={v.name}
                  id={v.name}
                  name={v.anonymous ? t("dk.st.anonymous", { id: short(v.name) }) : v.name}
                  size={v.size}
                  note={[v.created && t("dk.st.made", { t: ago(v.created) }), v.project && t("dk.st.of", { name: v.project })]}
                  usedBy={v.usedBy}
                  end={
                    !v.usedBy.length && (
                      <button className="pill-ghost text-crimson-400" disabled={!admin.open || drop.isPending} onClick={() => setAsk({ what: "volume", ids: [v.name] })}>
                        {t("dk.st.remove")}
                      </button>
                    )
                  }
                />
              ))
            : networks.map((n) => (
                <Item
                  key={n.id}
                  name={n.name}
                  note={[n.driver, n.created && t("dk.st.made", { t: ago(n.created) }), n.builtin && t("dk.st.builtin")]}
                  usedBy={n.usedBy}
                  tick={!n.usedBy.length && !n.builtin ? <Tick checked={picked.has(n.name)} disabled={!admin.open} onChange={(on) => pick(n.name, on)} label={n.name} /> : null}
                />
              ))}
      </ul>
      {!(what === "image" ? images : what === "volume" ? volumes : networks).length && <p className="py-6 text-ivory-400">{t("dk.st.none")}</p>}
      <DockerDisk />
      {ask && (
        <Confirm
          title={vol ? t("dk.st.volumeTitle", { name: short(vol.name) }) : t(ask.what === "image" ? "dk.st.imageTitle" : "dk.st.networkTitle", { n: ask.ids.length })}
          action={t("dk.st.remove")}
          typed={typed}
          onYes={() => drop.mutate({ ...ask, ...(vol ? { confirm: vol.name } : {}) })}
          onClose={() => setAsk(null)}
        >
          {vol ? (
            <>
              <p>{t("dk.st.volumeWarn")}</p>
              <p className="text-ivory-100">{[vol.size !== null && t("dk.st.holds", { n: bytes(vol.size) }), vol.project && t("dk.st.of", { name: vol.project }), vol.created && t("dk.st.made", { t: ago(vol.created) })].filter(Boolean).join(", ")}</p>
            </>
          ) : ask.what === "image" ? (
            <>
              <p>{t("dk.st.imageWarn")}</p>
              {asked.some((i) => i.local !== false) && (
                <div>
                  <p className="text-ember-400">{t("dk.st.localWarn")}</p>
                  <p className="scrollbar-thin mt-1 max-h-32 overflow-auto break-words text-[13.5px] text-ivory-100">
                    {asked
                      .filter((i) => i.local !== false)
                      .map(imageName)
                      .join(", ")}
                  </p>
                </div>
              )}
              {asked.some((i) => i.own !== null) && <p>{t("dk.st.frees", { n: bytes(asked.reduce((a, i) => a + (i.own ?? 0), 0)) })}</p>}
            </>
          ) : (
            <>
              <p>{t("dk.st.networkWarn")}</p>
              <p className="break-words text-ivory-100">{ask.ids.join(", ")}</p>
            </>
          )}
        </Confirm>
      )}
    </>
  );
}

function Item({ id, name, more, size, note, usedBy, tick, end }: { id?: string; name: string; more?: string; size?: number | null; note: (string | null | false | undefined)[]; usedBy: string[]; tick?: ReactNode; end?: ReactNode }) {
  const t = useT();
  return (
    <li id={id && `cargo-${id}`} className="row flex min-h-14 items-center gap-3 py-2">
      {tick !== undefined && <span className="w-10 shrink-0">{tick}</span>}
      <span className="min-w-0 flex-1">
        <span className="block break-all text-[15px] leading-snug text-ivory-100">{name}</span>
        {more && <span className="block break-all text-[13px] text-ivory-500">{more}</span>}
        <span className="mt-0.5 block break-words text-[13px] text-ivory-400">
          {usedBy.length ? t("dk.st.usedBy", { names: usedBy.slice(0, 4).map((n) => (/^[0-9a-f]{8}-/.test(n) ? t("server.c.game", { id: n.slice(0, 8) }) : n)).join(", ") + (usedBy.length > 4 ? ` +${usedBy.length - 4}` : "") }) : t("dk.st.free")}
          {note.filter(Boolean).map((n, i) => (
            <span key={i} className="text-ivory-500">
              , {n}
            </span>
          ))}
        </span>
      </span>
      {size !== undefined && <span className="num shrink-0 text-right text-[15px] text-ivory-200">{size === null ? "…" : bytes(size)}</span>}
      {end}
    </li>
  );
}

/** What Docker keeps on the disk, and what can go without losing anything. */
function DockerDisk() {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({
    queryKey: ["docker-disk"],
    queryFn: () => api<{ type: string; count: number; active: number; size: number; reclaimable: number }[]>("/api/server/docker-disk"),
    staleTime: 300_000,
    retry: false,
  });
  const clean = useSend((what: "cache" | "images") => api("/api/server/docker-disk", { body: { what } }), ["server-jobs", "docker-disk"]);
  if (!q.data) return q.isError ? null : <Skeleton className="mb-10 h-40 max-w-3xl" />;
  const label: Record<string, MessageKey> = { Images: "server.disk.images", Containers: "server.disk.containers", "Local Volumes": "server.disk.volumes", "Build Cache": "server.disk.cache" };
  const max = Math.max(...q.data.map((d) => d.size), 1);
  return (
    <section className="mt-14">
      <SectionTitle>{t("server.disk.title")}</SectionTitle>
      <ul className="max-w-3xl">
        {q.data.map((d) => (
          <li key={d.type} className="row flex flex-wrap items-center gap-x-5 gap-y-1 py-3">
            <span className="w-40 shrink-0 text-[15px] text-ivory-100 max-sm:flex-1">{t(label[d.type] ?? "server.disk.images")}</span>
            <span className="relative h-2.5 min-w-32 flex-1 max-sm:order-1 max-sm:w-full max-sm:flex-none" aria-hidden="true">
              <span className="absolute inset-y-0 left-0 bg-ivory-200" style={{ width: `${((d.size - d.reclaimable) / max) * 100}%` }} />
              <span className="hatch absolute inset-y-0 text-ivory-400" style={{ left: `${((d.size - d.reclaimable) / max) * 100}%`, width: `${(d.reclaimable / max) * 100}%` }} />
            </span>
            <span className="num w-20 shrink-0 text-right text-ivory-100">{bytes(d.size)}</span>
            <span className={`text-[13px] text-ivory-500 sm:w-44 ${d.type === "Build Cache" ? "w-full max-sm:order-2" : "max-sm:hidden"}`}>
              {d.type === "Build Cache" ? (
                <button className="link text-[13px]" disabled={!admin.open || clean.isPending} onClick={() => clean.mutate("cache")}>
                  {t("server.disk.cleanCache")}
                </button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 max-w-[64ch] text-[13px] leading-relaxed text-ivory-500">{t("dk.st.hint")}</p>
    </section>
  );
}

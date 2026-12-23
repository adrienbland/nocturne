import type { ForgeWorkspace } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { copyText, toast } from "../../lib/menu";
import { MenuButton } from "../ContextMenu";
import { useAdmin } from "../server/admin";
import { fk, PhoneDialog, sayError, useForge } from "./common";
import { address, inTime } from "./Previews";

/** VS Code in the browser, on the project's folder and only it. */

export function useWorkspace(name: string) {
  const admin = useAdmin();
  const q = useQuery({
    queryKey: fk.workspace(name),
    queryFn: () => api<ForgeWorkspace>(`/api/forge/projects/${name}/workspace`),
    enabled: admin.open,
    gcTime: 0,
    refetchInterval: (x) => (x.state.data?.state === "starting" ? 1500 : 30_000),
  });
  return { admin, w: admin.open ? q.data : undefined };
}

/** One click: starts it when it is closed, copies the password, and opens it in a new tab once it answers. */
export function useOpenWorkspace(name: string) {
  const t = useT();
  const qc = useQueryClient();
  const { admin, w } = useWorkspace(name);
  const tab = useRef<Window | null>(null);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!waiting || !w) return;
    if (w.state === "running" && w.port) {
      void copyText(w.password ?? "", t("forge.workspaceCopied"));
      if (tab.current && !tab.current.closed) tab.current.location.href = address(w.host, w.port);
      setWaiting(false);
    } else if (w.state === "failed") {
      tab.current?.close();
      toast(w.error ?? t("forge.previewFailed"), { tone: "err" });
      setWaiting(false);
    }
  }, [waiting, w, t]);
  const open = async (dir?: string) => {
    // Opened within the click, or the browser would block it.
    tab.current = window.open("about:blank", "_blank");
    if (tab.current) tab.current.document.body.textContent = t("forge.workspaceStarting");
    try {
      if (w?.state !== "running") await api(`/api/forge/projects/${name}/workspace`, { body: { dir: dir ?? "." } });
      await qc.invalidateQueries({ queryKey: fk.workspace(name) });
      setWaiting(true);
    } catch (e) {
      tab.current?.close();
      sayError(e);
    }
  };
  return { admin, w, open, waiting: waiting || w?.state === "starting" };
}

const EXTEND = [1, 3, 8, 12];

export function Workspace({ name }: { name: string }) {
  const t = useT();
  const { admin, w, open, waiting } = useOpenWorkspace(name);
  const folders = useQuery({ queryKey: ["forge", "folders", name], queryFn: () => api<string[]>(`/api/forge/projects/${name}/folders`), staleTime: 60_000, retry: false });
  const [dir, setDir] = useState(".");
  const [phone, setPhone] = useState(false);
  const stop = useForge(() => api(`/api/forge/projects/${name}/workspace`, { method: "DELETE" }));
  const extend = useForge((hours: number) => api<{ expiresAt: string }>(`/api/forge/projects/${name}/workspace/extend`, { body: { hours } }), (r) => toast(t("forge.extended", { when: inTime(r.expiresAt) })));
  return (
    <section aria-labelledby="forge-workspace" className="min-w-0">
      <h2 id="forge-workspace" className="title mb-3 text-[19px] text-ivory-50">
        {t("forge.workspace")}
      </h2>
      <p className="max-w-[48ch] text-sm leading-relaxed text-ivory-400">{t("forge.workspaceLead")}</p>
      {w?.state === "running" && w.port ? (
        <div className="mt-4 space-y-3">
          <div className="panel-quiet flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-ivory-400">{t("forge.workspacePassword")}</p>
              <p className="select-all break-all font-mono text-sm text-ivory-50">{w.password}</p>
            </div>
            <button className="pill-line" onClick={() => void copyText(w.password ?? "", t("forge.copied"))}>
              {t("forge.copy")}
            </button>
          </div>
          <p className="text-[13px] text-ivory-400">
            {[w.dir !== "." && t("forge.workspaceIn", { dir: w.dir }), w.expiresAt && t("forge.workspaceEnds", { when: inTime(w.expiresAt) })].filter(Boolean).join(", ")}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <a className="pill-ivory" href={address(w.host, w.port)} target="_blank" rel="noreferrer">
              {t("forge.workspaceGo")} <span className="num font-normal">:{w.port}</span>
            </a>
            <button className="pill-line" onClick={() => setPhone(true)}>
              {t("forge.phone")}
            </button>
            <button className="pill-ghost" disabled={stop.isPending} onClick={() => stop.mutate()}>
              {t("forge.workspaceStop")}
            </button>
            <MenuButton label={t("forge.extend")} build={() => EXTEND.map((h) => ({ label: t(`forge.extendH.${h}` as MessageKey), run: () => extend.mutate(h) }))} />
          </div>
          {phone && <PhoneDialog url={address(w.host, w.port)} note={w.password ?? undefined} onClose={() => setPhone(false)} />}
        </div>
      ) : (
        <>
          {w?.error && <p className="mt-3 break-words text-sm text-crimson-300">{w.error}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {Boolean(folders.data?.length) && (
              <select className="field min-w-0 flex-1 basis-44" aria-label={t("forge.workspaceFolder")} value={dir} onChange={(e) => setDir(e.target.value)}>
                <option value=".">{t("forge.workspaceWhole")}</option>
                {folders.data!.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            )}
            <button className="pill-line h-10" disabled={!admin.open || waiting} onClick={() => void open(dir)}>
              {t("forge.workspaceOpen")}
            </button>
          </div>
          {waiting && (
            <p className="mt-3 text-[13px] text-ivory-400" role="status">
              {t("forge.workspaceStarting")}
            </p>
          )}
        </>
      )}
    </section>
  );
}

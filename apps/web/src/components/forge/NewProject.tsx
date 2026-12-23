import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLocation } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { AdminBar, useAdmin } from "../server/admin";
import { Dialog, Field, Segmented } from "../ui";
import { useForge } from "./common";

const KINDS = ["none", "node", "python"] as const;

/** A new folder with its first commit, or a folder already there that Git starts to follow. */
export function NewProject({ onClose }: { onClose: () => void }) {
  const t = useT();
  const admin = useAdmin();
  const [, go] = useLocation();
  const folders = useQuery({ queryKey: ["forge", "newfolders"], queryFn: () => api<string[]>("/api/forge/folders"), retry: false });
  const [how, setHow] = useState<"create" | "follow">("create");
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("none");
  const [folder, setFolder] = useState("");
  const slug = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\w.-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 60);
  const name = how === "create" ? slug : folder || folders.data?.[0] || "";
  const save = useForge(
    () => api<{ name: string }>("/api/forge/projects", { body: { name, ...(title.trim() ? { title: title.trim() } : {}), ...(goal.trim() ? { goal: goal.trim() } : {}), kind, follow: how === "follow" } }),
    (r) => (onClose(), go(`/projects/${r.name}`)),
  );
  return (
    <Dialog
      title={t("forge.new")}
      onClose={onClose}
      footer={
        <button form="forge-new" className="pill-red" disabled={!admin.open || !name || save.isPending}>
          {t(how === "create" ? "forge.new.do" : "forge.new.followDo")}
        </button>
      }
    >
      <form id="forge-new" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        {!admin.open && <AdminBar />}
        <Segmented className="flex [&>button]:px-2" label={t("forge.new")} value={how} onChange={setHow} options={[["create", t("forge.new.create")], ["follow", t("forge.new.follow")]] as const} />
        {how === "follow" &&
          (folders.data?.length ? (
            <Field label={t("forge.new.folder")}>
              <select className="field" value={name} onChange={(e) => setFolder(e.target.value)}>
                {folders.data.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </Field>
          ) : (
            <p className="text-sm text-ivory-400">{t("forge.new.noFolder")}</p>
          ))}
        <Field label={t("forge.name")} hint={how === "follow" ? t("common.optional") : undefined}>
          <input className="field" maxLength={80} required={how === "create"} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("forge.goal")} hint={t("common.optional")}>
          <input className="field" maxLength={300} placeholder={t("forge.goalHint")} value={goal} onChange={(e) => setGoal(e.target.value)} />
        </Field>
        {how === "create" && <Segmented className="flex [&>button]:px-2" label={t("forge.new.kind")} value={kind} onChange={setKind} options={KINDS.map((k) => [k, t(`forge.new.${k}`)] as const)} />}
        <p className="text-[13px] leading-relaxed text-ivory-400">{how === "create" ? t("forge.new.lead", { name: slug || "…" }) : t("forge.new.followLead")}</p>
      </form>
    </Dialog>
  );
}

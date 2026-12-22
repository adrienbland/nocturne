import type { ForgeProject } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { Icon } from "../Icon";
import { Dialog, Field, Segmented, SwitchRow } from "../ui";
import { fk, sayError } from "./common";

export function EditProject({ project: p, onClose }: { project: ForgeProject; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const [title, setTitle] = useState(p.title);
  const [goal, setGoal] = useState(p.goal);
  const [status, setStatus] = useState(p.status);
  const [hidden, setHidden] = useState(p.hidden);
  const [links, setLinks] = useState(p.links);
  const save = useMutation({
    mutationFn: () => api(`/api/forge/projects/${p.name}`, { method: "PATCH", body: { title, goal, status, hidden, links: links.filter((l) => l.url.trim()).map((l) => ({ url: l.url.trim(), label: l.label.trim() || new URL(l.url).host })) } }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: fk.all }), onClose()),
    onError: sayError,
  });
  const link = (i: number, patch: Partial<(typeof links)[number]>) => setLinks(links.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <Dialog
      title={t("forge.edit")}
      onClose={onClose}
      footer={
        <button form="forge-edit" className="pill-red" disabled={save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="forge-edit" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        <Field label={t("forge.name")}>
          <input className="field" value={title} maxLength={80} placeholder={p.name} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("forge.goal")}>
          <input className="field" value={goal} maxLength={300} placeholder={t("forge.goalHint")} onChange={(e) => setGoal(e.target.value)} />
        </Field>
        <div>
          <span className="mb-2 block text-sm font-medium text-ivory-200">{t("forge.status")}</span>
          <Segmented className="[&>button]:flex-auto" label={t("forge.status")} value={status} onChange={setStatus} options={(["active", "paused", "done"] as const).map((s) => [s, t(`forge.status.${s}`)] as const)} />
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ivory-200">{t("forge.links")}</legend>
          <div className="space-y-2">
            {links.map((l, i) => (
              <div key={i} className="flex gap-2">
                <input className="field w-1/3" aria-label={t("forge.linkLabel")} placeholder={t("forge.linkLabel")} maxLength={60} value={l.label} onChange={(e) => link(i, { label: e.target.value })} />
                <input className="field min-w-0 flex-1" type="url" pattern="https?://.*" aria-label={t("forge.linkUrl")} placeholder="https://" value={l.url} onChange={(e) => link(i, { url: e.target.value })} />
                <button type="button" className="pill-ghost size-10 shrink-0 px-0" aria-label={t("forge.removeLink", { name: l.label })} onClick={() => setLinks(links.filter((_, j) => j !== i))}>
                  <Icon name="trash" className="size-4" />
                </button>
              </div>
            ))}
            {links.length < 12 && (
              <button type="button" className="pill-line" onClick={() => setLinks([...links, { label: "", url: "" }])}>
                {t("forge.addLink")}
              </button>
            )}
          </div>
        </fieldset>
        <SwitchRow label={t("forge.hidden")} hint={t("forge.hiddenHint")} checked={hidden} onChange={setHidden} />
      </form>
    </Dialog>
  );
}

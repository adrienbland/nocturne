import type { GhRelease } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtAgo } from "../../../lib/date";
import { toast } from "../../../lib/menu";
import { MenuButton } from "../../ContextMenu";
import { bytes, useAdmin } from "../../server/admin";
import { Confirm } from "../../server/kit";
import { Dialog, Empty, Field, Skeleton, SwitchRow } from "../../ui";
import { strike } from "../smith/strike";
import { BranchSelect, gk, hubUrl, Prose, useHub, useRefs } from "./shared";

/** "v1.2.3" → "v1.2.4": the next one, most of the time. */
export const nextTag = (tag?: string) => (tag ? tag.replace(/(\d+)(?!.*\d)/, (n) => String(Number(n) + 1)) : "v0.1.0");

/** A version is out: the anvil. */
const forged = (tag: string, slug: string, t: ReturnType<typeof useT>) => strike({ title: tag, line: t("smith.hub.out", { name: slug.split("/")[1]! }), great: true });

export function Releases({ slug }: { slug: string }) {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({ queryKey: gk.one(slug, "releases"), queryFn: () => api<GhRelease[]>(hubUrl(slug, "releases")), retry: false });
  const [making, setMaking] = useState(false);
  const [dropping, setDropping] = useState<GhRelease | null>(null);
  const act = useHub(slug, (_, b) => {
    const r = b.action === "release-publish" && q.data?.find((x) => x.id === b.id);
    if (r) forged(r.tag, slug, t);
    else toast(t("gh.done"));
  });
  return (
    <>
      <div className="mb-3 flex">
        <button className="pill-red ml-auto" disabled={!admin.open || !q.data} onClick={() => setMaking(true)}>
          {t("forge.gh.newRelease")}
        </button>
      </div>
      {q.isPending && <Skeleton className="h-40" />}
      {q.isError && <p className="text-sm text-ivory-300">{q.error.message.split("\n")[0]}</p>}
      {q.data && !q.data.length && <Empty title={t("forge.gh.noRelease")}>{t("forge.gh.noReleaseLead")}</Empty>}
      <ul className="smith-seals">
        {q.data?.map((r, i) => (
          <li key={r.id} className="arrive relative pb-7 pl-16 sm:pl-24">
            <span className="smith-seal" data-first={(i === 0 && !r.draft) || undefined} data-draft={r.draft || undefined} aria-hidden="true">
              {(/\d+(?:\.\d+)*/.exec(r.tag)?.[0] ?? r.tag).slice(0, 7)}
            </span>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="title break-words text-lg text-ivory-50">{r.name}</h3>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-[13px] text-ivory-400">
                  <span className="num">{r.tag}</span>
                  {r.draft && <span className="text-ember-400">{t("forge.gh.draft")}</span>}
                  {r.prerelease && <span>{t("forge.gh.prerelease")}</span>}
                  <span>{fmtAgo(r.at)}</span>
                </p>
              </div>
              {r.draft && (
                <button className="pill-line shrink-0" disabled={!admin.open || act.isPending} onClick={() => act.mutate({ action: "release-publish", id: r.id })}>
                  {t("forge.fj.publishDo")}
                </button>
              )}
              <MenuButton
                label={t("forge.gh.menu", { name: r.name })}
                build={() => [
                  { label: t("forge.gh.openThere"), icon: "external", run: () => window.open(r.url, "_blank", "noopener") },
                  { label: t("forge.gh.deleteRelease"), icon: "trash", danger: true, disabled: !admin.open, run: () => setDropping(r) },
                ]}
              />
            </div>
            {r.body.trim() && (
              <details className="mt-2">
                <summary className="link inline-flex min-h-10 cursor-pointer items-center text-sm">{t("forge.gh.notes")}</summary>
                <Prose text={r.body} />
              </details>
            )}
            {r.assets.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-x-5 text-sm">
                {r.assets.map((a) => (
                  <li key={a.name}>
                    <a className="link inline-flex min-h-10 items-center gap-2 break-all" href={a.url} target="_blank" rel="noreferrer">
                      {a.name} <span className="text-[13px] text-ivory-500">{bytes(a.size)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {making && <NewRelease slug={slug} last={q.data?.find((r) => !r.draft)?.tag} onClose={() => setMaking(false)} />}
      {dropping && (
        <Confirm title={t("forge.gh.deleteRelease")} action={t("common.delete")} onClose={() => setDropping(null)} onYes={() => act.mutate({ action: "release-delete", id: dropping.id })}>
          <p>{t("forge.gh.deleteReleaseLead", { tag: dropping.tag })}</p>
        </Confirm>
      )}
    </>
  );
}

function NewRelease({ slug, last, onClose }: { slug: string; last?: string; onClose: () => void }) {
  const t = useT();
  const refs = useRefs(slug);
  const [tag, setTag] = useState(() => nextTag(last));
  const [picked, setRef] = useState("");
  const ref = picked || refs.data?.main || "";
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [generate, setGenerate] = useState(true);
  const [draft, setDraft] = useState(false);
  const [prerelease, setPre] = useState(false);
  const send = useHub(slug, () => (toast(t("forge.gh.released", { tag })), !draft && forged(tag.trim(), slug, t), onClose()));
  return (
    <Dialog
      title={t("forge.gh.newRelease")}
      onClose={onClose}
      footer={
        <div className="flex justify-end">
          <button className="pill-red" disabled={!tag.trim() || !ref || send.isPending} onClick={() => send.mutate({ action: "release-create", tag: tag.trim(), ref, title, body, generate, draft, prerelease })}>
            {t(draft ? "forge.gh.create" : "forge.fj.publishDo")}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        <Field label={t("forge.gh.tag")} hint={last ? t("forge.gh.lastTag", { tag: last }) : undefined}>
          <input className="field num" maxLength={100} value={tag} onChange={(e) => setTag(e.target.value)} />
        </Field>
        <Field label={t("git.branch")}>
          <BranchSelect slug={slug} value={ref} onChange={setRef} label={t("git.branch")} />
        </Field>
        <Field label={t("forge.gh.title")} hint={t("forge.gh.optional")}>
          <input className="field" maxLength={250} value={title} placeholder={tag} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("forge.gh.notes")} hint={t("forge.gh.optional")}>
          <textarea className="field h-auto min-h-28 resize-y py-2.5" maxLength={50_000} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <SwitchRow label={t("forge.gh.generate")} hint={t("forge.gh.generateHint")} checked={generate} onChange={setGenerate} />
        <SwitchRow label={t("forge.gh.asDraft")} checked={draft} onChange={setDraft} />
        <SwitchRow label={t("forge.gh.prerelease")} checked={prerelease} onChange={setPre} />
      </div>
    </Dialog>
  );
}

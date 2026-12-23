import type { GhComment, GhRefs } from "@nocturne/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { fmtAgo } from "../../../lib/date";
import { toast } from "../../../lib/menu";
import { useAdmin } from "../../server/admin";
import { renderMarkdown } from "../../Viewer";
import { sayError } from "../common";

/** What the parts of a GitHub repository share: its address in Nocturne, its requests, texts written by people. */

export const HUB_TABS = ["graph", "actions", "pulls", "issues", "releases"] as const;
export type HubTab = (typeof HUB_TABS)[number];
export const hubLink = (slug: string, tab?: HubTab, id?: number) => `/github?repo=${encodeURIComponent(slug)}${tab ? `&tab=${tab}` : ""}${id ? `&id=${id}` : ""}`;

export const gk = {
  all: (slug: string) => ["gh", slug] as const,
  one: (slug: string, ...what: (string | number)[]) => ["gh", slug, ...what] as const,
};
export const hubUrl = (slug: string, what: string) => `/api/forge/github/${slug}/${what}`;

/** An action on the repository: says it is done, and reads everything of it again. */
export function useHub(slug: string, done?: (r: { url?: string }, b: Record<string, unknown>) => void) {
  const qc = useQueryClient();
  const t = useT();
  return useMutation({
    mutationFn: (b: Record<string, unknown> & { action: string }) => api<{ url?: string }>(`/api/forge/github/${slug}`, { body: b }),
    onError: sayError,
    onSuccess: (r, b) => {
      if (done) done(r, b);
      else toast(t("gh.done"));
      void qc.invalidateQueries({ queryKey: gk.all(slug) });
      // GitHub shows a new run only a moment later.
      setTimeout(() => void qc.invalidateQueries({ queryKey: gk.all(slug) }), 4000);
    },
  });
}
export const useRefs = (slug: string) => useQuery({ queryKey: gk.one(slug, "refs"), queryFn: () => api<GhRefs>(hubUrl(slug, "refs")), staleTime: 60_000, retry: false });

export function BranchSelect({ slug, value, onChange, label, all }: { slug: string; value: string; onChange: (v: string) => void; label: string; all?: string }) {
  const refs = useRefs(slug);
  const names = refs.data?.branches ?? [];
  return (
    <select className="field min-w-0" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {all !== undefined && <option value="">{all}</option>}
      {value && !names.includes(value) && <option value={value}>{value}</option>}
      {names.map((b) => (
        <option key={b} value={b}>
          {b}
        </option>
      ))}
    </select>
  );
}

export function Prose({ text, className = "" }: { text: string; className?: string }) {
  return <div className={`prose-nocturne min-w-0 overflow-x-auto break-words ${className}`} dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />;
}

export function Talk({ slug, kind, id, comments }: { slug: string; kind: "pr" | "issue"; id: number; comments: GhComment[] }) {
  const t = useT();
  const admin = useAdmin();
  const [text, setText] = useState("");
  const send = useHub(slug, () => (setText(""), toast(t("forge.gh.commented"))));
  return (
    <>
      <ul className="mt-6">
        {comments.map((c, n) => (
          <li key={n} className="row py-4">
            <p className="mb-1.5 flex flex-wrap items-baseline gap-x-3 text-[13px] text-ivory-500">
              <span className="font-medium text-ivory-200">{c.author ?? "?"}</span>
              {c.review === "APPROVED" && <span className="text-sage-400">{t("forge.gh.approved")}</span>}
              {c.review === "CHANGES_REQUESTED" && <span className="text-crimson-400">{t("forge.gh.changesAsked")}</span>}
              <span>{fmtAgo(c.at)}</span>
            </p>
            {c.body && <Prose text={c.body} />}
          </li>
        ))}
      </ul>
      <form className="mt-5 space-y-3" onSubmit={(e) => (e.preventDefault(), send.mutate({ action: `${kind}-comment`, id, body: text }))}>
        <textarea className="field h-auto min-h-24 resize-y py-2.5" aria-label={t("forge.gh.comment")} placeholder={t("forge.gh.comment")} maxLength={20_000} value={text} disabled={!admin.open} onChange={(e) => setText(e.target.value)} />
        <button className="pill-line" disabled={!admin.open || !text.trim() || send.isPending}>
          {t("forge.gh.commentDo")}
        </button>
      </form>
    </>
  );
}

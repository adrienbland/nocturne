import type { ForgeNote, ForgeProjectDetail } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { fmtDayMonth } from "../../lib/date";
import { toast } from "../../lib/menu";
import { Dialog, Empty, Field, SectionTitle, Skeleton } from "../ui";
import { renderMarkdown } from "../Viewer";
import { fk, spent, useCount, useForge } from "./common";

/** What is written about the project: its README, the notes of the vault, its days in the journal. */
export function Notes({ detail: d }: { detail: ForgeProjectDetail }) {
  return (
    <div className="grid gap-x-14 gap-y-14 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Readme name={d.project.name} />
      <div className="min-w-0 space-y-12">
        <Vault name={d.project.name} />
        {d.journal.length > 0 && <InJournal detail={d} />}
      </div>
    </div>
  );
}

/** Pictures come through the server; links to other files of the repository open in the editor. */
function readmeHtml(text: string, repo: string, path: string) {
  const base = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
  const clean = (u: string) => new URL(u, `http://x/${base}`).pathname.slice(1);
  // "50%.png" is a file name too
  const plain = (u: string) => {
    try {
      return decodeURIComponent(clean(u));
    } catch {
      return clean(u);
    }
  };
  const image = (u: string) => `/api/forge/projects/${repo}/image?path=${encodeURIComponent(plain(u))}`;
  const relative = (u: string) => !/^([a-z][\w+.-]*:|\/\/|#)/i.test(u);
  const md = text
    .replace(/(!\[[^\]]*\]\()\s*<?([^)\s>]+)>?/g, (m, a: string, u: string) => (relative(u) ? a + image(u) : m))
    .replace(/(<img\b[^>]*\ssrc=")([^"]+)"/gi, (m, a: string, u: string) => (relative(u) ? `${a}${image(u)}"` : m))
    .replace(/(^|[^!])(\[(?:[^[\]]|\[[^\]]*\])*\]\()([^)\s]+)/g, (m, b: string, a: string, u: string) => (relative(u) ? `${b}${a}${location.origin}/code?repo=${repo}&file=${encodeURIComponent(plain(u))}` : m));
  return renderMarkdown(md);
}

function Readme({ name }: { name: string }) {
  const t = useT();
  const q = useQuery({ queryKey: ["forge", "readme", name], queryFn: () => api<{ path: string | null; text: string | null }>(`/api/forge/projects/${name}/readme`), staleTime: 30_000, retry: false });
  const html = useMemo(() => (q.data?.text && q.data.path ? readmeHtml(q.data.text, name, q.data.path) : ""), [q.data, name]);
  const edit = q.data?.path ?? "README.md";
  return (
    <section aria-labelledby="forge-readme" className="min-w-0">
      <SectionTitle
        action={
          <Link className="link" href={`/code?repo=${name}&file=${encodeURIComponent(edit)}`}>
            {t(q.data?.path ? "common.edit" : "forge.readme.write")}
          </Link>
        }
      >
        <span id="forge-readme">{q.data?.path ?? "README"}</span>
      </SectionTitle>
      {q.isPending ? <Skeleton className="h-72" /> : html ? <div className="paper px-5 py-7 sm:px-9 sm:py-9"><div className="prose-nocturne min-w-0 overflow-x-auto break-words" dangerouslySetInnerHTML={{ __html: html }} /></div> : <Empty compact>{t("forge.readme.none")}</Empty>}
    </section>
  );
}

function Vault({ name }: { name: string }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [writing, setWriting] = useState(false);
  const notes = useQuery({ queryKey: [...fk.notes(name), q.trim()], queryFn: () => api<ForgeNote[]>(`/api/forge/projects/${name}/notes${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`), placeholderData: (p) => p, staleTime: 30_000 });
  const pin = useForge((n: ForgeNote) =>
    n.pinned ? api(`/api/forge/projects/${name}/notes?path=${encodeURIComponent(n.path)}`, { method: "DELETE" }) : api(`/api/forge/projects/${name}/notes`, { body: { path: n.path, title: n.title } }),
  );
  return (
    <section aria-labelledby="forge-vault">
      <SectionTitle
        action={
          <button className="pill-line" onClick={() => setWriting(true)}>
            {t("forge.vault.new")}
          </button>
        }
      >
        <span id="forge-vault">{t("forge.vault.title")}</span>
      </SectionTitle>
      <input className="field" type="search" aria-label={t("forge.vault.search")} placeholder={t("forge.vault.search")} value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />
      <ul className="mt-3 space-y-2">
        {(notes.data ?? []).map((n) => (
          <li key={n.path} className="smith-line arrive flex items-start gap-2 py-1.5 pl-5 pr-2" data-tone={n.pinned ? "running" : undefined}>
            <a className="min-h-10 min-w-0 flex-1 py-1.5" href={`obsidian://open?file=${encodeURIComponent(n.path)}`} title={n.path}>
              <span className="block break-words text-[15px] text-ivory-100 hover:text-white">{n.title}</span>
              {n.excerpt && <span className="mt-0.5 line-clamp-1 text-[13px] text-ivory-500">{n.excerpt.replace(/^\s*---[\s\S]*? ---\s*/, "").replace(/(^|\s)#+\s/g, "$1")}</span>}
            </a>
            <button className={n.pinned ? "pill-ghost shrink-0" : "pill-line shrink-0"} disabled={pin.isPending} aria-label={t(n.pinned ? "forge.vault.unpinName" : "forge.vault.pinName", { name: n.title })} onClick={() => pin.mutate(n)}>
              {t(n.pinned ? "forge.vault.unpin" : "forge.vault.pin")}
            </button>
          </li>
        ))}
      </ul>
      {notes.data && !notes.data.length && <p className="py-3 text-sm text-ivory-400">{t(q.trim() ? "forge.vault.nothing" : "forge.vault.none")}</p>}
      {writing && <NewNote name={name} onClose={() => setWriting(false)} />}
    </section>
  );
}

function NewNote({ name, onClose }: { name: string; onClose: () => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const save = useForge(() => api<{ path: string }>(`/api/forge/projects/${name}/notes/new`, { body: { title, text } }), (r) => (toast(t("forge.vault.written", { path: r.path })), onClose()));
  return (
    <Dialog
      title={t("forge.vault.new")}
      onClose={onClose}
      footer={
        <button form="forge-note" className="pill-red" disabled={!title.trim() || !text.trim() || save.isPending}>
          {t("common.save")}
        </button>
      }
    >
      <form id="forge-note" className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        <Field label={t("common.title")}>
          <input className="field" autoFocus maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("forge.vault.text")}>
          <textarea className="field h-auto min-h-48 resize-y py-2.5" maxLength={20_000} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <p className="text-[13px] text-ivory-400">{t("forge.vault.where")}</p>
      </form>
    </Dialog>
  );
}

function InJournal({ detail: d }: { detail: ForgeProjectDetail }) {
  const t = useT();
  const count = useCount();
  return (
    <section aria-labelledby="forge-injournal">
      <SectionTitle
        action={
          <Link className="link" href="/journal">
            {t("common.seeAll")}
          </Link>
        }
      >
        <span id="forge-injournal">{t("forge.journalTitle")}</span>
      </SectionTitle>
      <ul className="space-y-2">
        {d.journal.slice(0, 5).map((e) => {
          const mine = e.projects.find((p) => p.name === d.project.name)!;
          return (
            <li key={e.date} className="smith-line arrive py-3 pl-5 pr-4">
              <p className="text-[13px] text-ivory-500">
                {[fmtDayMonth(new Date(`${e.date}T12:00:00`)), mine.commits.length > 0 && count("forge.journal.commits", mine.commits.length), mine.focus && spent(mine.focus)].filter(Boolean).join(", ")}
              </p>
              <p className="mt-1 line-clamp-3 text-[15px] leading-snug text-ivory-200">{mine.summary ?? [...mine.commits.map((c) => c.subject), ...(mine.tasks ?? [])].join(", ")}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

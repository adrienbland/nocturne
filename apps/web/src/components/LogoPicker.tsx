import type { LogoKind, LogoOptions } from "@nocturne/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useRef, useState } from "react";
import { useT } from "../i18n";
import { api, ApiError } from "../lib/api";
import { toast } from "../lib/menu";
import { Logo, refreshLogos } from "./Logo";
import { Dialog, Skeleton } from "./ui";

const sayError = (e: unknown) => void toast(e instanceof ApiError ? e.message : String(e), { tone: "err" });

/** Another picture for a name: from its repository, from the libraries, or from this device. */
export default function LogoPicker({ kind, name, hint, onClose }: { kind: LogoKind; name: string; hint?: string; onClose: () => void }) {
  const t = useT();
  const [words, setWords] = useState("");
  const q = useDeferredValue(words.trim());
  const file = useRef<HTMLInputElement>(null);
  const at = (more: Record<string, string>) => new URLSearchParams({ kind, name, ...(hint ? { hint } : {}), ...more }).toString();
  const o = useQuery({ queryKey: ["logos", kind, name, q], queryFn: () => api<LogoOptions>(`/api/logos/options?${at(q ? { q } : {})}`), placeholderData: (p) => p, staleTime: 60_000, retry: false });
  const save = useMutation({
    mutationFn: (by: Record<string, string> | null) => (by ? api("/api/logos", { method: "PUT", body: { kind, name, ...by } }) : api(`/api/logos?${new URLSearchParams({ kind, name })}`, { method: "DELETE" })),
    onSuccess: () => (refreshLogos(), toast(t("logos.saved")), onClose()),
    onError: sayError,
  });
  const send = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 1_500_000) return void toast(t("logos.tooBig"), { tone: "err" });
    const bytes = new Uint8Array(await f.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    save.mutate({ data: btoa(s) });
  };
  const now = o.data?.current;
  const cell = (key: string, src: string, title: string, by: Record<string, string>) => (
    <li key={key}>
      <button type="button" className="grid w-full justify-items-center gap-1.5 rounded-lg p-2 text-center hover:bg-ivory-100/[.06]" title={title} disabled={save.isPending} onClick={() => save.mutate(by)}>
        {/* Half night, half paper: how it will look on both. */}
        <span className="grid size-14 place-items-center rounded-lg bg-[linear-gradient(135deg,#26262B_50%,#CFC9BE_50%)]">
          <img src={src} alt="" className="size-10 object-contain" />
        </span>
        <span className="w-full truncate text-xs text-ivory-400">{title.split("/").at(-1)}</span>
      </button>
    </li>
  );
  const grid = "grid grid-cols-4 gap-1 sm:grid-cols-6";
  return (
    <Dialog title={t("logos.title", { name })} onClose={onClose}>
      <div className="space-y-7">
        <div className="flex items-center gap-4">
          <Logo kind={kind} name={name} hint={hint} size={64} />
          <div className="min-w-0 text-sm text-ivory-300">
            <p>{o.data && t(now ? (now.picked && now.from !== "upload" ? "logos.now.picked" : `logos.now.${now.from}`) : "logos.now.none")}</p>
            {now?.picked && (
              <button type="button" className="link min-h-10" disabled={save.isPending} onClick={() => save.mutate(null)}>
                {t("logos.auto")}
              </button>
            )}
          </div>
        </div>
        {!o.data && !o.isError && <Skeleton className="h-32" />}
        {o.isError && <p className="text-sm text-ivory-300">{o.error.message}</p>}
        {Boolean(o.data?.repo.length) && (
          <section>
            <h3 className="mb-2 text-sm font-medium text-ivory-200">{t("logos.repo")}</h3>
            <ul className={grid}>{o.data!.repo.map((p) => cell(p.path, `/api/logos/repo?${new URLSearchParams({ name, hash: p.hash })}`, p.path, { hash: p.hash }))}</ul>
          </section>
        )}
        <section>
          <h3 className="mb-2 text-sm font-medium text-ivory-200">{t("logos.library")}</h3>
          <input className="field mb-2" type="search" aria-label={t("logos.find")} placeholder={t("logos.find")} value={words} onChange={(e) => setWords(e.target.value)} />
          {o.data && !o.data.library.length && <p className="py-2 text-sm text-ivory-400">{t("logos.nothing")}</p>}
          <ul className={grid}>{o.data?.library.map((v) => cell(`${v.lib}${v.slug}`, `/api/logos/library?${new URLSearchParams({ lib: v.lib, slug: v.slug })}`, v.title, { lib: v.lib, slug: v.slug }))}</ul>
        </section>
        <section>
          <input ref={file} type="file" accept=".svg,.png,.webp,.jpg,.jpeg,.gif,.ico,image/*" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void send(e.target.files?.[0])} />
          <button type="button" className="pill-line" disabled={save.isPending} onClick={() => file.current?.click()}>
            {t("logos.upload")}
          </button>
          <p className="mt-2 text-[13px] text-ivory-500">{t("logos.uploadHint")}</p>
        </section>
        <p className="text-xs leading-relaxed text-ivory-500">{t("logos.credits")}</p>
      </div>
    </Dialog>
  );
}

import type { Bucket, NewBucket, Storage } from "@nocturne/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "wouter";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { copyText } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog, Empty, Field, LoadError, Meter, SectionTitle, Skeleton } from "../ui";
import { bytes, useAdmin } from "./admin";
import { Confirm, useSend } from "./kit";

/** The home S3: one bucket per use, each opened by its own key. */
export function StorageView() {
  const t = useT();
  const admin = useAdmin();
  const q = useQuery({ queryKey: ["storage"], queryFn: () => api<Storage>("/api/server/storage"), refetchInterval: 60_000, retry: false });
  const [form, setForm] = useState<{ name: string; max: string } | null>(null);
  const [made, setMade] = useState<NewBucket | null>(null);
  const [drop, setDrop] = useState<Bucket | null>(null);
  const add = useSend(
    (f: { name: string; max: string }) => api<NewBucket>("/api/server/storage", { body: { name: f.name, ...(Number(f.max) > 0 ? { maxGb: Number(f.max) } : {}) } }),
    ["storage"],
    (b) => (setForm(null), setMade(b)),
  );
  const remove = useSend((id: string) => api(`/api/server/storage/${id}`, { method: "DELETE" }), ["storage"]);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72" />;
  const s = q.data;
  if (!s.up)
    return (
      <Empty title={t("watch.s3.down")} action={<Link className="pill-red" href="/server/services?t=stacks">{t("watch.s3.toServices")}</Link>}>
        {t("watch.s3.downLead")}
      </Empty>
    );
  // Open to every address: this machine's own name is the one that works.
  const host = !s.endpoint || /^(0\.0\.0\.0|::)?$/.test(s.endpoint.address ?? "") ? location.hostname : s.endpoint.address;
  const url = s.endpoint ? `http://${host}:${s.endpoint.port}` : "";
  const env = (b: Pick<NewBucket, "name" | "accessKeyId" | "secretAccessKey">) =>
    [`S3_ENDPOINT=${url}`, `S3_REGION=${s.endpoint?.region ?? "garage"}`, `S3_BUCKET=${b.name}`, `S3_ACCESS_KEY_ID=${b.accessKeyId}`, `S3_SECRET_ACCESS_KEY=${b.secretAccessKey}`, "S3_FORCE_PATH_STYLE=true"].join("\n");
  return (
    <>
      <p className="voice mb-8 max-w-[56ch] text-lg text-ivory-200">{t("watch.s3.lead")}</p>
      <SectionTitle
        action={
          <button className="pill-line" disabled={!admin.open} onClick={() => setForm({ name: "", max: "" })}>
            {t("watch.s3.add")}
          </button>
        }
      >
        {t("watch.s3.buckets")}
      </SectionTitle>
      <ul className="mb-12">
        {s.buckets.map((b) => (
          <li key={b.id} className="row flex items-center gap-4 py-3.5">
            <span className="min-w-0 flex-1">
              <span className="title block truncate text-[17px] text-ivory-50">
                {b.name}
                {b.backups && <span className="ml-3 font-sans text-[13px] font-normal text-ivory-400">{t("watch.s3.backups")}</span>}
              </span>
              <span className="num mt-0.5 block text-sm text-ivory-400">
                {b.objects ? t("watch.s3.line", { n: b.objects.toLocaleString(), s: bytes(b.bytes) }) : t("watch.s3.empty")}
                {b.maxBytes ? ` ${t("watch.s3.of", { s: bytes(b.maxBytes) })}` : ""}
                {b.keys.length > 0 && <span className="text-ivory-500 max-sm:hidden">, {t("watch.s3.key", { k: b.keys.map((k) => k.name).join(", ") })}</span>}
              </span>
              {b.maxBytes && <Meter className="mt-2 h-1.5 max-w-xs" value={b.bytes / b.maxBytes} label={b.name} tone="ivory" />}
            </span>
            {!b.backups && !b.objects && (
              <button className="grid size-10 place-items-center text-ivory-500 hover:text-ivory-100 disabled:opacity-30" disabled={!admin.open} aria-label={t("watch.s3.remove")} onClick={() => setDrop(b)}>
                <Icon name="trash" className="size-5" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {s.endpoint && (
        <section>
          <SectionTitle>{t("watch.s3.how")}</SectionTitle>
          <p className="mb-3 text-[15px] text-ivory-300">{t("watch.s3.howLead")}</p>
          <pre className="panel-quiet scrollbar-thin max-w-3xl overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-ivory-200">
            {`const s3 = new S3Client({\n  endpoint: "${url}",\n  region: "${s.endpoint.region}",\n  forcePathStyle: true,\n  credentials: { accessKeyId, secretAccessKey },\n});`}
          </pre>
        </section>
      )}
      {!admin.open && <p className="mt-6 text-[13px] text-ivory-500">{t("server.needAdmin")}</p>}
      {form && (
        <Dialog
          title={t("watch.s3.add")}
          onClose={() => setForm(null)}
          footer={
            <button form="bucket" className="pill-red ml-auto block" disabled={add.isPending}>
              {t("watch.s3.create")}
            </button>
          }
        >
          <form id="bucket" className="space-y-5" onSubmit={(e) => (e.preventDefault(), add.mutate(form))}>
            <Field label={t("watch.s3.name")} hint={t("watch.s3.nameHint")}>
              <input className="field" autoFocus required minLength={3} maxLength={63} pattern="[a-z0-9][a-z0-9\-]*[a-z0-9]" autoCapitalize="none" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value.toLowerCase() })} />
            </Field>
            <Field label={t("watch.s3.max")} hint={t("watch.s3.maxHint")}>
              <input className="field" type="number" min={1} value={form.max} onChange={(e) => setForm({ ...form, max: e.target.value })} />
            </Field>
          </form>
        </Dialog>
      )}
      {made && (
        <Dialog
          title={t("watch.s3.secret", { n: made.name })}
          onClose={() => setMade(null)}
          footer={
            <div className="flex justify-end gap-2">
              <button className="pill-line" onClick={() => copyText(env(made), t("watch.s3.copied"))}>
                {t("watch.s3.copyAll")}
              </button>
              <button className="pill-red" onClick={() => setMade(null)}>
                {t("watch.s3.done")}
              </button>
            </div>
          }
        >
          <p className="mb-4 text-[15px] leading-relaxed text-ivory-300">{t("watch.s3.secretLead")}</p>
          <pre className="panel-quiet overflow-x-auto whitespace-pre-wrap break-all p-4 font-mono text-xs leading-relaxed text-ivory-200">{env(made)}</pre>
        </Dialog>
      )}
      {drop && (
        <Confirm title={t("watch.s3.remove")} action={t("server.remove")} onYes={() => remove.mutate(drop.id)} onClose={() => setDrop(null)}>
          <p>{t("watch.s3.removeSure", { n: drop.name })}</p>
        </Confirm>
      )}
    </>
  );
}

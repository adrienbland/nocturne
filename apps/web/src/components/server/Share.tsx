import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { copyText, toast } from "../../lib/menu";
import { canSeal, seal } from "../../lib/seal";
import { Icon } from "../Icon";
import { SectionTitle, Segmented } from "../ui";
import { bytes } from "./admin";
import { dayClock, say, useSend } from "./kit";

interface Share {
  id: string;
  kind: "file" | "text";
  label: string;
  size: number;
  createdAt: string;
  expiresAt: string;
  maxDownloads: number | null;
  downloads: number;
}
const MAX = 190 * 1024 * 1024;

/** A file or a text behind a secret link, encrypted here before it leaves. */
export function ShareView() {
  const t = useT();
  const q = useQuery({ queryKey: ["shares"], queryFn: () => api<Share[]>("/api/shares"), refetchInterval: 30_000 });
  const [kind, setKind] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [hours, setHours] = useState(24);
  const [once, setOnce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const drop = useSend((id: string) => api(`/api/shares/${id}`, { method: "DELETE" }), ["shares"]);
  const take = (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX) return void toast(t("server.h.tooBig", { n: bytes(MAX) }), { tone: "err" });
    setFile(f);
    setLink(null);
  };
  const send = async () => {
    setBusy(true);
    try {
      const data = kind === "file" ? await file!.arrayBuffer() : new TextEncoder().encode(text);
      const s = await seal(data, kind === "file" ? { name: file!.name, type: file!.type || "application/octet-stream" } : { name: "", type: "text/plain" });
      const params = new URLSearchParams({ kind, label: kind === "file" ? file!.name : text.trim().split("\n")[0]!.slice(0, 40), meta: s.meta, hours: String(hours), ...(once ? { max: "1" } : {}) });
      const r = await fetch(`/api/shares?${params}`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/octet-stream" }, body: new Blob([s.body as BlobPart]) });
      const j = (await r.json()) as Share & { error?: string };
      if (!r.ok) throw new ApiError(r.status, j.error ?? r.statusText);
      setLink(`${location.origin}/s/${j.id}#${s.key}`);
      setFile(null);
      setText("");
      void q.refetch();
    } catch (e) {
      say(e);
    } finally {
      setBusy(false);
    }
  };
  if (!canSeal()) return <p className="max-w-[56ch] text-ivory-300">{t("server.h.https")}</p>;
  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-[1.3fr_1fr]">
      <section>
        <Segmented
          label={t("server.h.what")}
          className="mb-5"
          value={kind}
          options={[
            ["file", t("server.h.file")],
            ["text", t("server.h.text")],
          ]}
          onChange={setKind}
        />
        {kind === "file" ? (
          <button
            className={`panel-quiet grid min-h-44 w-full place-items-center p-6 text-center transition-colors ${over ? "text-ivory-50 shadow-[inset_0_0_0_2px_#D7263D]" : "text-ivory-300 hover:text-ivory-50"}`}
            onClick={() => pick.current?.click()}
            onDragOver={(e) => (e.preventDefault(), setOver(true))}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => (e.preventDefault(), setOver(false), take(e.dataTransfer.files[0]))}
          >
            {file ? (
              <span className="min-w-0 max-w-full">
                <span className="title block break-all text-lg text-ivory-50">{file.name}</span>
                <span className="num mt-1 block text-sm text-ivory-400">{bytes(file.size)}</span>
              </span>
            ) : (
              <span className="voice text-lg">{t("server.h.drop")}</span>
            )}
          </button>
        ) : (
          <textarea className="field scrollbar-thin h-44 py-3 font-mono text-[13px] leading-relaxed" aria-label={t("server.h.text")} placeholder={t("server.h.paste")} value={text} onChange={(e) => (setText(e.target.value), setLink(null))} />
        )}
        <input ref={pick} type="file" className="hidden" onChange={(e) => (take(e.target.files?.[0]), (e.target.value = ""))} />
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Segmented
            label={t("server.h.life")}
            value={hours}
            options={[
              [1, "1 h"],
              [24, "24 h"],
              [168, t("server.h.week")],
            ]}
            onChange={setHours}
          />
          <label className="flex min-h-10 items-center gap-2.5 text-[15px] text-ivory-200">
            <input type="checkbox" className="size-4" checked={once} onChange={(e) => setOnce(e.target.checked)} /> {t("server.h.once")}
          </label>
          <button className="pill-red ml-auto" disabled={busy || (kind === "file" ? !file : !text.trim())} onClick={() => void send()}>
            {t(busy ? "server.h.sending" : "server.h.make")}
          </button>
        </div>
        {link && (
          <div className="panel mt-6 p-5">
            <p className="mb-3 break-all font-mono text-[13px] text-ivory-50">{link}</p>
            <div className="flex flex-wrap gap-2">
              <button className="pill-ivory" onClick={() => void copyText(link, t("server.copied"))}>
                <Icon name="link" className="size-4" /> {t("server.copy")}
              </button>
              {"share" in navigator && (
                <button className="pill-line" onClick={() => void navigator.share({ url: link }).catch(() => undefined)}>
                  {t("server.h.send")}
                </button>
              )}
            </div>
            <p className="mt-3 text-[13px] leading-relaxed text-ivory-400">{t("server.h.keyHint")}</p>
          </div>
        )}
        <p className="mt-6 max-w-[60ch] text-[13px] leading-relaxed text-ivory-500">{t("server.h.how")}</p>
      </section>
      <section>
        <SectionTitle>{t("server.h.current")}</SectionTitle>
        {q.data?.length ? (
          <ul>
            {q.data.map((s) => (
              <li key={s.id} className="row flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-ivory-100">{s.label}</span>
                  <span className="block text-[13px] text-ivory-500">
                    {bytes(s.size)}, {t("server.h.until", { d: dayClock(s.expiresAt) })}, {t(s.downloads > 1 ? "server.h.readN" : "server.h.read1", { n: s.downloads })}
                  </span>
                </span>
                <button className="pill-ghost text-crimson-400" onClick={() => drop.mutate(s.id)}>
                  {t("server.remove")}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-ivory-400">{t("server.h.none")}</p>
        )}
      </section>
    </div>
  );
}

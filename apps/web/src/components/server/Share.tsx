import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useT } from "../../i18n";
import { api, ApiError } from "../../lib/api";
import { copyText, toast } from "../../lib/menu";
import { canSeal, seal } from "../../lib/seal";
import { Icon } from "../Icon";
import { FlipList, Meter, SectionTitle, Segmented } from "../ui";
import { sound } from "../../lib/sound";
import { Wax } from "./engine/Cabinet";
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
      sound.play("seal");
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
    <div className="grid grid-cols-1 gap-x-14 gap-y-12 lg:grid-cols-[1.35fr_1fr]">
      <section>
        <div className="paper e-letter">
          {link ? (
            <div role="status">
              <div className="mb-5 flex items-center gap-5">
                <Wax struck key={link} />
                <h2 className="title text-[clamp(1.4rem,2.6vw,1.9rem)] leading-tight text-ivory-50">{t("eng.share.sealed")}</h2>
              </div>
              <p className="mb-4 break-all rounded border border-[rgb(90_66_28/0.4)] bg-[#fffaf0] p-3.5 font-mono text-[13px] text-ivory-50">{link}</p>
              <div className="flex flex-wrap gap-2">
                <button className="pill-ivory" onClick={() => void copyText(link, t("server.copied"))}>
                  <Icon name="link" className="size-4" /> {t("server.copy")}
                </button>
                {"share" in navigator && (
                  <button className="pill-line" onClick={() => void navigator.share({ url: link }).catch(() => undefined)}>
                    {t("server.h.send")}
                  </button>
                )}
                <button className="pill-ghost" onClick={() => setLink(null)}>
                  {t("eng.share.another")}
                </button>
              </div>
              <p className="mt-4 max-w-[56ch] text-[13.5px] leading-relaxed text-ivory-300">{t("server.h.keyHint")}</p>
            </div>
          ) : (
            <>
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
                  className="e-fold"
                  data-over={over || undefined}
                  onClick={() => pick.current?.click()}
                  onDragOver={(e) => (e.preventDefault(), setOver(true))}
                  onDragLeave={() => setOver(false)}
                  onDrop={(e) => (e.preventDefault(), setOver(false), take(e.dataTransfer.files[0]))}
                >
                  <svg className="e-flap" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M0 0H400L200 92Z" fill="#e3d5b2" stroke="#8d7646" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  </svg>
                  {file ? (
                    <span className="min-w-0 max-w-full">
                      <span className="title block break-all text-lg text-ivory-50">{file.name}</span>
                      <span className="num mt-1 block text-sm text-ivory-300">{bytes(file.size)}</span>
                    </span>
                  ) : (
                    <span className="voice text-lg text-ivory-100">{t("server.h.drop")}</span>
                  )}
                </button>
              ) : (
                <textarea className="field scrollbar-thin h-52 py-3 font-mono text-[13px] leading-relaxed" aria-label={t("server.h.text")} placeholder={t("server.h.paste")} value={text} onChange={(e) => (setText(e.target.value), setLink(null))} />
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
                <label className="flex min-h-10 items-center gap-2.5 text-[15px] text-ivory-100">
                  <input type="checkbox" className="size-4" checked={once} onChange={(e) => setOnce(e.target.checked)} /> {t("server.h.once")}
                </label>
                <button className="pill-red ml-auto" disabled={busy || (kind === "file" ? !file : !text.trim())} onClick={() => void send()}>
                  {t(busy ? "server.h.sending" : "server.h.make")}
                </button>
              </div>
              <p className="mt-5 max-w-[60ch] text-[13px] leading-relaxed text-ivory-300">{t("server.h.how")}</p>
            </>
          )}
        </div>
      </section>
      <section>
        <SectionTitle>{t("server.h.current")}</SectionTitle>
        {q.data?.length ? (
          <FlipList as="ul">
            {q.data.map((s) => {
              const [a, b] = [Date.parse(s.createdAt), Date.parse(s.expiresAt)];
              const left = Math.max(0, Math.min(1, (b - Date.now()) / Math.max(1, b - a)));
              return (
                <li key={s.id} className="row flex items-center gap-4 py-4">
                  <span className="e-post night" aria-hidden="true">
                    <i />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15.5px] font-medium text-ivory-50">{s.label}</span>
                    <span className="block text-[13px] leading-snug text-ivory-300">
                      {bytes(s.size)}, {t("server.h.until", { d: dayClock(s.expiresAt) })}, {t(s.downloads > 1 ? "server.h.readN" : "server.h.read1", { n: s.downloads })}
                      {s.maxDownloads === 1 && `, ${t("server.h.once").toLowerCase()}`}
                    </span>
                    <Meter className="mt-2 h-1.5" value={left} label={t("eng.share.left")} tone="ivory" />
                  </span>
                  <button className="pill-ghost text-crimson-400" onClick={() => drop.mutate(s.id)} aria-label={`${t("server.remove")} ${s.label}`}>
                    {t("server.remove")}
                  </button>
                </li>
              );
            })}
          </FlipList>
        ) : (
          <p className="text-[15px] text-ivory-300">{t("server.h.none")}</p>
        )}
      </section>
    </div>
  );
}

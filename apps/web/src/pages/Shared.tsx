import { useEffect, useState } from "react";
import { PhaseDisc } from "../components/ui";
import { bytes } from "../components/server/admin";
import { useT } from "../i18n";
import { canSeal, opener, type Meta } from "../lib/seal";

interface Info {
  kind: "file" | "text";
  meta: string;
  size: number;
  expiresAt: string;
  left: number | null;
}

/** /s/<id>#<key>: what someone receives. No login, nothing else of the app is reachable from here. */
export function SharedPage({ id }: { id: string }) {
  const t = useT();
  const [info, setInfo] = useState<Info | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<"load" | "ready" | "busy" | "gone" | "badKey" | "done">("load");
  const key = location.hash.slice(1);
  useEffect(() => {
    void (async () => {
      const r = await fetch(`/api/public/shares/${encodeURIComponent(id)}`).catch(() => null);
      if (!r?.ok) return setState("gone");
      const i = (await r.json()) as Info;
      setInfo(i);
      try {
        setMeta(await (await opener(key)).meta(i.meta));
        setState("ready");
      } catch {
        setState("badKey");
      }
    })();
  }, [id, key]);
  const get = async () => {
    setState("busy");
    const r = await fetch(`/api/public/shares/${encodeURIComponent(id)}`, { method: "POST" }).catch(() => null);
    if (!r?.ok) return setState("gone");
    try {
      const data = await (await opener(key)).body(await r.arrayBuffer());
      if (info!.kind === "text") setText(new TextDecoder().decode(data));
      else {
        // Always saved, never opened here: a page someone sent must not run on this address.
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
        a.download = meta!.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      }
      setState("done");
    } catch {
      setState("badKey");
    }
  };
  return (
    <main className="relative z-[1] mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-6 py-16">
      <PhaseDisc className="mb-8 size-12" />
      {state === "gone" ? (
        <>
          <h1 className="display text-4xl">{t("server.r.gone")}</h1>
          <p className="voice mt-4 text-lg text-ivory-300">{t("server.r.goneLead")}</p>
        </>
      ) : state === "badKey" ? (
        <>
          <h1 className="display text-4xl">{t("server.r.badKey")}</h1>
          <p className="voice mt-4 text-lg text-ivory-300">{t(canSeal() ? "server.r.badKeyLead" : "server.h.https")}</p>
        </>
      ) : text !== null ? (
        <>
          <pre className="panel scrollbar-thin max-h-[65dvh] overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-sm leading-relaxed text-ivory-100">{text}</pre>
          <button className="pill-ivory mt-5 self-start" onClick={() => void navigator.clipboard.writeText(text)}>
            {t("server.copy")}
          </button>
        </>
      ) : (
        info &&
        meta && (
          <>
            <h1 className="display break-words text-[clamp(1.8rem,7vw,3.2rem)]">{info.kind === "text" ? t("server.r.text") : meta.name}</h1>
            <p className="voice mt-4 text-lg text-ivory-300">
              {state === "done" ? t("server.r.done") : info.kind === "file" ? t("server.r.file", { n: bytes(info.size) }) : t("server.r.textLead")}
              {info.left === 1 && state !== "done" && ` ${t("server.r.last")}`}
            </p>
            {state !== "done" && (
              <button className="pill-red mt-8 h-12 self-start px-7 text-base" disabled={state === "busy"} onClick={() => void get()}>
                {t(state === "busy" ? "server.r.busy" : info.kind === "text" ? "server.r.read" : "server.r.get")}
              </button>
            )}
          </>
        )
      )}
    </main>
  );
}

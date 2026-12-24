import { useEffect, useState } from "react";
import { Letter } from "../components/hall/porch/Porch";
import { bytes } from "../components/server/admin";
import { useT } from "../i18n";
import { copyText } from "../lib/menu";
import { getPrefs } from "../lib/prefs";
import { sound } from "../lib/sound";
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
  const [copied, setCopied] = useState(false);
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
  const save = (data: BlobPart, name: string) => {
    // Always saved, never opened here: a page someone sent must not run on this address.
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  };
  const get = async () => {
    setState("busy");
    const r = await fetch(`/api/public/shares/${encodeURIComponent(id)}`, { method: "POST" }).catch(() => null);
    if (!r?.ok) return setState("gone");
    try {
      const data = await (await opener(key)).body(await r.arrayBuffer());
      if (info!.kind === "text") setText(new TextDecoder().decode(data));
      else save(data, meta!.name);
      sound.play("unseal");
      setState("done");
    } catch {
      setState("badKey");
    }
  };
  if (state === "load") return null;
  const until = info && new Date(info.expiresAt);
  return (
    <Letter state={state === "gone" || state === "badKey" || state === "busy" ? state : state === "done" ? "open" : "sealed"}>
      {state === "gone" ? (
        <>
          <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">{t("server.r.gone")}</h1>
          <p className="mt-4 max-w-[38ch] text-lg text-ivory-200">{t("server.r.goneLead")}</p>
        </>
      ) : state === "badKey" ? (
        <>
          <h1 className="display text-[clamp(2.2rem,5vw,3.6rem)]">{t("server.r.badKey")}</h1>
          <p className="mt-4 max-w-[38ch] text-lg text-ivory-200">{t(canSeal() ? "server.r.badKeyLead" : "server.h.https")}</p>
        </>
      ) : text !== null ? (
        <>
          <h1 className="sr-only">{t("server.r.text")}</h1>
          <pre className="porch-paper font-mono">{text}</pre>
          <div className="mt-5 flex flex-wrap gap-2">
            <button className="pill-ivory" onClick={() => (void copyText(text, ""), setCopied(true))}>
              {t(copied ? "gm.copied" : "server.copy")}
            </button>
            <button className="pill-line" onClick={() => save(text, "message.txt")}>
              {t("porch.keep")}
            </button>
          </div>
        </>
      ) : (
        info &&
        meta && (
          <>
            <h1 className="display break-words text-[clamp(2rem,4.6vw,3.6rem)] !leading-[1.04]">{info.kind === "text" ? t("server.r.text") : meta.name}</h1>
            <p className="mt-4 max-w-[38ch] text-lg text-ivory-200">
              {state === "done" ? t("server.r.done") : info.kind === "file" ? t("server.r.file", { n: bytes(info.size) }) : t("server.r.textLead")}
              {info.left === 1 && state !== "done" && ` ${t("server.r.last")}`}
            </p>
            {state !== "done" && (
              <button className="pill-red mt-8 h-14 px-9 text-lg" disabled={state === "busy"} onClick={() => void get()}>
                {t(state === "busy" ? "server.r.busy" : info.kind === "text" ? "server.r.read" : "server.r.get")}
              </button>
            )}
            {until && state !== "done" && (
              <p className="num mt-5 text-[15px] text-ivory-400">{t("porch.until", { date: until.toLocaleString(getPrefs().lang === "fr" ? "fr-FR" : "en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) })}</p>
            )}
          </>
        )
      )}
    </Letter>
  );
}

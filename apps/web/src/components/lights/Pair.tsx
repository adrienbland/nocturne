import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import { useAdmin } from "../server/admin";
import { say, StateDot, useSend } from "../server/kit";
import { Dialog, Field } from "../ui";
import { installer } from "./installer";
import { useLightsState } from "./query";

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children?: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className={`figure w-7 shrink-0 text-3xl ${done ? "text-ivory-50" : "text-ivory-500"}`} aria-hidden="true">
        {n}
      </span>
      <div className="min-w-0 flex-1 text-[15px] leading-relaxed text-ivory-300">
        <h3 className="title mb-1 text-[17px] text-ivory-50">{title}</h3>
        {children}
      </div>
    </li>
  );
}

/** Ties a Windows PC: a key of its own, its settings file, and the wait until it is there. */
export function Pair({ onClose }: { onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const admin = useAdmin();
  const [name, setName] = useState(t("lights.pair.myPc"));
  const [key, setKey] = useState<{ id: string; token: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const make = useSend(() => api<{ id: string; token: string }>("/api/server/keys", { body: { name: name.trim(), scopes: ["lights"] } }), ["api-keys"], (k) => (setKey(k), void qc.invalidateQueries({ queryKey: ["lights"] })));
  const here = useLightsState(key ? 2000 : false).data?.outputs.find((o) => o.id === `pc:${key?.id}`)?.connected;
  const test = useSend(() => api("/api/lights/test", { body: { output: `pc:${key!.id}` } }), []);
  const secure = location.protocol === "https:" || /^(localhost|127\.)/.test(location.hostname);
  const save = (name: string, body: string) => {
    const url = URL.createObjectURL(new Blob([body], { type: "application/octet-stream" }));
    Object.assign(document.createElement("a"), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setSaved(true);
  };
  const program = async () => {
    try {
      const source = (await import("../../../../../pc/lueurs/NocturneLueurs.cs?raw")).default;
      save("installer-lueurs.cmd", installer(location.origin, key!.token, source));
    } catch (e) {
      say(e);
    }
  };
  return (
    <Dialog title={t("lights.pair.title")} onClose={onClose}>
      <ol className="space-y-7">
        <Step n={1} title={t("lights.pair.s1")} done={!!key}>
          {key ? (
            <p>{t("lights.pair.made", { name })}</p>
          ) : (
            <form className="mt-2 space-y-3" onSubmit={(e) => (e.preventDefault(), make.mutate())}>
              <Field label={t("lights.pair.name")}>
                <input className="field" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
              </Field>
              <button className="pill-red" disabled={!admin.open || !name.trim() || make.isPending}>
                {t("lights.pair.make")}
              </button>
              {!admin.open && <p className="text-[13px] text-ivory-400">{t("server.needAdmin")}</p>}
            </form>
          )}
        </Step>
        <Step n={2} title={t("lights.pair.s2")} done={saved}>
          <p>{t("lights.pair.fileLead")}</p>
          <button className={`mt-3 ${key && !saved ? "pill-red" : "pill-line"}`} disabled={!key || !secure} onClick={() => void program()}>
            {t("lights.pair.file")}
          </button>
          {!secure && <p className="mt-2 text-[13px] text-ember-400">{t("lights.pair.https")}</p>}
          <p className="mt-3 text-[13px] text-ivory-400">
            {t("lights.pair.byHand")}{" "}
            <button className="link" disabled={!key} onClick={() => save("lueurs.json", JSON.stringify({ url: location.origin, token: key!.token }, null, 2))}>
              lueurs.json
            </button>
          </p>
        </Step>
        <Step n={3} title={t("lights.pair.s3")} done={here}>
          <p>{t("lights.pair.run")}</p>
          <p className="mt-1.5 text-[13px] text-ivory-400">{t("lights.pair.warn")}</p>
          <p className="mt-3 flex items-center gap-3 text-ivory-100" role="status">
            <StateDot tone={here ? "on" : key ? "wait" : "off"} />
            {t(here ? "lights.pair.here" : key ? "lights.pair.waiting" : "lights.pair.notYet")}
          </p>
          {here && (
            <button className="pill-red mt-3" disabled={test.isPending} onClick={() => test.mutate()}>
              {t("lights.test")}
            </button>
          )}
        </Step>
      </ol>
    </Dialog>
  );
}

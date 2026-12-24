import { useQuery } from "@tanstack/react-query";
import type { KeyboardLights } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../i18n";
import { api } from "../../lib/api";
import { Dialog } from "../ui";
import { useSend } from "./kit";

type Kind = NonNullable<KeyboardLights["kind"]>;
const ALL: Kind[] = ["keys", "zones", "zones-basic"];

/** Finds how this keyboard wants to be lit: it sends a picture, the user says what they see. */
export function KeyboardSetup({ onClose }: { onClose: () => void }) {
  const t = useT();
  const q = useQuery({ queryKey: ["keyboard"], queryFn: () => api<KeyboardLights>("/api/keyboard") });
  const [i, setI] = useState(-1);
  // The kind this model is known for is tried first.
  const TRIES = q.data?.kind ? [q.data.kind, ...ALL.filter((k) => k !== q.data!.kind)] : ALL;
  const test = useSend((kind: Kind) => api("/api/keyboard/test", { body: { kind } }), []);
  const keep = useSend((kind: Kind) => api("/api/keyboard/kind", { body: { kind } }), ["keyboard"], onClose);
  const go = (n: number) => {
    setI(n);
    if (TRIES[n]) test.mutate(TRIES[n]!);
  };
  const stop = () => {
    if (i >= 0) void api("/api/keyboard/lights", { method: "DELETE" }).catch(() => undefined);
    onClose();
  };
  const why: MessageKey = q.data?.reason === "no-access" ? "server.kb.noAccess" : q.data?.reason === "no-device" ? "server.kb.noDevice" : "srv.noAgent";
  return (
    <Dialog title={t("server.kb.title")} onClose={stop}>
      <div className="space-y-5 text-[15px] leading-relaxed text-ivory-300">
        {!q.data ? null : !q.data.available ? (
          <p>{t(why)}</p>
        ) : i < 0 ? (
          <>
            <p>{t("server.kb.lead")}</p>
            <button className="pill-red" onClick={() => go(0)}>
              {t("server.kb.start")}
            </button>
          </>
        ) : i < TRIES.length ? (
          <>
            <p className="title text-lg text-ivory-50">{t(TRIES[i] === "keys" ? "server.kb.askKeys" : "server.kb.askZones")}</p>
            <p>{t(TRIES[i] === "keys" ? "server.kb.seeKeys" : "server.kb.seeZones")}</p>
            <div className="flex flex-wrap gap-2">
              <button className="pill-red" disabled={keep.isPending || test.isPending} onClick={() => keep.mutate(TRIES[i]!)}>
                {t("server.kb.yes")}
              </button>
              <button className="pill-line" disabled={test.isPending} onClick={() => go(i + 1)}>
                {t("server.kb.no")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p>{t("server.kb.failed")}</p>
            <button className="pill-line" onClick={() => go(0)}>
              {t("server.kb.again")}
            </button>
          </>
        )}
      </div>
    </Dialog>
  );
}

import type { GameLists, GameServer } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { SectionTitle, Skeleton } from "../../ui";
import { useAdmin } from "../admin";
import { Face } from "../engine/Worlds";
import { useSend } from "../kit";
import { url } from "./shared";

type Do = "kick" | "ban" | "pardon" | "op" | "deop" | "allow" | "disallow";
const LISTS: { k: "whitelist" | "ops" | "banned"; title: MessageKey; hint: MessageKey; add: Do; drop: Do; dropLabel: MessageKey }[] = [
  { k: "whitelist", title: "gm.w.list", hint: "gm.w.listHint", add: "allow", drop: "disallow", dropLabel: "gm.w.remove" },
  { k: "ops", title: "gm.w.ops", hint: "gm.w.opsHint", add: "op", drop: "deop", dropLabel: "gm.w.remove" },
  { k: "banned", title: "gm.w.banned", hint: "gm.w.bannedHint", add: "ban", drop: "pardon", dropLabel: "gm.w.pardon" },
];

/** Minecraft: who is there, who may come in, who rules. */
export function Players({ s }: { s: GameServer }) {
  const t = useT();
  const admin = useAdmin();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["game-players", s.id], queryFn: () => api<GameLists>(url(s.id, "/players")) });
  const on = s.state === "running";
  const send = useSend((b: { do: Do; name: string }) => api(url(s.id, "/players"), { body: b }), ["games"], () => {
    toast(t("gm.w.sent"), { tone: "ok" });
    // The game writes its lists a moment later.
    setTimeout(() => void qc.invalidateQueries({ queryKey: ["game-players", s.id] }), 1500);
  });
  const off = !admin.open || !on || send.isPending;
  return (
    <div className="space-y-12">
      <section>
        <SectionTitle>{t("gm.w.here")}</SectionTitle>
        {s.names.length ? (
          <ul className="max-w-3xl">
            {s.names.map((n) => (
              <li key={n} className="row flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 py-2">
                <Face name={n} size={40} />
                <span className="min-w-0 flex-1 basis-32 truncate text-[15px] text-ivory-100">
                  {n}
                  {q.data?.ops.includes(n) && <span className="ml-2 text-[13px] text-ivory-400">{t("gm.w.isOp")}</span>}
                </span>
                {!q.data?.ops.includes(n) && (
                  <button className="pill-ghost" disabled={off} onClick={() => send.mutate({ do: "op", name: n })}>
                    {t("gm.w.op")}
                  </button>
                )}
                <button className="pill-line" disabled={off} onClick={() => send.mutate({ do: "kick", name: n })}>
                  {t("gm.w.kick")}
                </button>
                <button className="pill-ghost text-crimson-400" disabled={off} onClick={() => send.mutate({ do: "ban", name: n })}>
                  {t("gm.w.ban")}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-ivory-400">{t(on ? (s.players ? "gm.w.hidden" : "gm.w.nobody") : "gm.w.off", { n: s.players ?? 0 })}</p>
        )}
      </section>
      {!q.data ? (
        <Skeleton className="h-40" />
      ) : (
        <div className="grid gap-x-12 gap-y-10 lg:grid-cols-3">
          {LISTS.map((l) => (
            <List key={l.k} title={t(l.title)} hint={l.k === "whitelist" && !q.data!.whitelistOn ? t("gm.w.listOff") : t(l.hint)} names={q.data![l.k]} off={off} drop={t(l.dropLabel)} onAdd={(name) => send.mutate({ do: l.add, name })} onDrop={(name) => send.mutate({ do: l.drop, name })} />
          ))}
        </div>
      )}
      {!on && <p className="text-[13px] text-ivory-400">{t("gm.w.needsOn")}</p>}
    </div>
  );
}

function List({ title, hint, names, off, drop, onAdd, onDrop }: { title: string; hint: string; names: string[]; off: boolean; drop: string; onAdd: (n: string) => void; onDrop: (n: string) => void }) {
  const t = useT();
  const [v, setV] = useState("");
  const good = /^[A-Za-z0-9_.]{1,20}$/.test(v.trim());
  return (
    <section>
      <h2 className="title text-[17px] text-ivory-50">{title}</h2>
      <p className="mb-3 mt-1 min-h-10 text-[13px] leading-relaxed text-ivory-400">{hint}</p>
      <form className="mb-2 flex gap-2" onSubmit={(e) => (e.preventDefault(), good && (onAdd(v.trim()), setV("")))}>
        <input className="field min-w-0 flex-1" placeholder={t("gm.w.name")} aria-label={`${title}, ${t("gm.w.name")}`} autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={20} value={v} disabled={off} onChange={(e) => setV(e.target.value)} />
        <button className="pill-line" disabled={off || !good}>
          {t("gm.w.add")}
        </button>
      </form>
      <ul className="scrollbar-thin max-h-80 overflow-y-auto">
        {names.map((n) => (
          <li key={n} className="row flex min-h-11 items-center justify-between gap-3 text-[15px] text-ivory-100">
            <span className="flex min-w-0 items-center gap-3">
              <Face name={n} size={24} />
              <span className="truncate">{n}</span>
            </span>
            <button className="link shrink-0 text-[13px]" disabled={off} aria-label={`${drop} ${n}`} onClick={() => onDrop(n)}>
              {drop}
            </button>
          </li>
        ))}
      </ul>
      {!names.length && <p className="py-2 text-sm text-ivory-500">{t("gm.w.empty")}</p>}
    </section>
  );
}

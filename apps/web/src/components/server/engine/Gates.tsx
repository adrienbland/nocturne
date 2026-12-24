import type { ListeningPort } from "@nocturne/shared";
import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import { useLocation } from "wouter";
import { useT, type MessageKey } from "../../../i18n";
import { copyText, type MenuEntry } from "../../../lib/menu";
import { useMenu } from "../../ContextMenu";
import { Logo } from "../../Logo";
import { useMarks } from "./marks";
import { BRASS, IRON } from "./pieces";

/*
 * The castle of the ports: one wall inside the other, the outer one first. Each port is a door: ajar and
 * lit for the world, barred when only the machine sees it. What was opened since one last looked wears a tag.
 */
const REACH: ListeningPort["reach"][] = ["all", "lan", "tailscale", "docker", "local"];
const REACH_T: Record<ListeningPort["reach"], [MessageKey, MessageKey]> = {
  all: ["server.n.all", "server.n.allLead"],
  lan: ["server.n.lan", "server.n.lanLead"],
  tailscale: ["server.n.ts", "server.n.tsLead"],
  docker: ["server.n.docker", "server.n.dockerLead"],
  local: ["server.n.local", "server.n.localLead"],
};
const idOf = (p: ListeningPort) => `${p.proto}:${p.port}`;

export function Gates({ ports }: { ports: ListeningPort[] }) {
  const t = useT();
  const { marks, set } = useMarks();
  const all = [...new Set(ports.map(idOf))];
  const known = marks?.doors ? new Set(marks.doors) : null;
  const fresh = known ? ports.filter((p) => !known.has(idOf(p))) : [];
  // The first time, what is there is what one knows.
  const first = marks && !marks.doors && all.length > 0;
  useEffect(() => {
    if (first) set({ doors: all });
  }, [first]); // eslint-disable-line react-hooks/exhaustive-deps
  const [v, setV] = useState("");
  const n = Number(v);
  const ok = /^\d+$/.test(v) && n > 0 && n < 65_536;
  const taken = new Map(ports.map((p) => [p.port, p]));
  const who = ok ? taken.get(n) : undefined;
  let next = n;
  while (ok && taken.has(next) && next < 65_535) next++;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (who) box.current?.querySelector(`[data-port="${n}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [who, n]);
  return (
    <div ref={box}>
      <div className="mb-9 flex flex-wrap items-center gap-x-6 gap-y-3">
        <label className="flex items-center gap-3 text-[15px] text-ivory-300">
          {t("tower.port.ask")}
          <input className="field num w-28" inputMode="numeric" maxLength={5} placeholder="8080" value={v} onChange={(e) => setV(e.target.value.trim())} />
        </label>
        <p className="voice text-[18px]" role="status">
          {ok && (who ? <span className="text-ember-400">{t("tower.port.taken", { who: who.who ?? t("server.n.system"), n: next })}</span> : <span className="text-ivory-50">{t("tower.port.free")}</span>)}
        </p>
      </div>
      {fresh.length > 0 && (
        <section className="paper mb-9 flex flex-wrap items-center gap-x-8 gap-y-3 px-6 py-4">
          <p className="min-w-0 flex-1 basis-72 text-[15px] text-ivory-100">
            <strong>{t(fresh.length > 1 ? "eng.gate.freshN" : "eng.gate.fresh1", { n: fresh.length })}</strong> {fresh.slice(0, 5).map((p) => `${p.port} (${p.who ?? t("server.n.system")})`).join(", ")}
            {fresh.length > 5 && "…"}
          </p>
          <button className="pill-red" onClick={() => set({ doors: all })}>
            {t("eng.gate.known")}
          </button>
        </section>
      )}
      {!ports.length && <p className="voice text-lg text-ivory-300">{t("eng.gate.empty")}</p>}
      <div className="e-castle">
        {REACH.map((r, deep) => {
          const list = ports.filter((p) => p.reach === r);
          if (!list.length) return null;
          const [title, lead] = REACH_T[r];
          return (
            <section key={r} className="e-wall night" data-reach={r} style={{ "--deep": deep } as CSSProperties}>
              <header>
                <h2 className="title text-[19px] text-ivory-50">
                  {t(title)} <span className="num font-normal text-ivory-400">{list.length}</span>
                </h2>
                <p className="mt-1 text-[13.5px] leading-snug text-ivory-300">{t(lead)}</p>
              </header>
              <ul>
                {list.map((p) => (
                  <Gate key={`${p.proto}${p.port}${p.reach}`} p={p} fresh={!!known && !known.has(idOf(p))} aimed={ok && p.port === n} dim={ok && p.port !== n} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** One door. A press opens what is behind it. */
const Gate = memo(function Gate({ p, fresh, aimed, dim }: { p: ListeningPort; fresh: boolean; aimed: boolean; dim: boolean }) {
  const t = useT();
  const [, go] = useLocation();
  const web = p.proto === "tcp" && p.reach !== "docker" && p.reach !== "local";
  const href = `http://${location.hostname}:${p.port}`;
  const entries = (): MenuEntry[] => [
    web && { label: t("eng.gate.visit"), icon: "external", run: () => void window.open(href, "_blank", "noopener") },
    p.container && p.who && { label: t("eng.gate.container", { name: p.who }), icon: "box", run: () => go(`/server/containers?c=${encodeURIComponent(p.who!)}`) },
    { label: t("eng.gate.copy"), icon: "link", run: () => void copyText(`${location.hostname}:${p.port}`, t("eng.net.copied")) },
  ];
  const props = useMenu(entries, `${p.port} ${p.who ?? ""}`);
  const who = p.who ?? t("server.n.system");
  return (
    <li>
      <button type="button" className="e-gate" data-reach={p.reach} data-port={p.port} data-aimed={aimed || undefined} data-dim={dim || undefined} {...props} title={who} onClick={(e) => props.onContextMenu(e)}>
        <svg viewBox="0 0 84 96" aria-hidden="true">
          <path d="M4 96V40C4 16 20 4 42 4S80 16 80 40V96Z" fill="#6e6a70" stroke="#0c0b0d" strokeWidth="2.500" />
          <path d="M4 58H14M4 76H14M70 58H80M70 76H80M9 34 17 38M75 34 67 38M22 15 27 23M62 15 57 23M42 4V13" stroke="#17161a" strokeWidth="1.600" />
          <path d="M13 96V42C13 23 25 13 42 13S71 23 71 42V96Z" fill={p.reach === "all" ? "#f6b75c" : p.reach === "lan" ? "#8a6030" : "#121114"} stroke="#0c0b0d" strokeWidth="2" />
          <g className="e-gate-leaf">
            <path d="M13 96V42C13 23 25 13 42 13S71 23 71 42V96Z" fill={p.reach === "all" ? "#5d3a1c" : p.reach === "lan" ? "#4c3522" : "#3a3338"} stroke="#0c0b0d" strokeWidth="2" />
            <path d="M27 18V96M42 13V96M57 18V96" stroke="#17120e" strokeWidth="1.400" />
            <path d="M13 46H71M13 84H71" stroke={p.reach === "all" || p.reach === "lan" ? BRASS.mid : IRON.lit} strokeWidth="4" />
            <circle cx="62" cy="68" r="3.200" fill={BRASS.lit} stroke="#0c0b0d" />
          </g>
          {(p.reach === "docker" || p.reach === "local") && <path d="M22 17V96M32 14V96M42 13V96M52 14V96M62 17V96M13 40H71M13 60H71M13 80H71" stroke="#0c0b0d" strokeWidth="4.600" />}
          {(p.reach === "docker" || p.reach === "local") && <path d="M22 17V96M32 14V96M42 13V96M52 14V96M62 17V96M13 40H71M13 60H71M13 80H71" stroke="#8b888f" strokeWidth="1.800" />}
        </svg>
        <span className="e-gate-no figure">{p.port}</span>
        <span className="e-gate-who">
          {p.who && <Logo kind="app" name={p.who} hint={p.who} size={18} />}
          <span className="truncate">
            {who}
            {p.proto === "udp" && " udp"}
          </span>
        </span>
        {fresh && <span className="e-gate-new">{t("eng.gate.new")}</span>}
      </button>
    </li>
  );
});

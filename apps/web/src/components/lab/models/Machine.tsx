import type { LabHostState } from "@nocturne/shared";
import { useT, type MessageKey } from "../../../i18n";
import { api } from "../../../lib/api";
import { bytes } from "../../server/admin";
import { SectionTitle } from "../../ui";
import { useAct } from "./api";

const TINT = { lab: "bg-crimson-500", ollama: "bg-ivory-200", other: "bg-ember-400" } as const;

/** Who holds the card's memory, and giving it back. */
export function Machine({ host, admin }: { host: LabHostState; admin: boolean }) {
  const t = useT();
  const free = useAct((_: void) => api("/api/lab/unload", { body: {} }));
  const g = host.gpu;
  const onCpu = !!g && host.ollama.loaded.some((m) => m.gpu === 0 && m.size > 0);
  const known = g?.by.reduce((s, p) => s + p.used, 0) ?? 0;
  const rest = g ? Math.max(0, g.used - known) : 0;
  const parts = g ? [...g.by.map((p) => ({ ...p, label: p.kind === "other" ? p.name : t(`lab.g.${p.kind}` as MessageKey) })), ...(rest > 5e7 ? [{ kind: "other" as const, used: rest, name: "", label: t("lab.g.system") }] : [])] : [];
  return (
    <section>
      <SectionTitle>{t("lab.g.title")}</SectionTitle>
      {!g ? (
        <p className="text-[14.5px] text-ivory-400">{t("lab.m.noGpu")}</p>
      ) : (
        <>
          <p className="num flex items-baseline justify-between gap-3 text-[14.5px] text-ivory-200">
            <span>{g.name.replace(/^NVIDIA (GeForce )?/, "")}</span>
            <span>
              {g.temp} °C, {Math.round(g.busy * 100)} %
            </span>
          </p>
          <div className="mt-2.5 flex h-3.5 overflow-hidden rounded-sm border border-ivory-600/60 text-ivory-600">
            {parts.map((p, i) => (
              <span key={i} className={`h-full border-r border-ink-950 ${TINT[p.kind]}`} style={{ width: `${(p.used / g.total) * 100}%` }} title={p.label} />
            ))}
            <span className="hatch h-full flex-1" />
          </div>
          <ul className="num mt-2.5 grid gap-1 text-[13.5px] text-ivory-300">
            {parts.map((p, i) => (
              <li key={i} className="flex items-center gap-2.5">
                <span className={`size-2.5 rounded-[2px] ${TINT[p.kind]}`} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{p.label}</span>
                {bytes(p.used)}
              </li>
            ))}
            <li className="flex items-center gap-2.5 text-ivory-400">
              <span className="hatch size-2.5 rounded-[2px] border border-ivory-600" aria-hidden="true" />
              <span className="flex-1">{t("lab.g.free")}</span>
              {bytes(g.total - g.used)}
            </li>
          </ul>
        </>
      )}
      {host.ollama.loaded.length > 0 && (
        <div className="mt-4">
          <p className="text-[13.5px] leading-relaxed text-ivory-300">{t("lab.g.kept", { names: host.ollama.loaded.map((m) => m.name.replace(/:latest$/, "")).join(", ") })}</p>
          <button className="pill-line mt-2" disabled={!admin || free.isPending} onClick={() => free.mutate()}>
            {t("lab.g.unload")}
          </button>
        </div>
      )}
      {onCpu && (
        <p className="mt-4 border-l-2 border-ember-400 pl-3.5 text-[13.5px] leading-relaxed text-ivory-200">
          {t("lab.g.onCpu")} <code className="break-words font-mono text-[12px] text-ivory-50">sudo systemctl restart ollama</code>
        </p>
      )}
      {host.eco && <p className="mt-4 border-l-2 border-ember-400 pl-3.5 text-[13.5px] leading-relaxed text-ivory-200">{t("lab.g.eco")}</p>}
    </section>
  );
}

import { useState } from "react";
import { useLocation, useSearch } from "wouter";
import { Data } from "../components/lab/models/Data";
import { useHost } from "../components/lab/models/api";
import { RunList, RunView } from "../components/lab/models/Runs";
import { Setup, TrainForm } from "../components/lab/models/Train";
import { AdminBar, bytes, useAdmin } from "../components/server/admin";
import { LoadError, PageHeader, SectionTitle, Skeleton, Tabs } from "../components/ui";
import { useT, type MessageKey } from "../i18n";
import { ApiError } from "../lib/api";

export function ModelsPage() {
  const t = useT();
  const view = new URLSearchParams(useSearch()).get("v") === "donnees" ? "donnees" : "entrainer";
  const [, go] = useLocation();
  const show = (v: string) => go(v === "donnees" ? "/models?v=donnees" : "/models");
  return (
    <>
      <PageHeader title={t("nav.models")} lead={t("lab.m.lead")} />
      <Tabs
        label={t("nav.models")}
        value={view}
        options={[
          ["entrainer", t("lab.m.tab.train")],
          ["donnees", t("lab.m.tab.data")],
        ]}
        onChange={show}
      />
      {view === "donnees" ? <Data /> : <Train onData={() => show("donnees")} />}
    </>
  );
}

function Train({ onData }: { onData: () => void }) {
  const t = useT();
  const host = useHost();
  const admin = useAdmin();
  const [picked, setPicked] = useState("");
  if (host.isLoading) return <Skeleton className="h-72" />;
  const h = host.data;
  if (!h)
    return (
      <>
        {host.error instanceof ApiError && (host.error.body as { noAgent?: boolean } | null)?.noAgent ? <p className="max-w-[60ch] text-[15px] leading-relaxed text-ivory-300">{t("lab.m.noAgent")}</p> : <LoadError onRetry={() => void host.refetch()} />}
        <Truth />
      </>
    );
  const run = h.runs.find((r) => r.id === picked) ?? h.runs.find((r) => r.id === h.job?.id) ?? h.runs[0];
  return (
    <>
      <AdminBar />
      <div className="grid gap-14">
        {!h.env.ready && <Setup host={h} admin={admin.open} />}
        {run && (
          <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
            <RunView key={run.id} run={run} host={h} admin={admin.open} />
            <aside className="min-w-0">
              <RunList runs={h.runs} host={h} selected={run.id} onSelect={setPicked} />
              <p className="num mt-5 text-[13px] leading-relaxed text-ivory-400">
                {h.gpu ? t("lab.m.gpu", { name: h.gpu.name.replace(/^NVIDIA (GeForce )?/, ""), used: bytes(h.gpu.used), total: bytes(h.gpu.total), temp: h.gpu.temp }) : t("lab.m.noGpu")}
              </p>
            </aside>
          </div>
        )}
        {h.env.ready && <TrainForm host={h} admin={admin.open} onStarted={setPicked} onData={onData} />}
        <Truth />
      </div>
    </>
  );
}

/** What to expect from it, said plainly. */
function Truth() {
  const t = useT();
  return (
    <section className="grid gap-x-14 gap-y-8 border-t border-ivory-100/[.09] pt-10 lg:grid-cols-2">
      {(["can", "cannot"] as const).map((k) => (
        <div key={k}>
          <SectionTitle>{t(`lab.m.${k}` as MessageKey)}</SectionTitle>
          <ul className="grid gap-3">
            {[1, 2, 3].map((i) => (
              <li key={i} className={`max-w-[56ch] border-l-2 pl-4 text-[15px] leading-relaxed text-ivory-200 ${k === "can" ? "border-ivory-300" : "border-ink-600"}`}>
                {t(`lab.m.${k}.${i}` as MessageKey)}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="max-w-[70ch] text-[15px] leading-relaxed text-ivory-300 lg:col-span-2">{t("lab.m.how")}</p>
    </section>
  );
}

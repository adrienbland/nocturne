import { useState } from "react";
import { useLocation, useSearch } from "wouter";
import { Atelier } from "../components/lab/models/Atelier";
import { Bench } from "../components/lab/models/Bench";
import { Data } from "../components/lab/models/Data";
import { Ideas } from "../components/lab/models/Ideas";
import { Jobs } from "../components/lab/models/Jobs";
import { Learn } from "../components/lab/models/Learn";
import { SmallModels } from "../components/lab/models/Small";
import { Sources } from "../components/lab/models/Sources";
import type { Order } from "../components/lab/models/api";
import { PageHeader, Tabs } from "../components/ui";
import { useT } from "../i18n";

const VIEWS = ["idees", "atelier", "petits", "donnees", "branchements", "essai", "comprendre"] as const;
type View = (typeof VIEWS)[number];

export function ModelsPage() {
  const t = useT();
  const query = new URLSearchParams(useSearch());
  const view = VIEWS.find((v) => v === query.get("v")) ?? "idees";
  const [, go] = useLocation();
  const [set, setSet] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const show = (v: View, id = "") => {
    go(v === "idees" ? "/models" : `/models?v=${v}${id && `&id=${id}`}`);
    if (id || v !== view) window.scrollTo({ top: 0 });
  };
  return (
    <>
      <PageHeader title={t("nav.models")} lead={t("lab.m.lead")} />
      <Tabs
        label={t("nav.models")}
        value={view}
        options={[
          ["idees", t("md.tab.ideas")],
          ["atelier", t("lab.m.tab.train")],
          ["petits", t("md.tab.small")],
          ["donnees", t("lab.m.tab.data")],
          ["branchements", t("lab.m.tab.jobs")],
          ["essai", t("lab.m.tab.bench")],
          ["comprendre", t("md.tab.learn")],
        ]}
        onChange={(v) => show(v)}
      />
      {view === "idees" && <Ideas onOrder={(o) => (setOrder(o), show("atelier"))} onSmall={(id) => show("petits", id)} onWrite={(id) => (setSet(id), show("donnees"))} onRun={() => show("atelier")} />}
      {view === "atelier" && <Atelier order={order} onOrdered={() => setOrder(null)} onIdeas={() => show("idees")} onData={() => show("donnees")} onPlug={() => show("branchements")} />}
      {view === "petits" && <SmallModels asked={query.get("id") ?? ""} onAsk={(id) => show("petits", id)} onIdeas={() => show("idees")} />}
      {view === "donnees" && (
        <>
          <Sources onMade={setSet} />
          <Data asked={set} />
        </>
      )}
      {view === "branchements" && <Jobs onTrain={() => show("idees")} />}
      {view === "essai" && <Bench />}
      {view === "comprendre" && <Learn />}
    </>
  );
}

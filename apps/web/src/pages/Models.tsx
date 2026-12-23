import { useState } from "react";
import { useLocation, useSearch } from "wouter";
import { Atelier } from "../components/lab/models/Atelier";
import { Bench } from "../components/lab/models/Bench";
import { Data } from "../components/lab/models/Data";
import { Jobs } from "../components/lab/models/Jobs";
import { Sources } from "../components/lab/models/Sources";
import { PageHeader, Tabs } from "../components/ui";
import { useT } from "../i18n";

const VIEWS = ["atelier", "donnees", "branchements", "essai"] as const;
type View = (typeof VIEWS)[number];

export function ModelsPage() {
  const t = useT();
  const asked = new URLSearchParams(useSearch()).get("v");
  const view = VIEWS.find((v) => v === asked) ?? "atelier";
  const [, go] = useLocation();
  const [set, setSet] = useState("");
  const show = (v: View) => go(v === "atelier" ? "/models" : `/models?v=${v}`);
  return (
    <>
      <PageHeader title={t("nav.models")} lead={t("lab.m.lead")} />
      <Tabs
        label={t("nav.models")}
        value={view}
        options={[
          ["atelier", t("lab.m.tab.train")],
          ["donnees", t("lab.m.tab.data")],
          ["branchements", t("lab.m.tab.jobs")],
          ["essai", t("lab.m.tab.bench")],
        ]}
        onChange={show}
      />
      {view === "atelier" && <Atelier onData={() => show("donnees")} onPlug={() => show("branchements")} />}
      {view === "donnees" && (
        <>
          <Sources onMade={setSet} />
          <Data asked={set} />
        </>
      )}
      {view === "branchements" && <Jobs onTrain={() => show("atelier")} />}
      {view === "essai" && <Bench />}
    </>
  );
}

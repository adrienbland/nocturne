import { useT } from "../../i18n";
import { PageHeader, SectionTitle } from "../ui";
import { useBrains } from "./api";
import { BrainList } from "./Brains";
import "./lab.css";
import { LightTable } from "./LightTable";
import { Orrery } from "./Orrery";
import { Ticket } from "./Ticket";
import { useW } from "./words";

export function Gallery() {
  const { w } = useW();
  const t = useT();
  const brains = useBrains();
  return (
    <>
      <PageHeader title={t("nav.simulations")} lead={t("lab.simLead")} />
      <Orrery />
      <Ticket />
      <section className="mt-16">
        <SectionTitle>{w("systems.title")}</SectionTitle>
        <p className="voice -mt-2 mb-6 max-w-[62ch] text-[clamp(1rem,1.4vw,1.15rem)] text-ivory-300">{w("systems.lead")}</p>
        <LightTable />
      </section>
      <section className="mt-16">
        <SectionTitle>{t("lab.saved")}</SectionTitle>
        <BrainList brains={brains.data} loading={brains.isLoading} error={brains.isError} onRetry={() => void brains.refetch()} />
      </section>
    </>
  );
}

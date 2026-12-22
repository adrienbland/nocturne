import { PageHeader } from "../components/ui";
import { useT } from "../i18n";

export function SimulationsPage() {
  const t = useT();
  return <PageHeader title={t("nav.simulations")} lead={t("lab.soon")} />;
}

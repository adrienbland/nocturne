import { PageHeader } from "../components/ui";
import { useT } from "../i18n";

export function ModelsPage() {
  const t = useT();
  return <PageHeader title={t("nav.models")} lead={t("lab.soon")} />;
}

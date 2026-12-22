import { PageHeader } from "../components/ui";
import { useT } from "../i18n";

export function JournalPage() {
  const t = useT();
  return <PageHeader title={t("nav.journal")} lead={t("forge.soon")} />;
}

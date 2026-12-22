import { PageHeader } from "../components/ui";
import { useT } from "../i18n";

export function ProjectsPage() {
  const t = useT();
  return <PageHeader title={t("nav.projects")} lead={t("forge.soon")} />;
}

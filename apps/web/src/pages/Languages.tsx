import { PageHeader } from "../components/ui";
import { useT } from "../i18n";

export function LanguagesPage() {
  const t = useT();
  return <PageHeader title={t("nav.languages")} lead={t("learn.soon")} />;
}

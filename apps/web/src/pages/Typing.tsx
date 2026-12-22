import { PageHeader } from "../components/ui";
import { useT } from "../i18n";

export function TypingPage() {
  const t = useT();
  return <PageHeader title={t("nav.typing")} lead={t("learn.soon")} />;
}

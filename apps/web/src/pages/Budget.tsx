import { PageHeader } from "../components/ui";
import { useT } from "../i18n";

export function BudgetPage() {
  const t = useT();
  return <PageHeader title={t("space.money")} lead={t("budget.soon")} />;
}

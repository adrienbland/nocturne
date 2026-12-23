import { useT } from "../i18n";

export function RelicsPage() {
  const t = useT();
  return <h1 className="display">{t("nav.relics")}</h1>;
}

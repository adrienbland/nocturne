import { useT } from "../i18n";

export function SanctuaryPage() {
  const t = useT();
  return <h1 className="display">{t("nav.sanctuary")}</h1>;
}

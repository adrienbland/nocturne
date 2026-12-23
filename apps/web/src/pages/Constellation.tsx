import { useT } from "../i18n";

export function ConstellationPage() {
  const t = useT();
  return <h1 className="display">{t("nav.constellation")}</h1>;
}

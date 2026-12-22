import { useT } from "../../i18n";

export function ContainersView() {
  const t = useT();
  return <p className="text-ivory-400">{t("server.soon")}</p>;
}

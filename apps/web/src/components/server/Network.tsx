import { useT } from "../../i18n";

export function NetworkView() {
  const t = useT();
  return <p className="text-ivory-400">{t("server.soon")}</p>;
}

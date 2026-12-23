import { Link } from "wouter";
import { useT } from "../../../i18n";
import { usePrefs } from "../../../lib/prefs";
import { useReliquary } from "./queries";
import { RelicArt } from "./RelicArt";
import { tale } from "./tales";

/**
 * Up to three relics worn, to stand next to the rank. Draws nothing until one is found; then an empty
 * hook says where to choose. Mounted by the page of the character:
 *   <WornRelics className="mt-5" />
 */
export function WornRelics({ className = "", size = "size-16" }: { className?: string; size?: string }) {
  const t = useT();
  const { lang } = usePrefs();
  const { data } = useReliquary();
  const worn = data?.relics.filter((r) => r.worn).sort((a, b) => a.worn! - b.worn!) ?? [];
  if (!data?.relics.some((r) => r.foundAt)) return null;
  if (!worn.length)
    return (
      <Link href="/relics" className={`link inline-block ${className}`}>
        {t("relics.wearHint")}
      </Link>
    );
  return (
    <ul className={`flex flex-wrap items-end gap-3 ${className}`} aria-label={t("relics.wornLabel")}>
      {worn.map((r) => (
        <li key={r.id}>
          <Link href={`/relics#${r.id}`} aria-label={tale(r.id, lang).name} title={tale(r.id, lang).name} className="worn-relic block">
            <RelicArt id={r.id} className={size} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

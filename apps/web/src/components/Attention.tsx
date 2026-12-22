import { Link } from "wouter";
import { useT } from "../i18n";
import { useBadges } from "../lib/badges";
import { splitTitle } from "../lib/titles";
import { SectionTitle } from "./ui";

const EDGE = { alert: "bg-loss-500", new: "bg-crimson-500", warn: "bg-ember-400" } as const;

/** Home: everything that has a dot somewhere, in one list (late first, then new, then missing). */
export function AttentionList({ max = 4 }: { max?: number }) {
  const t = useT();
  const { items } = useBadges(t as never);
  return (
    <section aria-labelledby="h-attention">
      <SectionTitle>
        <span id="h-attention" className="inline-flex items-baseline gap-2.5">
          {t("home.now")}
          {items.length > 0 && <span className="figure text-lg text-crimson-400">{items.length}</span>}
        </span>
      </SectionTitle>
      {!items.length ? (
        <p className="voice text-lg text-ivory-300">{t("home.nothingNow")}</p>
      ) : (
        <ul className="-mt-1">
          {items.slice(0, max).map((i) => {
            // "En retard : Livrable 3 — …": the reason first, then the thing itself.
            const [, why, what] = /^([^:]{3,24}?)\s*:\s*(.+)$/u.exec(i.label) ?? [null, null, i.label];
            const [title, where] = splitTitle(what ?? "");
            return (
              <li key={i.key} className="row">
                <Link href={i.href} className="group flex min-h-12 items-center gap-4 py-2.5">
                  <span className={`w-[3px] shrink-0 origin-center self-stretch rounded-full transition-transform duration-200 ease-night group-hover:scale-y-110 ${EDGE[i.tone]}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1 text-[15.5px] leading-snug text-ivory-100 [overflow-wrap:anywhere] group-hover:text-white">
                    {title}
                    {where && <span className="block text-[13px] text-ivory-400">{where}</span>}
                  </span>
                  {why && <span className={`shrink-0 text-[13px] ${i.tone === "alert" ? "text-loss-500" : "text-ivory-400"}`}>{why}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > max && <p className="mt-2 text-[13px] text-ivory-400">{t("home.moreItems", { n: items.length - max })}</p>}
    </section>
  );
}

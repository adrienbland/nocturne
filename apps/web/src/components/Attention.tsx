import { Link } from "wouter";
import { useT } from "../i18n";
import { useBadges } from "../lib/badges";
import { Dot } from "./Dot";

/** Home: everything that has a dot somewhere, in one list (late first, then new, then missing). */
export function AttentionList() {
  const t = useT();
  const { items } = useBadges(t as never);
  if (!items.length) return null;
  return (
    <section aria-labelledby="h-attention">
      <h2 id="h-attention" className="title mb-3 flex items-center gap-2.5 text-[17px] text-ivory-100">
        {t("badge.title")}
        <span className="num text-sm text-ivory-500">{items.length}</span>
      </h2>
      <ul className="flex flex-wrap gap-2">
        {items.slice(0, 10).map((i) => (
          <li key={i.key}>
            <Link
              href={i.href}
              className="flex items-center gap-2.5 rounded-full border border-ink-700 bg-ink-900/80 px-3.5 py-2 text-sm text-ivory-200 transition-colors hover:border-ink-600 hover:text-white"
            >
              <Dot badge={{ tone: i.tone, hint: i.label }} count={false} />
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

import { Link } from "wouter";
import { Icon } from "../components/Icon";
import { Radar } from "../components/Radar";
import { PageHeader, Skeleton } from "../components/ui";
import { useT } from "../i18n";
import { SPACES } from "../components/nav";
import { Dot } from "../components/Dot";
import { useBadges } from "../lib/badges";
import { useRpg } from "../lib/queries";

export function ListSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12" />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ More (mobile) */
export function MorePage() {
  const t = useT();
  const rpg = useRpg();
  const { nav } = useBadges(t as never);
  const p = rpg.data;
  return (
    <>
      <PageHeader title={t("nav.more")} />
      <div className="space-y-10">
        {SPACES.filter((g) => !["today", "school", "money", "server"].includes(g.id)).map((g) => (
          <section key={g.id}>
            <h2 className="title mb-2 flex items-center gap-3 text-[1.6rem]">
              <Icon name={g.icon} className="size-6 text-crimson-400" />
              {t(g.label)}
            </h2>
            <ul>
              {g.items.map((n) => (
                <li key={n.path} className="row">
                  <Link href={n.path} className="flex min-h-[3.75rem] items-center gap-4 py-2 transition-colors active:bg-ivory-100/[.05]">
                    <span className="grid w-9 shrink-0 place-items-center text-ivory-300">
                      {n.path === "/grimoire" && p ? <Radar stats={p.stats} labels={false} className="size-9" /> : <Icon name={n.icon} className="size-[22px]" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] text-ivory-50">{t(n.label)}</span>
                      {n.path === "/grimoire" && p && (
                        <span className="block text-[13px] text-ivory-400">
                          {t("home.level", { n: p.level })}, {t(`rank.${p.rank}`)}
                        </span>
                      )}
                    </span>
                    <Dot badge={nav[n.path]} />
                    <Icon name="next" className="size-4 text-ivory-600" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <Link href="/settings" className="panel flex min-h-16 items-center gap-4 px-4 text-[17px] text-ivory-50">
          <Icon name="settings" className="size-[22px] text-ivory-300" />
          <span className="flex-1">{t("nav.settings")}</span>
          <Icon name="next" className="size-4 text-ivory-600" />
        </Link>
      </div>
    </>
  );
}

import { Link } from "wouter";
import { useT } from "../../../i18n";
import { useBadges } from "../../../lib/badges";
import { usePrefs } from "../../../lib/prefs";
import { useRpg } from "../../../lib/queries";
import { Dot } from "../../Dot";
import { Icon } from "../../Icon";
import { SPACES } from "../../nav";
import { PageHeader } from "../../ui";
import { Drawing } from "../Drawing";
import { drawDesk } from "../keeper/desk";
import { plan } from "./plan";
import "./plan.css";

/** What is seen of each room, in the units of the plan. The tabs under the page already hold the others. */
const VIEW: Record<string, readonly [number, number, number, number]> = {
  forge: [0, -250, 540, 250],
  lab: [0, -590, 540, 260],
  rpg: [576, 60, 640, 270],
};
const DESK = [560, 150, 740, 300] as const;

/** The "More" page of the phone: the rooms that have no tab, each with its doors, then the keeper's table. */
export function More() {
  const t = useT();
  const { nav } = useBadges(t as never);
  const p = useRpg().data;
  const prefs = usePrefs();
  return (
    <>
      <PageHeader title={t("nav.more")} />
      <div className="mx-auto max-w-3xl space-y-7">
        {SPACES.filter((g) => VIEW[g.id]).map((g) => (
          <section key={g.id} className="more-room" aria-labelledby={`more-${g.id}`}>
            <Link href={g.items[0]!.path} tabIndex={-1} aria-hidden="true" className="more-view">
              <Drawing id={`more-${g.id}`} box={VIEW[g.id]!} draw={plan} />
            </Link>
            <h2 id={`more-${g.id}`} className="more-name">
              <span className="display text-[1.65rem] !leading-none">{t(g.label)}</span>
              {g.id === "rpg" && p && (
                <span className="text-[14px] text-ivory-200">
                  {t("home.level", { n: p.level })}, {t(`rank.${p.rank}`)}
                </span>
              )}
            </h2>
            <ul className="plan-doors px-3 pb-5 pt-4">
              {g.items.map((n) => (
                <li key={n.path}>
                  <Link href={n.path}>
                    <span className="plan-leaf">
                      <Icon name={n.icon} className="size-6" />
                      <Dot badge={nav[n.path]} />
                    </span>
                    <span>{t(n.label)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <Link href="/settings" className="more-room block">
          <span className="more-view">
            <Drawing id={`more-desk-${prefs.lang}${prefs.life}${prefs.sound}${prefs.focusMinutes}`} box={DESK} draw={(g) => drawDesk(g, { theme: prefs.theme, lang: prefs.lang, minutes: Math.min(50, prefs.focusMinutes), life: prefs.life, sound: prefs.sound, notify: prefs.notify, locked: true, keys: 3 })} />
          </span>
          <span className="more-name pb-4">
            <span className="display text-[1.65rem] !leading-none">{t("nav.settings")}</span>
            <Icon name="next" className="ml-auto size-5 text-ivory-300" />
          </span>
        </Link>
      </div>
    </>
  );
}

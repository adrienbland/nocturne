import type { BossFight, XpChange } from "@nocturne/shared";
import { lazy, Suspense, useLayoutEffect, useRef, type RefObject } from "react";
import { Link } from "wouter";
import { useT } from "../i18n";
import { fmtShortDate } from "../lib/date";
import { actions, useAction } from "../lib/queries";
import { useMenu } from "./ContextMenu";
import { useItemMenus } from "./ItemMenus";
import { life } from "./realm/alive";
import { center, tell } from "./realm/moments";
import type { ArenaHandle } from "./realm/spells/bosses/Arena";
import { aimAt } from "./realm/spells/place";
import { StatGlyph } from "./StatGlyph";
import { WaxSeal } from "./WaxSeal";

const Face = lazy(() => import("./hall/arena/Face"));

export const share = (b: BossFight) => (b.maxHp ? b.currentHp / b.maxHp : 0);

/** HP bar split into one segment per step, so you see exactly which blow is next. What burns is laid over it. */
export function HpBar({ boss, big, bar, ghost }: { boss: BossFight; big: boolean; bar: RefObject<HTMLDivElement | null>; ghost: RefObject<HTMLSpanElement | null> }) {
  return (
    <div ref={bar} className={`relative flex gap-[3px] ${big ? "h-4" : "h-3"}`} role="meter" aria-label={boss.title} aria-valuemin={0} aria-valuemax={boss.maxHp} aria-valuenow={boss.currentHp}>
      {boss.subtasks.length === 0 ? (
        <span className="flex-1 rounded-[2px] bg-crimson-500" />
      ) : (
        [...boss.subtasks]
          .sort((a, b) => Number(a.done) - Number(b.done))
          .map((s, i, all) => (
            <span key={i} title={s.title} className={`relative overflow-hidden ${i === 0 ? "rounded-l-[3px]" : ""} ${i === all.length - 1 ? "rounded-r-[3px]" : ""} ${s.done ? "text-ink-600" : "bg-crimson-500 shadow-[inset_0_1px_0_rgb(255_255_255/.25)]"}`} style={{ flexGrow: s.damage }}>
              {s.done && <span className="hatch absolute inset-0" />}
            </span>
          ))
      )}
      <span ref={ghost} className="absolute inset-y-0 hidden bg-crimson-500 shadow-[inset_0_1px_0_rgb(255_255_255/.25)]" aria-hidden="true" />
    </div>
  );
}

/**
 * What a blow looks like. The figures and the steps are true at once; the beast, and the piece of
 * the bar it burns, catch up with them.
 */
export function useFight(boss: BossFight) {
  const arena = useRef<ArenaHandle>(null);
  const bar = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLSpanElement>(null);
  const hp = share(boss);
  const before = useRef({ id: boss.id, hp });
  const spell = useRef(0);

  /** The piece of bar still to burn: from what is left now to `right`. */
  const burn = (left: number, right: number, f: number) => {
    const g = ghost.current;
    if (!g) return;
    g.style.display = f >= 1 ? "none" : "block";
    g.style.left = `${left * 100}%`;
    g.style.width = `${(right - left) * (1 - f) * 100}%`;
  };
  const edge = (left: number, right: number) => (f: number) => {
    const r = bar.current?.getBoundingClientRect();
    // Scrolled under the top bar, it burns out of sight.
    const roof = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
    return r?.width && r.top > roof ? { x: r.left + r.width * (left + (right - left) * (1 - f)), y: r.top, h: r.height, left: r.left } : null;
  };

  useLayoutEffect(() => {
    const was = before.current;
    before.current = { id: boss.id, hp };
    if (was.id !== boss.id || hp >= was.hp) return;
    tell({ kind: "blow", boss: boss.title, hp, at: bar.current ? center(bar.current) : undefined });
    if (hp <= 0 || life() < 1) return;
    burn(hp, was.hp, 0);
    const flown = performance.now() - spell.current < 1500;
    if (arena.current?.sees()) void arena.current.blow({ from: was.hp, to: hp, spell: flown, edge: edge(hp, was.hp), burnt: (f) => burn(hp, was.hp, f) });
    else {
      // No beast here (the home page, or scrolled away): the bar burns by itself when the spell lands.
      const start = performance.now() + (flown ? 800 : 60);
      let on = true;
      const step = () => {
        if (!on) return;
        const f = Math.max(0, (performance.now() - start) / 520);
        burn(hp, was.hp, f);
        if (f < 1 && ghost.current) requestAnimationFrame(step);
      };
      step();
      void import("./realm/spells/bosses/breath").then((m) =>
        setTimeout(() => on && m.burnEdge("fire", () => (on && performance.now() < start + 520 ? edge(hp, was.hp)(Math.max(0, (performance.now() - start) / 520)) : null)), Math.max(0, start - performance.now())),
      );
      // Another blow, or another page: this fire is out.
      return () => void (on = false);
    }
  }, [boss.id, hp]);

  return {
    arena,
    bar,
    ghost,
    /** Before the seal speaks: its spell goes to the beast, or to the bar. */
    aim: () => {
      spell.current = performance.now();
      aimAt(() => arena.current?.hurt() ?? edge(0, hp)(0));
    },
    slay: async () => {
      const h = before.current.hp;
      burn(0, h, 0);
      await arena.current?.slay({ from: h, spell: performance.now() - spell.current < 1500, burnt: (f) => burn(0, h, f) });
    },
  };
}

export function Steps({ boss, list, onHit, busy, brief }: { boss: BossFight; list: BossFight["subtasks"]; onHit: (id: string, done: boolean) => void; busy: boolean; brief?: boolean }) {
  return (
    <ul>
      {list.map((s) => (
        <li key={s.id} className={`flex min-h-11 items-center gap-3 ${brief ? "max-md:[&:nth-child(n+2)]:hidden" : ""}`}>
          <WaxSeal size="sm" stat={boss.stat} checked={s.done} onToggle={() => onHit(s.id, s.done)} disabled={busy} label={s.title} />
          <span className={`min-w-0 flex-1 text-[15px] leading-snug [overflow-wrap:anywhere] ${s.done ? "text-ivory-500 line-through decoration-crimson-700 decoration-2" : "text-ivory-100"}`}>{s.title}</span>
          <span className="num text-[13px] text-ivory-500">−{s.damage}</span>
        </li>
      ))}
    </ul>
  );
}

/** The next blows of a boss on another page than its own: its head, its bar, its three next steps (one on a phone). The whole fight is in hall/arena. */
export function BossCard({ boss }: { boss: BossFight }) {
  const t = useT();
  const fight = useFight(boss);
  const hit = useAction((step: string) => actions.toggleSubtask(boss.id, step) as Promise<{ rpg: XpChange | null; defeated?: boolean }>);
  const next = boss.subtasks.filter((s) => !s.done);
  const menus = useItemMenus();
  const menu = useMenu(() => menus.boss(boss), boss.title);
  const hp = share(boss);
  return (
    <article {...menu} className={`panel p-4 sm:p-5 ${boss.enraged ? "!shadow-[inset_0_2px_0_#D7263D,inset_0_0_0_1px_rgb(215_38_61/.25)]" : ""}`}>
      <div className="flex items-center gap-4">
        <Link href={`/bosses#${boss.id}`} aria-label={t("bosses.open", { name: boss.title })} className="boss-face" data-rage={boss.enraged || undefined}>
          <Suspense fallback={null}>
            <Face boss={boss} hp={hp} />
          </Suspense>
        </Link>
        <div className="min-w-0 flex-1">
          <h3 aria-label={boss.title} className={`display text-[1.35rem] !leading-[1.04] [overflow-wrap:anywhere] ${boss.enraged ? "text-crimson-400" : "text-ivory-50"}`}>
            <CutName title={boss.title} hp={hp} />
          </h3>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ivory-400">
            <span className="inline-flex items-center gap-1.5 text-ivory-200">
              <StatGlyph stat={boss.stat} className="size-3.5" />
              <span className="num">{t("bosses.hp", { hp: boss.currentHp, max: boss.maxHp })}</span>
            </span>
            {boss.dueAt && <span>{fmtShortDate(boss.dueAt)}</span>}
            {boss.enraged && (
              <span title={t("bosses.enragedHint")} className="font-semibold text-crimson-400">
                {t("bosses.enraged")}
              </span>
            )}
          </p>
        </div>
      </div>
      <div className="mb-[1.35rem] mt-4">
        <HpBar boss={boss} big={false} bar={fight.bar} ghost={fight.ghost} />
      </div>
      <Steps
        boss={boss}
        brief
        list={next.slice(0, 3)}
        busy={hit.isPending}
        onHit={(id, done) => {
          if (!done) fight.aim();
          hit.mutate(id, {
            onSuccess: (r) => {
              if (!r.defeated) return;
              tell({ kind: "blow", boss: boss.title, hp: 0 });
              tell({ kind: "slain", boss: boss.title });
            },
          });
        }}
      />
      {next.length > 3 && <p className="pl-9 pt-1 text-[13px] text-ivory-400 max-md:hidden">{t("bosses.moreSteps", { n: next.length - 3 })}</p>}
      {next.length > 1 && <p className="pl-9 pt-1 text-[13px] text-ivory-400 md:hidden">{t(next.length === 2 ? "bosses.moreStep" : "bosses.moreSteps", { n: next.length - 1 })}</p>}
    </article>
  );
}

/** The name is cut from its end, letter by letter: solid while it lives, etched where it was hit. */
export function CutName({ title, hp }: { title: string; hp: number }) {
  const cut = hp <= 0 ? 0 : hp >= 1 ? title.length : Math.max(1, Math.round(title.length * hp));
  return (
    <>
      {title.slice(0, cut)}
      <span className="etched box-decoration-clone pb-[.12em]">{title.slice(cut)}</span>
    </>
  );
}

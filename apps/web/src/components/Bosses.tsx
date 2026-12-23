import type { BossFight, XpChange } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useT } from "../i18n";
import { daysUntil, fmtShortDate } from "../lib/date";
import { actions, useAction, useBosses } from "../lib/queries";
import { emitXp } from "../lib/xp";
import { MenuButton, useMenu } from "./ContextMenu";
import { useItemMenus } from "./ItemMenus";
import { life } from "./realm/alive";
import { center, tell } from "./realm/moments";
import type { ArenaHandle } from "./realm/spells/bosses/Arena";
import { beastOf, type BeastId } from "./realm/spells/bosses/kinds";
import { hold } from "./realm/spells/hold";
import { aimAt } from "./realm/spells/place";
import { StatGlyph } from "./StatGlyph";
import { PlusIcon } from "./ui";
import { WaxSeal } from "./WaxSeal";

const Arena = lazy(() => import("./realm/spells/bosses/Arena").then((m) => ({ default: m.Arena })));
const Trophies = lazy(() => import("./realm/spells/bosses/Trophies").then((m) => ({ default: m.Trophies })));

const share = (b: BossFight) => (b.maxHp ? b.currentHp / b.maxHp : 0);

/** HP bar split into one segment per step, so you see exactly which blow is next. What burns is laid over it. */
function HpBar({ boss, big, bar, ghost }: { boss: BossFight; big: boolean; bar: RefObject<HTMLDivElement | null>; ghost: RefObject<HTMLSpanElement | null> }) {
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
function useFight(boss: BossFight) {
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

function Steps({ boss, list, onHit, busy, wide }: { boss: BossFight; list: BossFight["subtasks"]; onHit: (id: string, done: boolean) => void; busy: boolean; wide?: boolean }) {
  return (
    <ul className={wide ? "grid gap-x-10 sm:grid-cols-2" : ""}>
      {list.map((s) => (
        <li key={s.id} className="flex min-h-11 items-center gap-3">
          <WaxSeal size="sm" stat={boss.stat} checked={s.done} onToggle={() => onHit(s.id, s.done)} disabled={busy} label={s.title} />
          <span className={`min-w-0 flex-1 text-[15px] leading-snug [overflow-wrap:anywhere] ${s.done ? "text-ivory-500 line-through decoration-crimson-700 decoration-2" : "text-ivory-100"}`}>{s.title}</span>
          <span className="num text-[13px] text-ivory-500">−{s.damage}</span>
        </li>
      ))}
    </ul>
  );
}

/** A boss: a beast on its bar, and the steps that wound it. `lead` gives it the whole width; `compact` keeps the bar and the steps only. */
export function BossCard({ boss, compact = false, lead = false }: { boss: BossFight; compact?: boolean; lead?: boolean }) {
  const all = useBosses();
  if (compact || !boss.defeated) return <Fight boss={boss} compact={compact} lead={lead} />;
  // The defeated ones hang together: the first of them, last in the page, holds the wall for all.
  const fallen = (all.data ?? [boss]).filter((b) => b.defeated);
  return (lead || fallen[0]?.id === boss.id) && (!lead || !all.data?.some((b) => !b.defeated)) ? <Wall bosses={fallen} /> : null;
}

function Wall({ bosses }: { bosses: BossFight[] }) {
  const t = useT();
  const menus = useItemMenus();
  const hit = useAction(({ boss, step }: { boss: string; step: string }) => actions.toggleSubtask(boss, step));
  return (
    <Suspense fallback={null}>
      <Trophies
        bosses={bosses}
        menu={(b) => <MenuButton build={() => menus.boss(b)} label={t("bosses.menu")} className="-mt-2" />}
        steps={(b) => <Steps boss={b} list={b.subtasks} busy={hit.isPending} onHit={(step) => hit.mutate({ boss: b.id, step })} />}
      />
    </Suspense>
  );
}

function Fight({ boss: real, compact, lead }: { boss: BossFight; compact: boolean; lead: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  /** While it dies here, the page keeps it: the list is only asked again once the embers are out. */
  const [dying, setDying] = useState(false);
  const boss: BossFight = dying ? { ...real, currentHp: 0, subtasks: real.subtasks.map((s) => ({ ...s, done: true })) } : real;
  const fight = useFight(real);
  const hit = useMutation({
    mutationFn: (step: string) => actions.toggleSubtask(boss.id, step) as Promise<{ rpg: XpChange | null; defeated?: boolean }>,
    onSuccess: async (r) => {
      const staged = r.defeated && !compact && life() > 0;
      const release = staged ? hold() : undefined;
      emitXp(r.rpg);
      if (r.defeated) {
        tell({ kind: "blow", boss: boss.title, hp: 0 });
        tell({ kind: "slain", boss: boss.title });
      }
      if (staged) {
        setDying(true);
        await fight.slay();
        release?.();
      }
      await qc.invalidateQueries();
      setDying(false);
    },
  });
  // The staged moment gives way to a key or a click.
  useEffect(() => {
    if (!dying) return;
    const skip = (e: Event) => (e instanceof KeyboardEvent ? e.key === "Escape" : true) && fight.arena.current?.skip();
    const id = setTimeout(() => addEventListener("pointerdown", skip), 250);
    addEventListener("keydown", skip);
    return () => {
      clearTimeout(id);
      removeEventListener("pointerdown", skip);
      removeEventListener("keydown", skip);
    };
  }, [dying]);

  const addStep = useAction((title: string) => actions.addSubtask(boss.id, { title }));
  const [step, setStep] = useState("");
  const days = boss.dueAt ? daysUntil(boss.dueAt) : null;
  const next = boss.subtasks.filter((s) => !s.done);
  const menus = useItemMenus();
  const menu = useMenu(() => menus.boss(boss), boss.title);
  const hp = share(boss);
  const pct = Math.round(hp * 100);
  const kind: BeastId = beastOf(boss.id, boss.stat);
  const rage = !!boss.enraged && !dying;
  // The name is cut from its end, letter by letter: solid while it lives, etched where it was hit.
  const cut = hp <= 0 ? 0 : hp >= 1 ? boss.title.length : Math.max(1, Math.round(boss.title.length * hp));
  const size = lead ? "text-[clamp(1.9rem,4.6vw,3.6rem)]" : compact ? "text-[1.35rem]" : "text-2xl md:text-[1.35rem] xl:text-[1.8rem]";
  const state = [`${t(`beast.${kind}`)}.`, t(hp >= 1 ? "beast.state.whole" : hp > 0.25 ? "beast.state.hurt" : "beast.state.dying", { n: pct }), rage ? t("beast.state.enraged") : ""].join(" ");

  return (
    <article {...menu} className={`panel ${rage ? "!shadow-[inset_0_2px_0_#D7263D,inset_0_0_0_1px_rgb(215_38_61/.25)]" : ""} ${lead ? "p-5 sm:p-9" : "p-4 sm:p-6"} ${compact ? "sm:!p-5" : `fight ${lead ? "fight-lead" : ""}`}`}>
      <header className="fight-head flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 aria-label={boss.title} className={`display !leading-[1.04] [overflow-wrap:anywhere] ${rage ? "text-crimson-400" : "text-ivory-50"} ${size}`}>
            {boss.title.slice(0, cut)}
            <span className="etched box-decoration-clone pb-[.12em]">{boss.title.slice(cut)}</span>
          </h3>
          <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-ivory-400 ${lead ? "mt-3 text-[15px]" : "mt-1.5 text-[13px]"}`}>
            <span className="inline-flex items-center gap-1.5 text-ivory-200">
              <StatGlyph stat={boss.stat} className="size-3.5" />
              <span className="num">{t("bosses.hp", { hp: boss.currentHp, max: boss.maxHp })}</span>
            </span>
            {boss.dueAt && <span>{fmtShortDate(boss.dueAt)}</span>}
            {dying ? (
              <span className="text-sage-400" role="status">
                {t("bosses.defeated")}
              </span>
            ) : (
              rage && (
                <span title={t("bosses.enragedHint")} className="font-semibold text-crimson-400">
                  {t("bosses.enraged")}
                </span>
              )
            )}
            {!compact && <span className="text-ivory-500">{t(`beast.${kind}`)}</span>}
          </p>
          {lead && days !== null && days >= 0 && !dying && (
            <p className="mt-8 flex items-baseline gap-3 max-md:hidden">
              <span className={`figure text-[6.5rem] ${days > 14 ? "etched" : "text-ivory-50"}`}>{days}</span>
              <span className="voice text-[17px] text-ivory-300">{t(days === 1 ? "home.day" : "home.days")}</span>
            </p>
          )}
        </div>
        {!compact && <MenuButton build={() => menus.boss(boss)} label={t("bosses.menu")} className="-mr-2 -mt-1 md:hidden" />}
      </header>
      {!compact && (
        <div className="fight-beast">
          <MenuButton build={() => menus.boss(boss)} label={t("bosses.menu")} className="absolute right-0 top-0 z-[1] -mr-2 -mt-1 max-md:hidden" />
          <Suspense fallback={<div style={{ aspectRatio: "900 / 620" }} />}>
            <Arena ref={fight.arena} kind={kind} hp={dying ? 0 : hp} rage={rage} lead={lead} label={state} />
          </Suspense>
        </div>
      )}
      <div className={`fight-bar ${compact ? "mt-4" : ""}`}>
        <HpBar boss={boss} big={lead} bar={fight.bar} ghost={fight.ghost} />
      </div>
      <div className={`fight-steps ${lead ? "mt-6" : "mt-3"}`}>
        <Steps
          boss={boss}
          list={compact ? next.slice(0, 3) : boss.subtasks}
          wide={lead}
          busy={hit.isPending}
          onHit={(id, done) => {
            if (!done) fight.aim();
            hit.mutate(id);
          }}
        />
        {compact && next.length > 3 && <p className="pl-9 pt-1 text-[13px] text-ivory-400">{t("bosses.moreSteps", { n: next.length - 3 })}</p>}
        {!compact && !dying && (
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (step.trim()) addStep.mutate(step.trim(), { onSuccess: () => setStep("") });
            }}
          >
            <input className="field max-w-md" placeholder={t("bosses.addStep")} value={step} onChange={(e) => setStep(e.target.value)} maxLength={200} aria-label={t("bosses.addStep")} />
            <button className="pill-line size-10 shrink-0 px-0" disabled={!step.trim()} aria-label={t("bosses.addStep")}>
              <PlusIcon />
            </button>
          </form>
        )}
      </div>
    </article>
  );
}

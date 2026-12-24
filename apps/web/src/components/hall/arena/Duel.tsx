import type { BossFight, XpChange } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { useT } from "../../../i18n";
import { daysUntil, fmtShortDate } from "../../../lib/date";
import { actions } from "../../../lib/queries";
import { sound } from "../../../lib/sound";
import { setUi } from "../../../lib/ui";
import { emitXp } from "../../../lib/xp";
import { CutName, HpBar, share, useFight } from "../../Bosses";
import { MenuButton, useMenu } from "../../ContextMenu";
import { Icon } from "../../Icon";
import { useItemMenus } from "../../ItemMenus";
import { life } from "../../realm/alive";
import { tell } from "../../realm/moments";
import { beastOf } from "../../realm/spells/bosses/kinds";
import { hold } from "../../realm/spells/hold";
import { StatGlyph } from "../../StatGlyph";
import { Drawing } from "../Drawing";
import { DEN_BOX, DENS } from "./dens";
import { Rack } from "./Rack";
import { armOf, ARM_BOX, drawArm } from "./weapons";

const Arena = lazy(() => import("../../realm/spells/bosses/Arena").then((m) => ({ default: m.Arena })));

/** What was won, kept on the page once the beast is down. */
export interface Victory {
  boss: BossFight;
  xp: number;
}

/** The pace that wins in time: one step every n days, or n steps a day. */
export function usePace(boss: BossFight): string {
  const t = useT();
  const left = boss.subtasks.filter((s) => !s.done).length;
  if (!left) return t("arena.noSteps");
  if (!boss.dueAt) return t("arena.noDate", { n: left });
  const days = daysUntil(boss.dueAt);
  if (days < 0) return t("arena.late", { n: left });
  if (days <= 1) return t(days ? "arena.tomorrow" : "arena.today", { n: left });
  const each = days / left;
  return each >= 2 ? t("arena.every", { n: Math.floor(each) }) : each >= 1 ? t("arena.daily") : t("arena.aDay", { n: Math.ceil(left / days) });
}

/** The weapon leaves the rack and goes to the beast. It lands when the blow does (see Arena). */
function hurl(from: HTMLElement, damage: number, to: { x: number; y: number } | null) {
  if (life() < 1) return;
  const pic = from.querySelector("canvas");
  if (!pic) return;
  const r = pic.getBoundingClientRect();
  const fly = document.createElement("canvas");
  fly.width = pic.width;
  fly.height = pic.height;
  const g = fly.getContext("2d")!;
  g.scale(pic.width / ARM_BOX[2], pic.width / ARM_BOX[2]);
  g.translate(-ARM_BOX[0], -ARM_BOX[1]);
  drawArm(g, armOf(damage));
  const at = to ?? { x: innerWidth * 0.6, y: -120 };
  const dx = at.x - (r.left + r.width / 2);
  const dy = at.y - (r.top + r.height / 2);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  Object.assign(fly.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, zIndex: "60", pointerEvents: "none", willChange: "transform" });
  document.body.append(fly);
  sound.play("unseal");
  fly
    .animate(
      [
        { transform: "none" },
        { transform: `translate(${-dx * 0.05}px, ${Math.min(40, Math.abs(dy) * 0.1)}px) rotate(${angle}deg) scale(1.06)`, offset: 0.34, easing: "cubic-bezier(.7,0,1,.7)" },
        { transform: `translate(${dx}px, ${dy}px) rotate(${angle}deg) scale(.62)`, opacity: 1, offset: 0.98 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${angle}deg) scale(.6)`, opacity: 0 },
      ],
      { duration: 900, easing: "cubic-bezier(.3,0,.4,1)" },
    )
    .finished.finally(() => fly.remove());
}

/** One boss, in its den: what is left of it, how long is left, and the arms to bring it down. */
export function Duel({ boss: real, onEdit, onWon }: { boss: BossFight; onEdit: () => void; onWon: (v: Victory) => void }) {
  const t = useT();
  const qc = useQueryClient();
  /** While it dies here, the page keeps it: the list is only asked again once the embers are out. */
  const [dying, setDying] = useState(false);
  const boss: BossFight = dying ? { ...real, currentHp: 0, subtasks: real.subtasks.map((s) => ({ ...s, done: true })) } : real;
  const fight = useFight(real);
  const scene = useRef<HTMLDivElement>(null);
  const hit = useMutation({
    mutationFn: (step: string) => actions.toggleSubtask(boss.id, step) as Promise<{ rpg: XpChange | null; defeated?: boolean }>,
    onSuccess: async (r) => {
      const staged = r.defeated && life() > 0;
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
      if (r.defeated) onWon({ boss: real, xp: r.rpg?.deltaXp ?? 0 });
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

  const days = boss.dueAt ? daysUntil(boss.dueAt) : null;
  const menus = useItemMenus();
  const menu = useMenu(() => menus.boss(boss), boss.title);
  const hp = share(boss);
  const pct = Math.round(hp * 100);
  const kind = beastOf(boss.id, boss.stat);
  const rage = !!boss.enraged && !dying;
  const pace = usePace(real);
  const state = [`${t(`beast.${kind}`)}.`, t(hp >= 1 ? "beast.state.whole" : hp > 0.25 ? "beast.state.hurt" : "beast.state.dying", { n: pct }), rage ? t("beast.state.enraged") : ""].join(" ");
  const pokes = useRef({ n: 0, at: 0 });
  const poke = () => {
    const now = performance.now();
    pokes.current = { n: now - pokes.current.at < 2600 ? pokes.current.n + 1 : 1, at: now };
    fight.arena.current?.roar(pokes.current.n % 5 === 0);
  };
  const lean = (e: PointerEvent) => {
    const r = scene.current!.getBoundingClientRect();
    scene.current!.style.setProperty("--lx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
  };

  return (
    <article aria-label={boss.title}>
      <div {...menu} ref={scene} className="foe" data-stat={boss.stat} data-rage={rage || undefined} onPointerMove={(e) => e.pointerType === "mouse" && lean(e)} onPointerLeave={() => scene.current?.style.removeProperty("--lx")}>
        <Drawing key={boss.stat} id={boss.stat} box={DEN_BOX} draw={DENS[boss.stat]} className="foe-den" />
        <div className="foe-beast">
          <Suspense fallback={null}>
            <Arena ref={fight.arena} kind={kind} hp={dying ? 0 : hp} rage={rage} lead label={state} />
          </Suspense>
          <button type="button" className="foe-poke" onClick={poke} aria-label={t("arena.poke", { name: t(`beast.${kind}`) })} />
        </div>
        <header className="foe-words">
          <p className="flex items-center gap-2 text-[15px] text-ivory-200">
            <StatGlyph stat={boss.stat} className="size-4" />
            {t(`beast.${kind}`)}
            {rage && (
              <span title={t("bosses.enragedHint")} className="font-semibold text-crimson-400">
                {t("bosses.enraged")}
              </span>
            )}
          </p>
          <h2 className="display foe-name" aria-label={boss.title} style={{ "--n": Math.max(...boss.title.split(" ").map((w) => w.length), 9) } as CSSProperties}>
            <CutName title={boss.title} hp={hp} />
          </h2>
          {days !== null && !dying && (
            <p className="foe-days">
              <span className="figure">{Math.abs(days)}</span>
              <span className="voice text-[16px] leading-tight text-ivory-200">
                {t(days < 0 ? "arena.past" : Math.abs(days) === 1 ? "home.day" : "home.days")}
                <span className="block text-[14px] text-ivory-400">{fmtShortDate(boss.dueAt!)}</span>
              </span>
            </p>
          )}
          <p className="mt-3 max-w-[34ch] text-[15px] leading-snug text-ivory-100">{dying ? t("bosses.defeated") : pace}</p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" className="pill-ivory" onClick={() => setUi({ focus: true })}>
              <Icon name="deadlines" className="size-4" />
              {t("arena.focus")}
            </button>
            <button type="button" className="pill-line foe-edit" onClick={onEdit}>
              {t("arena.edit")}
            </button>
            <MenuButton build={() => menus.boss(boss)} label={t("bosses.menu")} />
          </div>
        </header>
        <div className="foe-bar">
          <p className="mb-2 flex items-baseline justify-between gap-4">
            <span className="figure text-[1.9rem] leading-none text-ivory-50">
              {boss.currentHp}
              <span className="text-[1.15rem] text-ivory-300"> / {boss.maxHp}</span>
            </span>
            <span className="text-[14px] text-ivory-200">{t("arena.life")}</span>
          </p>
          <HpBar boss={boss} big bar={fight.bar} ghost={fight.ghost} />
        </div>
      </div>
      <Rack
        boss={boss}
        busy={hit.isPending || dying}
        onHit={(step, from) => {
          if (!step.done) {
            fight.aim();
            hurl(from, step.damage, fight.arena.current?.hurt() ?? null);
          } else sound.play("unseal");
          hit.mutate(step.id);
        }}
      />
    </article>
  );
}

import type { BossFight } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../../i18n";
import { askText, type MenuEntry } from "../../../lib/menu";
import { actions } from "../../../lib/queries";
import { MenuButton, useMenu } from "../../ContextMenu";
import { useItemMenus } from "../../ItemMenus";
import { PlusIcon, SectionTitle } from "../../ui";
import { Drawing } from "../Drawing";
import { ARM_BOX, ARMS, armOf, drawArm, WEIGHT, type Arm } from "./weapons";

type Step = BossFight["subtasks"][number];

/** The steps, as arms on their pegs: taking one down strikes the beast with it. */
export function Rack({ boss, busy, onHit }: { boss: BossFight; busy: boolean; onHit: (s: Step, from: HTMLElement) => void }) {
  const t = useT();
  const { run } = useItemMenus();
  const [title, setTitle] = useState("");
  const [arm, setArm] = useState<Arm>("sword");
  const left = boss.subtasks.filter((s) => !s.done);
  const spent = boss.subtasks.filter((s) => s.done);

  const move = (s: Step, by: number) => {
    const ids = left.map((x) => x.id);
    const i = ids.indexOf(s.id);
    ids.splice(i, 1);
    ids.splice(Math.max(0, i + by), 0, s.id);
    void run(() => actions.updateBoss(boss.id, { order: [...ids, ...spent.map((x) => x.id)] }));
  };
  const entries = (s: Step): MenuEntry[] => {
    const i = left.findIndex((x) => x.id === s.id);
    return [
      {
        label: t("ops.rename"),
        icon: "note",
        run: async () => {
          const to = await askText({ title: t("ops.rename"), value: s.title });
          if (to && to !== s.title) void run(() => actions.updateStep(boss.id, s.id, { title: to }));
        },
      },
      {
        label: t("arena.weigh"),
        children: ARMS.map((a) => ({ label: t(`arm.${a}`), hint: String(WEIGHT[a]), checked: armOf(s.damage) === a, run: () => void run(() => actions.updateStep(boss.id, s.id, { damage: WEIGHT[a] })) })),
      },
      { label: t("menu.stepToContract"), run: () => void run(() => actions.createContract({ title: `${boss.title} : ${s.title}`, priority: boss.enraged ? 1 : 2, stat: boss.stat }), t("menu.contractAdded")) },
      "sep",
      { label: t("arena.first"), disabled: i <= 0, run: () => move(s, -i) },
      { label: t("arena.before"), disabled: i <= 0, run: () => move(s, -1) },
      { label: t("arena.after"), disabled: i >= left.length - 1, run: () => move(s, 1) },
      "sep",
      { label: t("arena.remove"), icon: "trash", danger: true, disabled: left.length < 2, run: () => void run(() => actions.deleteStep(boss.id, s.id), t("menu.deleted", { title: s.title })) },
    ];
  };

  return (
    <section className="mt-10" aria-labelledby="h-rack">
      <SectionTitle>
        <span id="h-rack">{t("arena.rack")}</span>
      </SectionTitle>
      <p className="-mt-2 mb-6 max-w-[62ch] text-[15px] text-ivory-400">{t(left.length ? "arena.rackLead" : "arena.rackEmpty")}</p>
      <ul className="arms">
        {left.map((s, i) => (
          <Hung key={s.id} s={s} next={i === 0} busy={busy} menu={() => entries(s)} onTake={(el) => onHit(s, el)} />
        ))}
        <li className="arms-new">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!title.trim()) return;
              void run(() => actions.addSubtask(boss.id, { title: title.trim(), damage: WEIGHT[arm] })).then((ok) => ok && setTitle(""));
            }}
          >
            <div role="radiogroup" aria-label={t("arena.weigh")} className="arms-arms">
              {ARMS.map((a) => (
                <button key={a} type="button" role="radio" aria-checked={arm === a} aria-label={`${t(`arm.${a}`)}, ${WEIGHT[a]}`} title={`${t(`arm.${a}`)}, ${WEIGHT[a]}`} onClick={() => setArm(a)}>
                  <Drawing id={a} box={ARM_BOX} draw={(g) => drawArm(g, a)} />
                </button>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <input className="field min-w-0 flex-1" placeholder={t("bosses.addStep")} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label={t("bosses.addStep")} />
              <button className="pill-line size-11 shrink-0 px-0" disabled={!title.trim()} aria-label={t("bosses.addStep")}>
                <PlusIcon />
              </button>
            </div>
          </form>
        </li>
      </ul>
      {spent.length > 0 && (
        <div className="mt-9">
          <h3 className="title text-[17px] text-ivory-200">{t(spent.length === 1 ? "arena.spentOne" : "arena.spent", { n: spent.length })}</h3>
          <ul className="arms-spent">
            {spent.map((s) => (
              <li key={s.id}>
                <button type="button" disabled={busy} onClick={(e) => onHit(s, e.currentTarget)} title={t("arena.pull")} aria-label={`${s.title}. ${t("arena.pull")}`}>
                  <Drawing id={armOf(s.damage)} box={ARM_BOX} draw={(g) => drawArm(g, armOf(s.damage))} />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{s.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Hung({ s, next, busy, menu, onTake }: { s: Step; next: boolean; busy: boolean; menu: () => MenuEntry[]; onTake: (el: HTMLElement) => void }) {
  const t = useT();
  const props = useMenu(menu, s.title);
  const arm = armOf(s.damage);
  const [gone, setGone] = useState(false);
  return (
    <li {...props} className="arms-arm" data-next={next || undefined} data-gone={(gone && busy) || undefined}>
      <button
        type="button"
        className="arms-take"
        disabled={busy}
        onClick={(e) => {
          onTake(e.currentTarget);
          setGone(true);
        }}
        aria-label={t("arena.strike", { step: s.title, n: s.damage })}
      >
        <span className="arms-pegs" aria-hidden="true">
          <Drawing id={arm} box={ARM_BOX} draw={(g) => drawArm(g, arm)} />
        </span>
        <span className="flex items-baseline gap-3 pr-9">
          <span className="min-w-0 flex-1 text-[16px] leading-snug text-ivory-50 [overflow-wrap:anywhere]">{s.title}</span>
          <span className="figure text-[1.25rem] text-crimson-400">−{s.damage}</span>
        </span>
      </button>
      <MenuButton build={menu} label={t("arena.stepMenu", { step: s.title })} className="arms-menu" />
    </li>
  );
}

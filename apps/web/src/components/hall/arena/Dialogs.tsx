import type { BossFight, RpgStat } from "@nocturne/shared";
import { useState } from "react";
import { useT, type MessageKey } from "../../../i18n";
import { actions, useAction } from "../../../lib/queries";
import { Sheet } from "../../Overlay";
import { Field, StatPicker } from "../../ui";
import { Drawing } from "../Drawing";
import { ARM_BOX, armOf, drawArm, WEIGHT } from "./weapons";

const MODELS: { id: string; stat: RpgStat; steps: number }[] = [
  { id: "exam", stat: "arcana", steps: 5 },
  { id: "project", stat: "forge", steps: 5 },
  { id: "paper", stat: "dominion", steps: 4 },
  { id: "body", stat: "vitality", steps: 5 },
];
/** "Faire les annales 60": a number at the end of a line is its weight. */
const parse = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^(.+?)\s+(\d{1,3})$/.exec(l);
      const n = m ? Number(m[2]) : 0;
      return m && n >= 5 && n % 5 === 0 ? { title: m[1]!, damage: n } : { title: l, damage: WEIGHT.sword };
    });

export function NewBoss({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [steps, setSteps] = useState("");
  const [stat, setStat] = useState<RpgStat>("arcana");
  const [due, setDue] = useState("");
  const create = useAction(actions.createBoss);
  const list = parse(steps);
  return (
    <Sheet title={t("bosses.add")} onClose={onClose} wide>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(
            { title: title.trim(), stat, ...(due ? { dueAt: new Date(due).toISOString() } : {}), subtasks: list },
            {
              onSuccess: (b) => {
                onMade(b.id);
                onClose();
              },
            },
          );
        }}
      >
        <Field label={t("bosses.name")}>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("bosses.namePlaceholder")} required maxLength={200} autoFocus />
        </Field>
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t("arena.models")}</p>
          <div className="flex flex-wrap gap-2">
            {MODELS.map((m) => (
              <button
                key={m.id}
                type="button"
                className="pill-line"
                onClick={() => {
                  setStat(m.stat);
                  setSteps(Array.from({ length: m.steps }, (_, i) => t(`arena.model.${m.id}.${i}` as MessageKey)).join("\n"));
                }}
              >
                {t(`arena.model.${m.id}` as MessageKey)}
              </button>
            ))}
          </div>
        </div>
        <StatPicker value={stat} onChange={setStat} />
        <Field label={t("deadlines.due")} hint={t("common.optional")}>
          <input type="datetime-local" className="field num" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label={t("bosses.steps")} hint={t("arena.weightHint")}>
          <textarea className="field h-32 resize-y py-2 leading-relaxed" value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={t("bosses.stepsPlaceholder")} />
        </Field>
        {list.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-2" aria-label={t("arena.rack")}>
            {list.map((s, i) => (
              <li key={i} title={`${s.title}, ${s.damage}`} className="w-24">
                <Drawing id={armOf(s.damage)} box={ARM_BOX} draw={(g) => drawArm(g, armOf(s.damage))} label={`${s.title}, ${s.damage}`} />
              </li>
            ))}
          </ul>
        )}
        <button className="pill-red w-full" disabled={!title.trim() || create.isPending}>
          {t("bosses.add")}
        </button>
      </form>
    </Sheet>
  );
}

const local = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function EditBoss({ boss, onClose }: { boss: BossFight; onClose: () => void }) {
  const t = useT();
  const [title, setTitle] = useState(boss.title);
  const [stat, setStat] = useState(boss.stat);
  const [due, setDue] = useState(local(boss.dueAt));
  const save = useAction((b: Parameters<typeof actions.updateBoss>[1]) => actions.updateBoss(boss.id, b));
  return (
    <Sheet title={t("arena.edit")} onClose={onClose} wide>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ title: title.trim(), stat, dueAt: due ? new Date(due).toISOString() : null }, { onSuccess: onClose });
        }}
      >
        <Field label={t("bosses.name")}>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
        </Field>
        <StatPicker value={stat} onChange={setStat} />
        {stat !== boss.stat && <p className="text-[14px] text-ivory-400">{t("arena.beastChanges")}</p>}
        <Field label={t("deadlines.due")} hint={t("arena.noDateHint")}>
          <input type="datetime-local" className="field num" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <button className="pill-red w-full" disabled={!title.trim() || save.isPending}>
          {t("common.save")}
        </button>
      </form>
    </Sheet>
  );
}

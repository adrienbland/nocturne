import type { BudgetCategory, BudgetFlow } from "@nocturne/shared";
import { useState } from "react";
import { useT } from "../../i18n";
import { toast } from "../../lib/menu";
import { Icon } from "../Icon";
import { Dialog, Field, Segmented, Tabs } from "../ui";
import { send, useBudgetAction, useCategories, useLearning, useRules } from "./data";
import { CategoryField, useCategoryName } from "./parts";

/** Categories, the rules that fill them, and what the categoriser has learned. */
export function CategoriesDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<"categories" | "rules" | "learning">("categories");
  return (
    <Dialog title={t("budget.categoriesRules")} onClose={onClose} wide>
      <Tabs
        label={t("budget.categoriesRules")}
        value={tab}
        options={[
          ["categories", t("budget.categories")],
          ["rules", t("budget.rules")],
          ["learning", t("budget.learning")],
        ]}
        onChange={setTab}
      />
      <div className="min-h-[20rem]">{tab === "categories" ? <Categories /> : tab === "rules" ? <Rules /> : <Learning />}</div>
    </Dialog>
  );
}

function Categories() {
  const t = useT();
  const list = useCategories().data ?? [];
  const [edit, setEdit] = useState<BudgetCategory | "new" | null>(null);
  const groups = [...new Set(list.map((c) => c.group))];
  if (edit) return <CategoryForm c={edit === "new" ? null : edit} groups={groups} onDone={() => setEdit(null)} />;
  return (
    <>
      <button className="pill-line mb-5" onClick={() => setEdit("new")}>
        {t("budget.newCategory")}
      </button>
      <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
        {groups.map((g) => (
          <section key={g}>
            <h3 className="mb-1 text-[13px] text-ivory-500">{g}</h3>
            <ul>
              {list
                .filter((c) => c.group === g)
                .map((c) => (
                  <li key={c.id} className="row">
                    <button className="flex min-h-10 w-full items-center justify-between gap-3 text-left text-[15px] text-ivory-200 hover:text-ivory-50" onClick={() => setEdit(c)}>
                      {c.name}
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
function CategoryForm({ c, groups, onDone }: { c: BudgetCategory | null; groups: string[]; onDone: () => void }) {
  const t = useT();
  const [name, setName] = useState(c?.name ?? "");
  const [group, setGroup] = useState(c?.group ?? "");
  const [kind, setKind] = useState<BudgetFlow>(c?.kind ?? "expense");
  const [removing, setRemoving] = useState(false);
  const [into, setInto] = useState<string | null>(null);
  const save = useBudgetAction(() => (c ? send("PATCH", `/categories/${c.id}`, { name, group, kind }) : send("POST", "/categories", { name, group, kind })), onDone);
  const del = useBudgetAction(() => send("DELETE", `/categories/${c!.id}${into ? `?into=${into}` : ""}`), onDone);
  return (
    <form className="space-y-5" onSubmit={(e) => (e.preventDefault(), save.mutate(undefined))}>
      <button type="button" className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={onDone}>
        {t("budget.back")}
      </button>
      <Field label={t("budget.name")}>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
      </Field>
      <Field label={t("budget.group")}>
        <input className="field" value={group} onChange={(e) => setGroup(e.target.value)} maxLength={80} list="budget-groups" />
        <datalist id="budget-groups">
          {groups.map((g) => (
            <option key={g} value={g} />
          ))}
        </datalist>
      </Field>
      <div>
        <Segmented
          label={t("budget.kind")}
          value={kind}
          options={[
            ["expense", t("budget.kindExpense")],
            ["income", t("budget.kindIncome")],
            ["transfer", t("budget.kindTransfer")],
          ]}
          onChange={setKind}
        />
        {kind === "transfer" && <p className="mt-2 text-[13px] text-ivory-400">{t("budget.kindTransferHint")}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button className="pill-red" disabled={!name.trim() || !group.trim() || save.isPending}>
          {t("common.save")}
        </button>
        {c && !removing && (
          <button type="button" className="pill-ghost text-crimson-300" onClick={() => setRemoving(true)}>
            {t("common.delete")}
          </button>
        )}
      </div>
      {removing && (
        <div className="panel-quiet space-y-3 p-4">
          <p className="text-sm text-ivory-300">{t("budget.moveInto")}</p>
          <CategoryField value={into} onChange={setInto} />
          <button type="button" className="pill-red" disabled={into === c!.id || del.isPending} onClick={() => del.mutate(undefined)}>
            {t("budget.deleteCategory")}
          </button>
        </div>
      )}
    </form>
  );
}
function Rules() {
  const t = useT();
  const rules = useRules().data ?? [];
  const { name } = useCategoryName();
  const [contains, setContains] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const add = useBudgetAction(
    () => send<{ changed: number }>("POST", "/rules", { contains, categoryId: category, past: true }),
    (r) => {
      setContains("");
      toast(r.changed ? t(r.changed > 1 ? "budget.ruleSavedN" : "budget.ruleSaved1", { n: r.changed }) : t("budget.ruleSaved"));
    },
  );
  const del = useBudgetAction((id: string) => send("DELETE", `/rules/${id}`));
  return (
    <>
      <p className="mb-5 max-w-[56ch] text-sm leading-relaxed text-ivory-400">{t("budget.rulesLead")}</p>
      <form className="mb-6 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(e) => (e.preventDefault(), add.mutate(undefined))}>
        <Field label={t("budget.ruleContains")}>
          <input className="field" value={contains} onChange={(e) => setContains(e.target.value)} maxLength={80} />
        </Field>
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t("budget.category")}</p>
          <CategoryField value={category} onChange={setCategory} />
        </div>
        <button className="pill-red h-10" disabled={contains.trim().length < 2 || !category || add.isPending}>
          {t("common.add")}
        </button>
      </form>
      {!rules.length && <p className="text-sm text-ivory-500">{t("budget.noRules")}</p>}
      <ul>
        {rules.map((r) => (
          <li key={r.id} className="row flex min-h-11 items-center gap-3 text-[15px]">
            <span className="min-w-0 flex-1 truncate text-ivory-100">{r.contains}</span>
            <span className="min-w-0 flex-1 truncate text-ivory-400">{name(r.categoryId)}</span>
            <button className="pill-ghost size-9 px-0 text-ivory-500" onClick={() => del.mutate(r.id)} aria-label={`${t("common.delete")} ${r.contains}`}>
              <Icon name="trash" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
function Learning() {
  const t = useT();
  const l = useLearning().data;
  const run = useBudgetAction(
    () => send<{ filled: number; transfers: number }>("POST", "/learning"),
    (r) => toast(r.filled || r.transfers ? t("budget.sorted", { n: r.filled, m: r.transfers }) : t("budget.sortedNone")),
  );
  if (!l) return null;
  return (
    <div className="max-w-[58ch] space-y-4 text-[15px] leading-relaxed text-ivory-300">
      <p>{t("budget.learningLead", { n: Math.round(l.threshold * 100) })}</p>
      <p className="text-ivory-100">
        {l.examples < 10 ? t("budget.learningFew", { n: l.examples }) : t("budget.learningKnows", { n: l.examples, m: l.categories })}
        {l.accuracy !== null && ` ${t("budget.learningAccuracy", { n: Math.round(l.accuracy * 100) })}`}
      </p>
      <button className="pill-line" onClick={() => run.mutate(undefined)} disabled={run.isPending}>
        {t("budget.sortAuto")}
      </button>
    </div>
  );
}

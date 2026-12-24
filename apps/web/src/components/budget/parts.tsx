import type { BudgetCategory, BudgetFlow, BudgetWhy } from "@nocturne/shared";
import { useLayoutEffect, useMemo, useRef, useState, type InputHTMLAttributes } from "react";
import { useT } from "../../i18n";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { Monogram } from "../Monogram";
import { Dialog } from "../ui";
import { euro, euroParts, typedCents, useCategories } from "./data";

/** The big figure: units heavy, cents small beside them. */
export function BigMoney({ cents, className = "", etched = false }: { cents: number; className?: string; etched?: boolean }) {
  const p = euroParts(cents);
  return (
    <span className={`inline-flex items-start ${className}`}>
      <span className="sr-only">{euro(cents)}</span>
      <span aria-hidden="true" className={`figure ${etched ? "etched py-[.06em]" : ""}`}>
        {p.sign}
        {p.units}
      </span>
      <span aria-hidden="true" className="figure ml-[.12em] mt-[.04em] text-[.34em] text-ivory-400">
        {p.cents}
        <span className="ml-[.25em]">€</span>
      </span>
    </span>
  );
}

/** The logo of a known shop. An unknown one gets its initials here: its name, maybe a person's, is not asked around. */
export function Shop({ brand, label, size = 32, className = "" }: { brand: string | null; label: string; size?: number; className?: string }) {
  return brand ? (
    <Logo kind="brand" name={brand} size={size} className={className} />
  ) : (
    <span className={`relative inline-block shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <Monogram name={label} size={size} />
    </span>
  );
}
/** Why a category was chosen, in a few words. */
export function useWhy() {
  const t = useT();
  return (w: BudgetWhy | null, confidence?: number | null) => {
    if (!w) return "";
    const said = w.kind === "ai" && w.text ? t("budget.why.aiText", { text: w.text.replace(/[.\s]+$/, "") }) : t(`budget.why.${w.kind}`, { text: w.text });
    return confidence ? `${said} ${t("budget.sureAt", { n: Math.round(confidence * 100) })}` : said;
  };
}

/** An amount in a list: aligned, a plus on what comes in. */
export function Amount({ cents, className = "", muted = false }: { cents: number; className?: string; muted?: boolean }) {
  return <span className={`num whitespace-nowrap ${muted ? "text-ivory-500" : cents > 0 ? "text-sage-400" : "text-ivory-100"} ${className}`}>{euro(cents, { sign: true })}</span>;
}

export function MoneyInput({ value, onChange, big = false, className = "", ...rest }: { value: string; onChange: (v: string) => void; big?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const bad = value.trim() !== "" && typedCents(value) === null;
  return (
    <span className="relative block">
      <input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={bad || undefined}
        className={big ? `figure w-full border-b border-ink-600 bg-transparent pb-3 pr-10 !text-[3.4rem] text-ivory-50 outline-none placeholder:text-ink-600 focus:border-crimson-500 ${className}` : `field num pr-8 text-right ${className}`}
      />
      <span className={`pointer-events-none absolute right-3 text-ivory-500 ${big ? "bottom-4 right-0 text-xl" : "top-1/2 -translate-y-1/2 text-sm"}`} aria-hidden="true">
        €
      </span>
    </span>
  );
}

export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const o = new ResizeObserver(() => setWidth(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, width] as const;
}

export function useCategoryName() {
  const t = useT();
  const cats = useCategories().data;
  const map = useMemo(() => new Map((cats ?? []).map((c) => [c.id, c])), [cats]);
  return { name: (id: string | null) => (id === null ? t("budget.none") : (map.get(id)?.name ?? "…")), get: (id: string | null) => (id ? map.get(id) : undefined) };
}
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Every category, by group; typing narrows the list, Enter takes the first. */
export function CategoryDialog({ title, value, onPick, onClose, kinds, allowNone = true }: { title?: string; value?: string | null; onPick: (id: string | null) => void; onClose: () => void; kinds?: BudgetFlow[]; allowNone?: boolean }) {
  const t = useT();
  const [q, setQ] = useState("");
  const all = (useCategories().data ?? []).filter((c) => !kinds || kinds.includes(c.kind));
  const hits = all.filter((c) => fold(`${c.name} ${c.group}`).includes(fold(q.trim())));
  const groups = new Map<string, BudgetCategory[]>();
  for (const c of hits) groups.set(c.group, [...(groups.get(c.group) ?? []), c]);
  const pick = (id: string | null) => (onPick(id), onClose());
  return (
    <Dialog title={title ?? t("budget.category")} onClose={onClose}>
      {/* Not a form: this list often opens from inside one. */}
      <input
        className="field"
        autoFocus={matchMedia("(pointer: fine)").matches}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (q.trim() && hits[0]) pick(hits[0].id);
        }}
        placeholder={t("budget.findCategory")}
        aria-label={t("budget.findCategory")}
      />
      <div className="mt-5 space-y-5">
        {[...groups].map(([group, list]) => (
          <section key={group}>
            <h3 className="mb-1.5 text-[13px] text-ivory-500">{group}</h3>
            <div className="flex flex-wrap gap-1.5">
              {list.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === value}
                  onClick={() => pick(c.id)}
                  className={`min-h-9 rounded-full px-3.5 py-1.5 text-left text-sm transition-colors [@media(pointer:coarse)]:min-h-11 ${c.id === value || (q.trim() && c === hits[0]) ? "bg-ivory-100 text-ink-950" : "bg-ivory-100/[.06] text-ivory-200 hover:bg-ivory-100/[.13]"}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </section>
        ))}
        {!hits.length && <p className="text-sm text-ivory-400">{t("budget.noCategoryFound")}</p>}
        {allowNone && value !== null && (
          <button type="button" className="link relative before:absolute before:-inset-x-1 before:-inset-y-2.5" onClick={() => pick(null)}>
            {t("budget.removeCategory")}
          </button>
        )}
      </div>
    </Dialog>
  );
}
/** A field that opens the list. */
export function CategoryField({ value, onChange, kinds, label, empty }: { /** Shown when nothing is chosen. */ empty?: string; value: string | null; onChange: (id: string | null) => void; kinds?: BudgetFlow[]; label?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const names = useCategoryName();
  const name = (id: string | null) => (id === null && empty ? empty : names.name(id));
  return (
    <>
      <button type="button" className="field flex items-center justify-between gap-2 text-left [@media(pointer:coarse)]:h-11" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${label ?? t("budget.category")} : ${name(value)}`}>
        <span className={`truncate ${value ? "" : "text-ivory-500"}`}>{name(value)}</span>
        <Icon name="more" className="size-4 shrink-0 text-ivory-500" />
      </button>
      {open && <CategoryDialog value={value} kinds={kinds} onPick={onChange} onClose={() => setOpen(false)} />}
    </>
  );
}

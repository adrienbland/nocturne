import type { GameFile, GameServer, GameSetting } from "@nocturne/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { usePrefs } from "../../../lib/prefs";
import { Empty, LoadError, Skeleton, Switch, Tabs } from "../../ui";
import { useSend } from "../kit";
import { EXPLAINED, type Explained } from "./fields";
import { url } from "./shared";

type Row = GameSetting & { about?: Explained };
const idOf = (s: Pick<GameSetting, "section" | "key">) => `${s.section}\n${s.key}`;

/** The game's settings file, with words: what matters first, the rest under its own name. */
export function Settings({ s }: { s: GameServer }) {
  const t = useT();
  const q = useQuery({ queryKey: ["game-settings", s.id], queryFn: () => api<{ files: GameFile[] }>(url(s.id, "/settings")), retry: false });
  const [at, setAt] = useState(0);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72" />;
  const file = q.data.files[at];
  if (!file) return <Empty title={t("gm.s.none")}>{t("gm.s.noneLead")}</Empty>;
  return (
    <>
      {q.data.files.length > 1 && <Tabs label={t("gm.tab.settings")} value={String(at)} options={q.data.files.map((f, i) => [String(i), f.path.split("/").pop()!] as const)} onChange={(v) => setAt(Number(v))} />}
      <Form key={file.path} s={s} file={file} first={at === 0} />
    </>
  );
}

function Form({ s, file, first }: { s: GameServer; file: GameFile; first: boolean }) {
  const t = useT();
  const { lang } = usePrefs();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [find, setFind] = useState("");
  const { known, others } = useMemo(() => {
    const has = new Map(file.settings.map((x) => [idOf(x), x]));
    const known: Row[] = (first ? (EXPLAINED[s.kind] ?? []) : []).flatMap((about) => {
      const x = has.get(idOf({ section: about.section ?? "", key: about.key }));
      if (x) return [{ ...x, about }];
      return about.usual !== undefined ? [{ section: about.section ?? "", key: about.key, value: about.usual, filled: false, about }] : [];
    });
    const seen = new Set(known.map(idOf));
    return { known, others: file.settings.filter((x) => !seen.has(idOf(x))) as Row[] };
  }, [file, first, s.kind]);
  const changes = Object.entries(draft).map(([k, value]) => ({ section: k.split("\n")[0]!, key: k.split("\n")[1]!, value }));
  const locked = file.stopFirst && s.state !== "offline";
  const save = useSend(
    () => api<GameFile>(url(s.id, "/settings"), { method: "PUT", body: { path: file.path, changes } }),
    [],
    (f) => {
      qc.setQueryData<{ files: GameFile[] }>(["game-settings", s.id], (d) => d && { files: d.files.map((x) => (x.path === f.path ? f : x)) });
      setDraft({});
      toast(t(s.state === "offline" ? "gm.s.saved" : "gm.s.savedLater"), { tone: "ok" });
    },
  );
  const set = (r: Row, v: string | null) =>
    setDraft((d) => {
      const { [idOf(r)]: _old, ...rest } = d;
      return v === null || v === r.value ? rest : { ...rest, [idOf(r)]: v };
    });
  const f = find.trim().toLowerCase();
  const row = (r: Row) => <Setting key={idOf(r)} r={r} lang={lang} value={draft[idOf(r)] ?? r.value} changed={idOf(r) in draft} disabled={locked} onChange={(v) => set(r, v)} />;
  const some = others.filter((r) => !f || r.key.toLowerCase().includes(f) || r.value?.toLowerCase().includes(f));
  return (
    <form onSubmit={(e) => (e.preventDefault(), changes.length && save.mutate())} className="max-w-3xl">
      {locked && <p className="panel mb-5 px-4 py-3 text-sm text-ember-400">{t("gm.s.stopFirst")}</p>}
      {known.length > 0 && <div>{known.map(row)}</div>}
      {others.length > 0 && (
        <details className="group mt-8" open={!known.length}>
          <summary className="title flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[17px] text-ivory-100">
            {t("gm.s.others")}
            <span className="num text-sm font-normal text-ivory-400">{others.length}</span>
          </summary>
          <p className="mb-3 mt-1 max-w-[60ch] text-[13.5px] leading-relaxed text-ivory-400">{t("gm.s.othersLead")}</p>
          <input className="field mb-2 sm:max-w-xs" type="search" placeholder={t("gm.s.find")} aria-label={t("gm.s.find")} value={find} onChange={(e) => setFind(e.target.value)} />
          {some.map(row)}
        </details>
      )}
      {changes.length > 0 && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-10 mt-6 lg:bottom-4">
          <div className="panel flex flex-wrap items-center justify-between gap-3 !bg-ink-900 px-4 py-3 shadow-lift">
            <p className="text-sm text-ivory-200">
              {t("gm.s.changes", { n: changes.length })} <span className="text-ivory-400">{t(s.state === "offline" ? "gm.s.kept" : "gm.s.later")}</span>
            </p>
            <span className="flex gap-2">
              <button type="button" className="pill-ghost" onClick={() => setDraft({})}>
                {t("server.cancel")}
              </button>
              <button className="pill-red" disabled={save.isPending || locked}>
                {t("gm.s.save")}
              </button>
            </span>
          </div>
        </div>
      )}
    </form>
  );
}

function Setting({ r, lang, value, changed, disabled, onChange }: { r: Row; lang: "fr" | "en"; value: string | null; changed: boolean; disabled: boolean; onChange: (v: string | null) => void }) {
  const t = useT();
  const [name, hint] = r.about?.[lang] ?? [r.key];
  const onOff = r.value !== null && /^(true|false)$/i.test(r.value);
  const numeric = !r.about?.options && (r.about?.min !== undefined || (r.value !== null && /^-?\d+(\.\d+)?$/.test(r.value) && !r.about));
  const label = r.about ? name : r.key;
  // As the file writes it: "true" in one game, "True" in another.
  const word = (v: boolean) => (/^[TF]/.test(r.value!) ? (v ? "True" : "False") : String(v));
  return (
    <div className="row flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5">
      <div className="min-w-0 flex-1 basis-56">
        <p className={`text-[15px] ${r.about ? "" : "break-all font-mono text-[13px]"} ${changed ? "text-ivory-50" : "text-ivory-100"}`}>
          {changed && <span className="mr-2 inline-block size-2 rounded-full bg-crimson-500 align-middle" aria-label={t("gm.s.changed")} />}
          {label}
        </p>
        {hint && <p className="mt-0.5 max-w-[52ch] text-[13px] leading-relaxed text-ivory-400">{hint}</p>}
      </div>
      {onOff ? (
        <Switch label={label} checked={/^true$/i.test(value!)} disabled={disabled} onChange={(v) => onChange(word(v))} />
      ) : r.about?.options ? (
        <select className="field w-full pr-8 sm:w-56" aria-label={label} disabled={disabled} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
          {!r.about.options.some(([v]) => v === value) && <option value={value ?? ""}>{value}</option>}
          {r.about.options.map(([v, fr, en]) => (
            <option key={v} value={v}>
              {lang === "fr" ? fr : en}
            </option>
          ))}
        </select>
      ) : numeric ? (
        <input
          className="field num w-32 text-right"
          type="number"
          step={r.about?.step ?? "any"}
          min={r.about?.min}
          max={r.about?.max}
          aria-label={label}
          disabled={disabled}
          value={value !== null && value !== "" && Number.isFinite(Number(value)) ? String(Number(value) === Number(r.value) ? Number(r.value) : value) : (value ?? "")}
          onChange={(e) => onChange(e.target.value === "" || Number(e.target.value) === Number(r.value) ? null : e.target.value)}
        />
      ) : (
        <input
          className="field w-full sm:w-72"
          type={r.value === null ? "password" : "text"}
          autoComplete={r.value === null ? "new-password" : "off"}
          aria-label={label}
          placeholder={r.value === null ? t(r.filled ? "gm.s.secret" : "gm.s.noSecret") : undefined}
          disabled={disabled}
          value={value ?? ""}
          onChange={(e) => onChange(r.value === null && !e.target.value ? null : e.target.value)}
        />
      )}
    </div>
  );
}

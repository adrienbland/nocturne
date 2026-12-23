import type { LearnLanguage, LearnLevel } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Choice } from "../Choice";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { Dialog, Field, SwitchRow } from "../../ui";
import { KNOWN, langKey, LEVELS, said, WITH_DECK } from "./api";

/** A language to add, or the settings of one. */
export function Setup({ language, taken = [], onClose, onDone, onRemoved, onPlacement }: { language?: LearnLanguage; onPlacement?: () => void; taken?: string[]; onClose: () => void; onDone: (l: LearnLanguage) => void; onRemoved?: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const free = KNOWN.filter(([, n]) => !taken.includes(n));
  const [code, setCode] = useState(language?.code ?? free[0]?.[0] ?? "other");
  const [other, setOther] = useState("");
  const [level, setLevel] = useState<LearnLevel>(language?.level ?? "B1");
  const [why, setWhy] = useState(language?.why ?? "");
  const [minutes, setMinutes] = useState(language?.minutes ?? 10);
  const [newPerDay, setNew] = useState(language?.newPerDay ?? 8);
  const [starter, setStarter] = useState(true);
  const [sure, setSure] = useState(false);
  const save = useMutation({
    mutationFn: () => {
      const common = { level, why: why.trim(), minutes, newPerDay };
      if (language) return api<LearnLanguage>(`/api/learn/languages/${language.id}`, { method: "PATCH", body: common });
      const name = code === "other" ? other.trim() : KNOWN.find(([c]) => c === code)![1];
      return api<LearnLanguage>("/api/learn/languages", { body: { ...common, name, code: code === "other" ? "xx" : code, starter: starter && WITH_DECK.has(code) } });
    },
    onSuccess: async (l) => {
      await qc.invalidateQueries({ queryKey: ["learn"] });
      onDone(l);
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/api/learn/languages/${language!.id}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: langKey });
      onRemoved?.();
    },
  });
  return (
    <Dialog title={language ? t("lang.settingsOf", { l: language.name }) : t("lang.add")} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        {!language && (
          <Field label={t("lang.which")}>
            <select className="field" value={code} onChange={(e) => setCode(e.target.value)}>
              {free.map(([c, n]) => (
                <option key={c} value={c}>
                  {n}
                </option>
              ))}
              <option value="other">{t("lang.other")}</option>
            </select>
          </Field>
        )}
        {code === "other" && !language && (
          <Field label={t("lang.otherName")}>
            <input className="field" required maxLength={40} value={other} onChange={(e) => setOther(e.target.value)} />
          </Field>
        )}
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t("lang.level")}</p>
          <Choice label={t("lang.level")} value={level} options={LEVELS.map((l) => [l, l] as const)} onChange={setLevel} className="w-full" />
          <p className="mt-2 text-[13px] text-ivory-400">
            {t(`lang.level.${level}`)}{" "}
            {onPlacement ? (
              <button type="button" className="link text-[13px]" onClick={onPlacement}>
                {t("lg.placeGo")}
              </button>
            ) : (
              WITH_DECK.has(code) && t("lg.placeLater")
            )}
          </p>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-ivory-200">{t("lang.minutes")}</p>
          <Choice label={t("lang.minutes")} value={minutes} options={[5, 10, 15, 20, 30].map((m) => [m, `${m} min`] as const)} onChange={setMinutes} />
        </div>
        <Field label={t("lang.newPerDay")} hint={t("lang.newPerDayHint")}>
          <input type="number" min={0} max={40} className="field w-28" value={newPerDay} onChange={(e) => setNew(Math.min(40, Math.max(0, Math.round(Number(e.target.value)))))} />
        </Field>
        <Field label={t("lang.why")} hint={t("lang.whyHint")}>
          <input className="field" maxLength={300} value={why} placeholder={t("lang.whyExample")} onChange={(e) => setWhy(e.target.value)} />
        </Field>
        {!language && WITH_DECK.has(code) && <SwitchRow label={t("lang.starter")} hint={t(`lang.starter.${code as "en" | "es" | "de"}`)} checked={starter} onChange={setStarter} />}
        {save.isError && (
          <p role="alert" className="text-sm text-crimson-400">
            {said(save.error, t("common.error"))}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button className="pill-red" disabled={save.isPending}>
            {t(language ? "lang.save" : "lang.addIt")}
          </button>
          {language &&
            (sure ? (
              <span className="flex flex-wrap items-center gap-2 text-sm text-ivory-300">
                {t("lang.removeSure", { n: language.words })}
                <button type="button" className="pill-line" onClick={() => remove.mutate()}>
                  {t("lang.removeYes")}
                </button>
              </span>
            ) : (
              <button type="button" className="link" onClick={() => setSure(true)}>
                {t("lang.remove")}
              </button>
            ))}
        </div>
      </form>
    </Dialog>
  );
}

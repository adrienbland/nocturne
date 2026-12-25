import type { LangLessonInfo, LangRun, LangTextInfo, LearnLanguage, LearnLevel } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { LoadError, Skeleton } from "../../ui";
import { Drawing } from "../../hall/Drawing";
import { PASSED, useLang, useOverview } from "./api";
import type { Wanted } from "./Exercise";
import { drawKind, KIND_BOX, type Kind } from "./travel/kinds";

/** What can be worked on by itself. Only what this language has. */
export function Practice({ language, chat, go, onStart }: { language: LearnLanguage; chat: boolean; go: (sub: string) => void; onStart: (w: Wanted) => void }) {
  const t = useT();
  const o = useOverview(language.id);
  const lessons = useLang<LangLessonInfo[]>(language.id, "lessons");
  const texts = useLang<LangTextInfo[]>(language.id, "texts");
  if (o.isError) return <LoadError onRetry={() => void o.refetch()} />;
  if (!o.data) return <Skeleton className="h-96" />;
  const { content, mistakesDue, placed } = o.data;
  const learnt = lessons.data?.filter((x) => (x.best ?? 0) >= PASSED).length ?? 0;
  const read = texts.data?.filter((x) => !x.own && x.best !== null).length ?? 0;
  const rows: [string, ReactNode, () => void][] = [
    ["mistakes", t(mistakesDue === 1 ? "lg.toRedo1" : mistakesDue ? "lg.toRedo" : "lg.pr.mistakes", { n: mistakesDue }), () => go("mistakes")],
    ["reading", content.texts ? t("lg.pr.reading", { n: read, m: content.texts }) : t("lg.pr.readingOwn"), () => go("read")],
    ...(content.lessons ? [["grammar", t("lg.pr.grammar", { n: learnt, m: content.lessons }), () => go("grammar")] as [string, ReactNode, () => void]] : []),
    ...(content.verbs ? [["verbs", t("lg.pr.verbs", { n: content.verbs }), () => go("verbs")] as [string, ReactNode, () => void]] : []),
    ["dictation", t("lg.pr.dictation"), () => onStart({ kind: "dictation" })],
    ...(chat || content.dialogues ? [["talk", t(chat ? "lg.pr.talk" : "lg.pr.dialogues"), () => go("talk")] as [string, ReactNode, () => void]] : []),
    ...(content.placement ? [["placement", placed ? t("lg.pr.placed", { l: placed.level }) : t("lg.pr.placement"), () => go("placement")] as [string, ReactNode, () => void]] : []),
  ];
  const able = rows.filter(([k]) => k !== "placement" && (k !== "mistakes" || mistakesDue));
  return (
    <ul className="kit">
      {rows.map(([kind, line, open]) => (
        <li key={kind}>
          <button className="kit-plate" onClick={open}>
            <span className="block overflow-hidden">
              <Drawing id={`kind-${kind}`} box={KIND_BOX} draw={drawKind(kind as Kind)} />
            </span>
            {kind === "mistakes" && mistakesDue > 0 && <span className="kit-badge num">{mistakesDue}</span>}
            <span className="block px-4 pb-4 pt-3">
              <span className="display block text-[clamp(1.12rem,4.6vw,1.5rem)] !leading-tight text-ivory-50">{t(`lg.kind.${kind as LangRun["kind"]}`)}</span>
              <span className={`num mt-1 block text-[14.5px] leading-snug ${kind === "mistakes" && mistakesDue ? "text-ivory-100" : "text-ivory-400"}`}>{line}</span>
            </span>
          </button>
        </li>
      ))}
      <li>
        <button className="kit-plate" onClick={() => able[Math.floor(Math.random() * able.length)]?.[2]()}>
          <span className="block overflow-hidden">
            <Drawing id="kind-surprise" box={KIND_BOX} draw={drawKind("surprise")} />
          </span>
          <span className="block px-4 pb-4 pt-3">
            <span className="display block text-[clamp(1.12rem,4.6vw,1.5rem)] !leading-tight text-ivory-50">{t("trip.surprise")}</span>
            <span className="mt-1 block text-[14.5px] leading-snug text-ivory-400">{t("trip.surpriseLead")}</span>
          </span>
        </button>
      </li>
    </ul>
  );
}

const LEVEL_KEYS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;

/** Before the test: what it is, and what the last one said. */
export function PlacementIntro({ language, onStart }: { language: LearnLanguage; onStart: () => void }) {
  const t = useT();
  const o = useOverview(language.id);
  const placed = o.data?.placed;
  return (
    <section className="max-w-2xl">
      <h2 className="display text-[clamp(2rem,5vw,3.4rem)] leading-[1.04] text-ivory-50">{t("lg.kind.placement")}</h2>
      <p className="voice mt-4 text-[19px] text-ivory-100">{t("lg.placeLead")}</p>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-ivory-400">{t("lg.placeRules")}</p>
      {placed && <p className="mt-5 text-[15px] text-ivory-200">{t("lg.placeLast", { l: placed.level, d: new Date(`${placed.date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "long" }) })}</p>}
      <button className="pill-red mt-8 h-11 px-6" onClick={onStart}>
        {t("lg.placeStart")}
      </button>
    </section>
  );
}

export function PlacementResult({ run, language, onLeave }: { run: LangRun; language: LearnLanguage; onLeave: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const level = run.level as LearnLevel;
  const take = useMutation({
    mutationFn: () => api(`/api/learn/languages/${language.id}`, { method: "PATCH", body: { level } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["learn"] });
      onLeave();
    },
  });
  const same = level === language.level;
  return (
    <section className="paper dealt-card mx-auto max-w-2xl">
      <p className="text-sm text-ivory-400">{t("lg.placeFound")}</p>
      <p className="figure mt-2 text-[clamp(6rem,22vw,11rem)] leading-[.85] text-ivory-50">{level}</p>
      <p className="voice mt-6 text-[19px] text-ivory-100">{t(`lang.level.${LEVEL_KEYS.find((l) => l === level) ?? "A1"}`)}</p>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-ivory-400">
        {t("lg.placeScore", { n: run.right, m: run.scored })} {level === "C1" && t("lg.placeTop")}
      </p>
      <div className="mt-8 flex flex-wrap gap-2">
        {same ? (
          <button className="pill-red h-11 px-6" autoFocus onClick={onLeave}>
            {t("lg.placeSame")}
          </button>
        ) : (
          <>
            <button className="pill-red h-11 px-6" autoFocus disabled={take.isPending} onClick={() => take.mutate()}>
              {t("lg.placeTake", { l: level })}
            </button>
            <button className="pill-line h-11" onClick={onLeave}>
              {t("lg.placeKeep", { l: language.level })}
            </button>
          </>
        )}
      </div>
      {take.isError && (
        <p role="alert" className="mt-4 text-sm text-crimson-400">
          {t("common.error")}
        </p>
      )}
    </section>
  );
}

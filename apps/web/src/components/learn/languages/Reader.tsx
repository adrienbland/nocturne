import type { LangText, LangTextInfo, LangTranslation, LearnLanguage } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Dialog, Field, LoadError, Skeleton, Switch } from "../../ui";
import { Choice } from "../Choice";
import { LEVELS, said, useLang } from "./api";
import { SoundIcon, SpeakButton } from "./Session";
import { hush, say, SLOW, useVoice } from "./speech";

/** Texts by level, one's own first. */
export function Texts({ language, onOpen }: { language: LearnLanguage; onOpen: (id: string) => void }) {
  const t = useT();
  const q = useLang<LangTextInfo[]>(language.id, "texts");
  const [adding, setAdding] = useState(false);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const own = q.data.filter((x) => x.own);
  const groups = [...(own.length ? [[t("lg.ownTexts"), own] as const] : []), ...LEVELS.map((l) => [l, q.data.filter((x) => x.level === l)] as const).filter(([, l]) => l.length)];
  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <p className="voice max-w-[40ch] text-[19px] text-ivory-100">{t(q.data.some((x) => !x.own) ? "lg.readLead" : "lg.readLeadOwn")}</p>
        <button className="pill-line" onClick={() => setAdding(true)}>
          {t("lg.addText")}
        </button>
      </div>
      {groups.map(([name, texts]) => (
        <section key={name} className="mb-8 grid gap-x-8 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
          <h2 className={`figure py-3 text-[1.75rem] ${name === language.level ? "text-ivory-50" : "text-ivory-500"}`}>{name}</h2>
          <ul>
            {texts.map((x) => (
              <li key={x.id} className="row">
                <button className="flex min-h-14 w-full items-center gap-4 py-2.5 text-left hover:bg-ivory-100/[.03]" onClick={() => onOpen(x.id)}>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-ivory-50" lang={language.code}>
                      {x.title}
                    </span>
                    {x.french && <span className="block text-[13px] text-ivory-400">{x.french}</span>}
                  </span>
                  <span className={`num shrink-0 text-[13px] ${x.best === null ? "text-ivory-500" : "text-sage-400"}`}>{x.best === null ? t("lg.words", { n: x.words }) : t("lg.readDone")}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {adding && <AddText language={language} onClose={() => setAdding(false)} onDone={onOpen} />}
    </>
  );
}

function AddText({ language, onClose, onDone }: { language: LearnLanguage; onClose: () => void; onDone: (id: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const add = useMutation({
    mutationFn: () => api<LangTextInfo>(`/api/lang/${language.id}/texts`, { body: { title: title.trim(), text } }),
    onSuccess: (x) => (void qc.invalidateQueries({ queryKey: ["learn", "lang", language.id] }), onDone(x.id)),
  });
  return (
    <Dialog title={t("lg.addText")} onClose={onClose} wide>
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), add.mutate())}>
        <p className="text-sm leading-relaxed text-ivory-300">{t("lg.addTextLead")}</p>
        <Field label={t("lg.textTitle")} hint={t("lang.whyHint")}>
          <input className="field" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <textarea className="field h-56 py-2.5 text-[15px]" lang={language.code} required minLength={20} maxLength={12000} value={text} onChange={(e) => setText(e.target.value)} aria-label={t("lang.way.text")} />
        {add.isError && (
          <p role="alert" className="text-sm text-crimson-400">
            {said(add.error, t("common.error"))}
          </p>
        )}
        <button className="pill-red" disabled={text.trim().length < 20 || add.isPending}>
          {t("lg.read")}
        </button>
      </form>
    </Dialog>
  );
}

/** Where a word stands: paragraph, sentence, piece. */
type At = { p: number; s: number; w: number };
const same = (a: At | null, p: number, s: number, w: number) => a?.p === p && a.s === s && a.w === w;

/** On a phone the card comes from below: the word must not end up behind it. */
const inSight = (el: HTMLElement | null) => {
  if (el && window.innerWidth < 1024 && (el.getBoundingClientRect().bottom > window.innerHeight * 0.55 || el.getBoundingClientRect().top < 90)) el.scrollIntoView({ block: "center", behavior: "smooth" });
};

/** One text: touch a word for its meaning, listen, answer the questions. */
export function Reader({ language, id, chat, onQuestions, onRemoved, extra }: { language: LearnLanguage; id: string; chat: boolean; onQuestions: (seconds: number) => void; onRemoved?: () => void; extra?: React.ReactNode }) {
  const t = useT();
  const qc = useQueryClient();
  const voice = useVoice(language.code);
  const q = useLang<LangText>(language.id, `texts/${id}`);
  const [at, setAt] = useState<At | null>(null);
  const [french, setFrench] = useState(false);
  const [slow, setSlow] = useState(false);
  /** The sentence being read aloud, counted over the whole text. */
  const [reading, setReading] = useState<number | null>(null);
  const since = useRef(Date.now());
  const remove = useMutation({
    mutationFn: () => api(`/api/lang/${language.id}/texts/${id}`, { method: "DELETE" }),
    onSuccess: () => (void qc.invalidateQueries({ queryKey: ["learn", "lang", language.id] }), onRemoved?.()),
  });
  const flat = q.data?.paragraphs.flat() ?? [];
  useEffect(() => {
    if (reading === null || !flat[reading]) return;
    let on = true;
    say(flat[reading].text, voice, { rate: slow ? SLOW : 0.95, onEnd: () => on && setReading(reading + 1 < flat.length ? reading + 1 : null) });
    return () => {
      on = false;
    };
  }, [reading, slow]);
  useEffect(() => () => void hush(), []);
  if (q.isError) return <LoadError onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const x = q.data;
  const words = x.paragraphs.flatMap((p, pi) => p.flatMap((s, si) => s.pieces.flatMap((w, wi) => (w.g === undefined ? [] : [{ p: pi, s: si, w: wi }]))));
  const step = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (e.key === "Escape" && at) return (e.stopPropagation(), setAt(null));
    if (!d) return;
    e.preventDefault();
    const now = words.findIndex((w) => same(at, w.p, w.s, w.w));
    setAt(words[now < 0 ? 0 : Math.min(words.length - 1, Math.max(0, now + d))]!);
  };
  const sentence = at && x.paragraphs[at.p]![at.s]!;
  const piece = at && sentence!.pieces[at.w]!;
  let n = -1;
  return (
    <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <article className="min-w-0">
        <h2 className="display max-w-[18ch] text-[clamp(2rem,5vw,3.4rem)] leading-[1.04] text-ivory-50" lang={language.code}>
          {x.title}
        </h2>
        <p className="num mt-3 text-sm text-ivory-400">{[x.french, x.level, t("lg.words", { n: x.words })].filter(Boolean).join(", ")}</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          {voice && (
            <div className="flex items-center gap-2">
              <button className={reading === null ? "pill-ivory h-11 px-5" : "pill-line h-11 px-5"} onClick={() => (reading === null ? setReading(0) : (setReading(null), hush()))}>
                <SoundIcon />
                {t(reading === null ? "lang.listen" : "lg.stopVoice")}
              </button>
              <Choice label={t("lg.speed")} value={slow ? "slow" : "normal"} options={[["normal", t("lg.normal")] as const, ["slow", t("lg.slow")] as const]} onChange={(v) => setSlow(v === "slow")} />
            </div>
          )}
          {flat.some((s) => s.translation) && (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ivory-300">
              <Switch checked={french} onChange={setFrench} label={t("lg.showFrench")} />
              {t("lg.showFrench")}
            </label>
          )}
        </div>
        <div tabIndex={0} onKeyDown={step} aria-label={t("lg.textLabel")} className="mt-8 max-w-[62ch] space-y-6 rounded-sm text-[19px] leading-[1.85] text-ivory-100 focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-8 focus-visible:outline-ink-600">
          {x.paragraphs.map((p, pi) => (
            <div key={pi}>
              <p lang={language.code}>
                {p.map((s, si) => {
                  n++;
                  return (
                    <span key={si} className={`transition-colors ${reading === n ? "bg-ivory-100/[.12] text-ivory-50" : ""}`}>
                      {s.pieces.map((w, wi) =>
                        w.g === undefined ? (
                          w.t
                        ) : (
                          <span
                            key={wi}
                            ref={same(at, pi, si, wi) ? inSight : undefined}
                            onClick={() => setAt(same(at, pi, si, wi) ? null : { p: pi, s: si, w: wi })}
                            className={`cursor-pointer rounded-[3px] py-1 decoration-1 underline-offset-[6px] ${same(at, pi, si, wi) ? "bg-ivory-100 text-ink-950" : at && w.g !== null && at.p === pi && at.s === si && piece?.g === w.g ? "bg-ivory-100/[.18]" : "hover:underline hover:decoration-ivory-500"}`}
                          >
                            {w.t}
                          </span>
                        ),
                      )}{" "}
                    </span>
                  );
                })}
              </p>
              {french && <p className="mt-1.5 text-[15px] leading-relaxed text-ivory-400">{p.map((s) => s.translation).join(" ")}</p>}
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-ink-700 pt-6">
          {x.questions > 0 && (
            <button className="pill-red h-11 px-6" onClick={() => (hush(), onQuestions(Math.round((Date.now() - since.current) / 1000)))}>
              {t(x.own ? "lg.missingWords" : "lg.questions", { n: x.questions })}
            </button>
          )}
          {extra}
          {x.own && onRemoved && (
            <button className="link ml-auto" onClick={() => remove.mutate()}>
              {t("lg.removeText")}
            </button>
          )}
        </div>
      </article>
      <aside className="max-lg:sticky max-lg:bottom-[calc(var(--bar-h,0px)+.75rem)] max-lg:z-20 max-lg:mt-6">
        {at && sentence && piece ? (
          <WordCard
            key={`${at.p}.${at.s}.${at.w}`}
            language={language}
            chat={chat}
            voice={voice}
            word={piece.t}
            gloss={piece.g === null || piece.g === undefined ? null : x.glosses[piece.g]!}
            sentence={sentence.text}
            french={sentence.translation}
            onClose={() => setAt(null)}
          />
        ) : (
          <p className="hidden pt-2 text-sm leading-relaxed text-ivory-400 lg:block">{t("lg.touchWord")}</p>
        )}
      </aside>
      {!at && <p className="mt-6 text-sm text-ivory-400 lg:hidden">{t("lg.touchWord")}</p>}
    </div>
  );
}

function WordCard({ language, chat, voice, word, gloss, sentence, french, onClose }: { language: LearnLanguage; chat: boolean; voice: SpeechSynthesisVoice | null; word: string; gloss: { term: string; translation: string } | null; sentence: string; french: string; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const [whole, setWhole] = useState(false);
  const [mine, setMine] = useState("");
  const ask = useMutation({ mutationFn: (term: string) => api<LangTranslation>(`/api/lang/${language.id}/translate`, { body: { term, sentence } }) });
  const known = gloss ?? (ask.data?.translation ? { term: ask.data.term, translation: ask.data.translation } : null);
  const inFrench = french || ask.data?.sentence || "";
  const add = useMutation({
    mutationFn: () =>
      api<{ added: number }>(`/api/learn/languages/${language.id}/words`, {
        body: { source: "text", words: [{ term: known?.term ?? word, translation: (known?.translation ?? mine).slice(0, 200), example: sentence.slice(0, 500), exampleTranslation: inFrench.slice(0, 500) }] },
      }),
    onSuccess: (r) => {
      toast(t(r.added ? "lang.cardMade" : "lang.cardThere"));
      // The words and the counts, not the text being read.
      for (const key of [["learn", "languages"], ["learn", "words"], ["learn", "lang", language.id, "overview"]]) void qc.invalidateQueries({ queryKey: key });
    },
  });
  const failure = add.error ?? ask.error;
  return (
    <div className="panel bg-ink-900 px-4 py-4 shadow-lift lg:sticky lg:top-24" role="status">
      <div className="flex items-start gap-1">
        <div className="min-w-0 flex-1">
          <p className="title break-words text-xl text-ivory-50" lang={language.code}>
            {known?.term ?? word}
          </p>
          {known && <p className="mt-0.5 text-[16px] text-ivory-200">{known.translation}</p>}
        </div>
        <SpeakButton text={word} voice={voice} whole />
        <button className="pill-ghost size-10 shrink-0 px-0" onClick={onClose} aria-label={t("common.close")}>
          <svg viewBox="0 0 16 16" className="size-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
      {!known && (
        <div className="mt-2">
          {chat && !ask.isError ? (
            <button className="pill-line" disabled={ask.isPending} onClick={() => ask.mutate(word)}>
              {t(ask.isPending ? "lg.translating" : "lg.translate")}
            </button>
          ) : (
            <p className="text-[13px] text-ivory-400">{t("lg.noGloss")}</p>
          )}
          <input className="field mt-2" maxLength={200} value={mine} onChange={(e) => setMine(e.target.value)} placeholder={t("lg.ownGloss")} aria-label={t("lg.ownGloss")} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={add.isSuccess ? "pill-line" : "pill-red"} disabled={add.isPending || add.isSuccess || (!known && !mine.trim())} onClick={() => add.mutate()}>
          {t(add.isSuccess ? "lang.cardDone" : "lg.addCard")}
        </button>
        {(inFrench || chat) && !whole && (
          <button
            className="pill-ghost"
            onClick={() => {
              setWhole(true);
              if (!inFrench && !ask.isPending) ask.mutate("");
            }}
          >
            {t("lg.sentence")}
          </button>
        )}
      </div>
      {whole && <p className="mt-3 text-[15px] leading-relaxed text-ivory-300">{inFrench || (ask.isPending ? t("lg.translating") : "")}</p>}
      {failure && (
        <p role="alert" className="mt-3 text-sm text-crimson-400">
          {said(failure, t("common.error"))}
        </p>
      )}
    </div>
  );
}

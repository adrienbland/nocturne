import type { LearnLanguage, TalkCorrection, TalkReply } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Empty } from "../../ui";
import { said } from "./api";
import { SpeakButton } from "./Session";
import { useVoice } from "./speech";

interface Line {
  role: "user" | "assistant";
  content: string;
  corrections?: TalkCorrection[];
}
interface Saved {
  situation: string;
  lines: Line[];
}
/** Given to the model in French, shown in the user's language. */
const SITUATIONS = {
  standup: "le point quotidien d'une équipe de développement ; tu es un collègue qui demande ce qui a été fait hier, ce qui est prévu aujourd'hui et ce qui bloque",
  interview: "un entretien d'embauche pour un poste de développeur dans une entreprise internationale ; tu es le recruteur",
  review: "une relecture de code entre collègues ; tu as des questions et des propositions sur le code de l'étudiant",
  client: "un appel avec un client mécontent d'un retard de livraison ; tu es le client, poli mais ferme",
  smalltalk: "la pause café avec un nouveau collègue étranger ; tu es ce collègue",
  restaurant: "au restaurant ; tu es le serveur ou la serveuse",
  hotel: "l'arrivée à l'hôtel, avec un petit problème de réservation ; tu es à la réception",
} as const;
type SituationId = keyof typeof SITUATIONS;

/** Practice in a chosen situation. The other person never leaves the role: corrections stay beside. */
export function Talk({ language, chat }: { language: LearnLanguage; chat: boolean }) {
  const t = useT();
  const qc = useQueryClient();
  const voice = useVoice(language.code);
  const key = `nocturne.talk.${language.id}`;
  const [state, setState] = useState<Saved | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? "null") as Saved | null;
    } catch {
      return null;
    }
  });
  const [own, setOwn] = useState("");
  const [draft, setDraft] = useState("");
  const [carded, setCarded] = useState<ReadonlySet<string>>(new Set());
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    try {
      if (state) sessionStorage.setItem(key, JSON.stringify(state));
      else sessionStorage.removeItem(key);
    } catch {
      /* no storage: the conversation lasts as long as the page */
    }
  }, [state, key]);

  const ask = useMutation({
    mutationFn: (s: Saved) =>
      api<TalkReply>(`/api/learn/languages/${language.id}/talk`, { body: { situation: s.situation, messages: s.lines.slice(-20).map(({ role, content }) => ({ role, content })) } }),
    onSuccess: (r, s) => {
      const lines = s.lines.map((l, i) => (i === s.lines.length - 1 && l.role === "user" ? { ...l, corrections: r.corrections } : l));
      setState({ ...s, lines: [...lines, { role: "assistant", content: r.reply }] });
      setTimeout(() => (end.current?.scrollIntoView({ block: "nearest" }), input.current?.focus({ preventScroll: true })), 30);
    },
  });
  const card = useMutation({
    mutationFn: (c: TalkCorrection) =>
      api<{ added: number }>(`/api/learn/languages/${language.id}/words`, { body: { source: "mistake", words: [{ term: c.right.slice(0, 120), translation: (c.meaning || c.why).slice(0, 200) }] } }),
    onSuccess: (r, c) => {
      setCarded(new Set([...carded, c.right]));
      toast(t(r.added ? "lang.cardMade" : "lang.cardThere"));
      void qc.invalidateQueries({ queryKey: ["learn"] });
    },
    onError: (e) => toast(said(e, t("common.error")), { tone: "err" }),
  });
  const start = (situation: string) => {
    const s = { situation, lines: [] };
    setState(s);
    ask.mutate(s);
  };
  const send = () => {
    const content = draft.trim();
    if (!content || ask.isPending || !state) return;
    const s = { ...state, lines: [...state.lines, { role: "user" as const, content }] };
    setDraft("");
    setState(s);
    ask.mutate(s);
  };

  if (!chat) return <Empty title={t("lang.talkOff")}>{t("lang.noChat")}</Empty>;
  if (!state)
    return (
      <section className="max-w-3xl">
        <p className="voice text-[19px] text-ivory-100">{t("lang.talkLead", { l: language.name.toLocaleLowerCase("fr"), v: language.level })}</p>
        <ul className="mt-6">
          {(Object.keys(SITUATIONS) as SituationId[]).map((id) => (
            <li key={id} className="row">
              <button className="flex min-h-16 w-full flex-col items-start justify-center py-2.5 text-left hover:bg-ivory-100/[.03]" onClick={() => start(SITUATIONS[id])}>
                <span className="font-semibold text-ivory-50">{t(`lang.sit.${id}`)}</span>
                <span className="text-[13px] text-ivory-400">{t(`lang.sit.${id}.hint`)}</span>
              </button>
            </li>
          ))}
        </ul>
        <form className="mt-5 flex gap-2" onSubmit={(e) => (e.preventDefault(), own.trim() && start(own.trim()))}>
          <input className="field" maxLength={300} value={own} onChange={(e) => setOwn(e.target.value)} placeholder={t("lang.sitOwn")} aria-label={t("lang.sitOwn")} />
          <button className="pill-line h-10" disabled={!own.trim()}>
            {t("lang.start")}
          </button>
        </form>
      </section>
    );
  return (
    <section className="max-w-3xl">
      <div className="space-y-6" aria-live="polite">
        {state.lines.map((l, i) =>
          l.role === "assistant" ? (
            <div key={i} className="flex items-start gap-2">
              <p className="voice max-w-[52ch] flex-1 text-[19px] text-ivory-50" lang={language.code}>
                {l.content}
              </p>
              <SpeakButton text={l.content} voice={voice} />
            </div>
          ) : (
            <div key={i} className="ml-auto max-w-[85%] sm:max-w-[70%]">
              <p className="rounded-lg bg-ivory-100/[.08] px-4 py-3 text-[15px] leading-relaxed text-ivory-100" lang={language.code}>
                {l.content}
              </p>
              {l.corrections?.map((c, j) => (
                <div key={j} className="mt-2 border-l-2 border-ember-400 pl-3 text-sm leading-relaxed">
                  <p lang={language.code}>
                    <span className="text-ivory-400 line-through">{c.wrong}</span> <span className="font-semibold text-ivory-50">{c.right}</span>
                  </p>
                  {c.why && <p className="text-[13px] text-ivory-400">{c.why}</p>}
                  <button className="link mt-0.5 text-[13px] disabled:opacity-50" disabled={carded.has(c.right) || card.isPending} onClick={() => card.mutate(c)}>
                    {t(carded.has(c.right) ? "lang.cardDone" : "lang.makeCard")}
                  </button>
                </div>
              ))}
              {l.corrections?.length === 0 && <p className="mt-1.5 text-right text-[13px] text-sage-400">{t("lang.noMistake")}</p>}
            </div>
          ),
        )}
        {ask.isPending && <p className="animate-breathe text-sm text-ivory-400">{t("lang.answering")}</p>}
      </div>
      {ask.isError && (
        <p role="alert" className="mt-5 text-sm text-crimson-400">
          {said(ask.error, t("common.error"))}{" "}
          <button className="link" onClick={() => ask.mutate(state)}>
            {t("common.retry")}
          </button>
        </p>
      )}
      <form className="mt-8 flex items-end gap-2" onSubmit={(e) => (e.preventDefault(), send())}>
        <textarea
          ref={input}
          rows={2}
          maxLength={1500}
          lang={language.code}
          className="field h-auto resize-none py-2.5 text-[15px]"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.preventDefault(), send())}
          placeholder={t("lang.yourTurn")}
          aria-label={t("lang.yourTurn")}
        />
        <button className="pill-red h-11" disabled={!draft.trim() || ask.isPending}>
          {t("lang.send")}
        </button>
      </form>
      <p className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-ivory-500">
        {t("lang.talkNote")}
        <button className="link text-[13px]" onClick={() => (ask.reset(), setState(null))}>
          {t("lang.otherSituation")}
        </button>
      </p>
      <div ref={end} />
    </section>
  );
}

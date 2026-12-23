import type { LangDialogueInfo, LearnLanguage, TalkCorrection, TalkReply, XpChange } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { emitXp } from "../../../lib/xp";
import { Empty } from "../../ui";
import { refresh, said, useLang } from "./api";
import type { Wanted } from "./Exercise";
import { SpeakButton } from "./Session";
import { useVoice } from "./speech";

interface Line {
  role: "user" | "assistant";
  content: string;
  corrections?: TalkCorrection[];
}
interface Saved {
  /** Its name on the page. */
  title?: string;
  since?: number;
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
  support: "l'assistance informatique d'une entreprise ; tu es un utilisateur dont l'ordinateur ne se connecte plus au réseau, et l'étudiant est le technicien qui t'aide pas à pas",
  meeting: "une réunion d'équipe où l'étudiant présente l'avancement de son projet ; tu es le chef de projet, tu demandes des précisions sur les délais et les risques",
  trip: "à la gare, un train vient d'être supprimé ; tu travailles au guichet et tu proposes d'autres solutions",
  doctor: "une consultation chez le médecin ; tu es le médecin, tu interroges sur les symptômes puis tu donnes des conseils",
  hotel: "l'arrivée à l'hôtel, avec un petit problème de réservation ; tu es à la réception",
} as const;
type SituationId = keyof typeof SITUATIONS;

/** Practice in a chosen situation. The other person never leaves the role: corrections stay beside. */
export function Talk({ language, chat, onStart, onDone }: { language: LearnLanguage; chat: boolean; onStart: (w: Wanted) => void; onDone: () => void }) {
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

  // Leaving the wait does not stop the model: its answer is kept by the server and found again if the same thing is sent.
  const leave = useRef<(() => void) | null>(null);
  const ask = useMutation({
    mutationFn: (s: Saved) =>
      Promise.race([
        api<TalkReply>(`/api/learn/languages/${language.id}/talk`, { body: { situation: s.situation, messages: s.lines.slice(-20).map(({ role, content }) => ({ role, content })) } }),
        new Promise<never>((_, no) => (leave.current = () => no(new Left()))),
      ]),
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
  const cancel = () => {
    leave.current?.();
    ask.reset();
    if (!state) return;
    // One's own sentence goes back in the field.
    const last = state.lines[state.lines.length - 1];
    if (last?.role === "user") (setDraft(last.content), setState({ ...state, lines: state.lines.slice(0, -1) }));
    else if (!state.lines.length) setState(null);
  };
  const turns = state?.lines.filter((l) => l.role === "user" && l.corrections) ?? [];
  const finish = useMutation({
    mutationFn: () =>
      api<{ rpg: XpChange | null }>(`/api/lang/${language.id}/talk-done`, {
        body: { title: (state!.title ?? state!.situation).slice(0, 120), turns: turns.length, clean: turns.filter((l) => !l.corrections!.length).length, seconds: Math.min(7200, Math.round((Date.now() - (state!.since ?? Date.now())) / 1000)) },
      }),
    onSuccess: (r) => {
      emitXp(r.rpg);
      refresh(qc);
      setState(null);
      toast(t("lg.talkCounted"));
      onDone();
    },
    onError: (e) => toast(said(e, t("common.error")), { tone: "err" }),
  });
  const start = (situation: string, title = situation) => {
    const s = { situation, title, since: Date.now(), lines: [] };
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

  const written = <Dialogues language={language} alone={!chat} onStart={onStart} />;
  if (!chat) return written;
  if (!state)
    return (
      <section className="max-w-3xl">
        <p className="voice text-[19px] text-ivory-100">{t("lang.talkLead", { l: language.name.toLocaleLowerCase("fr"), v: language.level })}</p>
        <ul className="mt-6">
          {(Object.keys(SITUATIONS) as SituationId[]).map((id) => (
            <li key={id} className="row">
              <button className="flex min-h-16 w-full flex-col items-start justify-center py-2.5 text-left hover:bg-ivory-100/[.03]" onClick={() => start(SITUATIONS[id], t(`lang.sit.${id}`))}>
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
        <div className="mt-14">{written}</div>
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
              <SpeakButton text={l.content} voice={voice} whole />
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
        {ask.isPending && <Waiting onCancel={cancel} />}
      </div>
      {ask.isError && !(ask.error instanceof Left) && (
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
      {turns.length >= 4 && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
          <button className="pill-line" disabled={finish.isPending || ask.isPending} onClick={() => finish.mutate()}>
            {t("lg.talkEnd")}
          </button>
          <span className="text-[13px] text-ivory-400">{t("lg.talkEndHint")}</span>
        </div>
      )}
      <p className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-ivory-500">
        {t("lang.talkNote")}
        <button className="link text-[13px]" onClick={() => (leave.current?.(), ask.reset(), setState(null))}>
          {t("lang.otherSituation")}
        </button>
      </p>
      <div ref={end} />
    </section>
  );
}

/** The user stopped waiting. */
class Left extends Error {}

/** How long it has been, so that a slow model does not look like a dead page. */
function Waiting({ onCancel }: { onCancel: () => void }) {
  const t = useT();
  const [s, setS] = useState(0);
  useEffect(() => {
    const w = setInterval(() => setS((n) => n + 1), 1000);
    return () => clearInterval(w);
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ivory-400">
      <p>{t(s < 12 ? "lang.answering" : "lg.slowModel")}</p>
      {s >= 5 && (
        <span className="num" aria-hidden="true">
          {s} s
        </span>
      )}
      <button type="button" className="pill-ghost" onClick={onCancel}>
        {t("lg.cancel")}
      </button>
    </div>
  );
}

/** Written role plays: they need no model. */
function Dialogues({ language, alone, onStart }: { language: LearnLanguage; alone: boolean; onStart: (w: Wanted) => void }) {
  const t = useT();
  const q = useLang<LangDialogueInfo[]>(language.id, "dialogues");
  if (!q.data) return null;
  if (!q.data.length) return alone ? <Empty title={t("lang.talkOff")}>{t("lang.noChat")}</Empty> : null;
  return (
    <section className="max-w-3xl">
      {alone ? <p className="voice text-[19px] text-ivory-100">{t("lg.dialoguesAlone")}</p> : <h2 className="title text-[19px] text-ivory-50">{t("lg.dialogues")}</h2>}
      <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-ivory-400">{t("lg.dialoguesLead")}</p>
      <ul className="mt-4">
        {q.data.map((d) => (
          <li key={d.id} className="row">
            <button className="flex min-h-16 w-full items-center gap-4 py-2.5 text-left hover:bg-ivory-100/[.03]" onClick={() => onStart({ kind: "dialogue", ref: d.id })}>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ivory-50">{d.title}</span>
                <span className="block text-[13px] text-ivory-400">{d.scene}</span>
              </span>
              <span className={`num shrink-0 text-[13px] ${d.best === null ? "text-ivory-500" : "text-sage-400"}`}>{d.best === null ? d.level : t("lg.played")}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

import type { ImportPreview, LearnLanguage, LearnWord, NewWord, WordSource } from "@nocturne/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useEffect, useState, type ReactNode } from "react";
import { Choice } from "../Choice";
import { useT } from "../../../i18n";
import { api } from "../../../lib/api";
import { toast } from "../../../lib/menu";
import { Dialog, Empty, Field, LoadError, Skeleton } from "../../ui";
import { said, useOverview, useWords, type WordFilter } from "./api";
import { Packs } from "./Packs";
import { SpeakButton } from "./Session";
import { hush, say, useVoice } from "./speech";

const PAGE = 60;

export function Words({ language, chat, first }: { language: LearnLanguage; chat: boolean; first?: WordFilter }) {
  const t = useT();
  const voice = useVoice(language.code);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<WordFilter>(first ?? "all");
  const [offset, setOffset] = useState(0);
  const [edit, setEdit] = useState<LearnWord | null>(null);
  const [adding, setAdding] = useState(false);
  const [packs, setPacks] = useState(false);
  const hasPacks = !!useOverview(language.id).data?.content.packs;
  const search = useDeferredValue(q);
  const list = useWords(language.id, search, filter, offset);
  // The page read aloud, one word after the other; the slip being said is ringed.
  const [saying, setSaid] = useState<number | string | null>(null);
  const stop = () => (hush(), setSaid(null));
  const read = (words: LearnWord[], i: number) => {
    const w = words[i];
    if (!w) return setSaid(null);
    setSaid(w.id);
    say(w.term.replace(/\s*\([^)]*\)/g, "").split(/\s*[/;]\s*/)[0]!, voice, { onEnd: () => setTimeout(() => read(words, i + 1), 450) });
  };
  useEffect(stop, [q, filter, offset]);
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <input className="field w-full sm:w-64" type="search" placeholder={t("lang.search")} aria-label={t("lang.search")} value={q} onChange={(e) => (setQ(e.target.value), setOffset(0))} />
        <div className="scrollbar-none max-w-full overflow-x-auto">
          <Choice
            label={t("lang.filter")}
            value={filter}
            options={(["all", "learning", "fresh", "leech"] as const).map((f) => [f, t(`lang.filter.${f}`)] as const)}
            onChange={(f) => (setFilter(f), setOffset(0))}
          />
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {hasPacks && (
            <button className="pill-line" onClick={() => setPacks(true)}>
              {t("lg.packs")}
            </button>
          )}
          <button className="pill-red" onClick={() => setAdding(true)}>
            {t("lang.addWords")}
          </button>
        </div>
      </div>
      {filter === "leech" && <p className="mb-4 max-w-[64ch] text-sm leading-relaxed text-ivory-300">{t("lang.leechLead")}</p>}
      {list.isError ? (
        <LoadError onRetry={() => void list.refetch()} />
      ) : !list.data ? (
        <Skeleton className="h-80" />
      ) : !list.data.words.length ? (
        <Empty compact title={t(q ? "lang.noMatch" : filter === "leech" ? "lang.noLeech" : "lang.noWords")} />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="max-w-[60ch] text-[14.5px] leading-relaxed text-ivory-400">{t("trip.edge")}</p>
            {voice && (
              <button className="pill-line" aria-pressed={!!saying} onClick={() => (saying ? stop() : read(list.data.words, 0))}>
                {t(saying ? "trip.sayStop" : "trip.sayAll")}
              </button>
            )}
          </div>
          <ul className="slips">
            {list.data.words.map((w) => (
              <li key={w.id} className="slip-word" data-state={stateOf(w)} data-said={saying === w.id || undefined}>
                <button className="min-h-[4.6rem] min-w-0 flex-1 px-3.5 py-2.5 text-left" onClick={() => setEdit(w)}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words text-[17px] font-bold leading-snug" lang={language.code}>
                      {w.term}
                    </span>
                    <span className="num shrink-0 text-[12.5px] text-[#6b5531]">
                      {w.leech ? t("lang.state.leech") : w.fresh ? t("lang.state.fresh") : w.known ? t("lang.state.known") : when(w.due, t)}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[15px] leading-snug text-[#4a3820]">{w.translation}</span>
                  {w.example && (
                    <span className="mt-1 block truncate text-[13.5px] text-[#6b5531]" lang={language.code}>
                      {w.example}
                    </span>
                  )}
                </button>
                <SpeakButton text={w.term} voice={voice} />
              </li>
            ))}
          </ul>
        </>
      )}
      {list.data && list.data.total > PAGE && (
        <div className="num mt-5 flex items-center justify-between text-sm text-ivory-400">
          <button className="pill-line" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
            {t("lang.prev")}
          </button>
          <span>{t("lang.range", { a: offset + 1, b: Math.min(list.data.total, offset + PAGE), n: list.data.total })}</span>
          <button className="pill-line" disabled={offset + PAGE >= list.data.total} onClick={() => setOffset(offset + PAGE)}>
            {t("lang.next")}
          </button>
        </div>
      )}
      {edit && <EditWord word={edit} onClose={() => setEdit(null)} />}
      {packs && <Packs language={language} onClose={() => setPacks(false)} />}
      {adding && <AddWords language={language} chat={chat} onClose={() => setAdding(false)} />}
    </>
  );
}

const stateOf = (w: LearnWord) => (w.leech ? "leech" : w.fresh ? "fresh" : w.known ? "known" : w.due && new Date(`${w.due}T12:00:00`).getTime() < Date.now() + 43_200_000 ? "due" : "learning");

function when(due: string | null, t: ReturnType<typeof useT>) {
  if (!due) return "";
  const d = new Date(`${due}T12:00:00`);
  return d.getTime() < Date.now() + 43_200_000 ? t("lang.state.due") : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function WordFields({ value, onChange }: { value: Required<NewWord>; onChange: (w: Required<NewWord>) => void }) {
  const t = useT();
  const field = (k: keyof NewWord, label: ReactNode, max: number, required = false) => (
    <Field label={label as string}>
      <input className="field" required={required} maxLength={max} value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value })} />
    </Field>
  );
  return (
    <>
      {field("term", t("lang.word"), 120, true)}
      {field("translation", t("lang.translation"), 200, true)}
      {field("example", t("lang.example"), 500)}
      {field("exampleTranslation", t("lang.exampleTranslation"), 500)}
    </>
  );
}

function EditWord({ word, onClose }: { word: LearnWord; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const [v, setV] = useState<Required<NewWord>>({ term: word.term, translation: word.translation, example: word.example, exampleTranslation: word.exampleTranslation });
  const done = () => (void qc.invalidateQueries({ queryKey: ["learn"] }), onClose());
  const save = useMutation({ mutationFn: () => api(`/api/learn/words/${word.id}`, { method: "PATCH", body: { ...v, ...(word.leech ? { resume: true } : {}) } }), onSuccess: done });
  const remove = useMutation({ mutationFn: () => api(`/api/learn/words/${word.id}`, { method: "DELETE" }), onSuccess: () => (toast(t("lang.wordRemoved")), done()) });
  return (
    <Dialog title={word.term} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), save.mutate())}>
        {word.leech && <p className="text-sm leading-relaxed text-ivory-300">{t("lang.leechTip")}</p>}
        <WordFields value={v} onChange={setV} />
        {(save.isError || remove.isError) && (
          <p role="alert" className="text-sm text-crimson-400">
            {said(save.error ?? remove.error, t("common.error"))}
          </p>
        )}
        <div className="flex justify-between gap-3">
          <button className="pill-red" disabled={save.isPending}>
            {t(word.leech ? "lang.resume" : "lang.save")}
          </button>
          <button type="button" className="link" onClick={() => remove.mutate()}>
            {t("lang.removeWord")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const BLANK = { term: "", translation: "", example: "", exampleTranslation: "" };
type Way = "hand" | "list" | "text";

function AddWords({ language, chat, onClose }: { language: LearnLanguage; chat: boolean; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const [way, setWay] = useState<Way>("hand");
  const [one, setOne] = useState(BLANK);
  const [pasted, setPasted] = useState("");
  const [swap, setSwap] = useState(false);
  const [text, setText] = useState("");
  const [off, setOff] = useState<ReadonlySet<number>>(new Set());
  const base = `/api/learn/languages/${language.id}`;
  const add = useMutation({
    mutationFn: (b: { words: NewWord[]; source: WordSource }) => api<{ added: number; duplicates: number }>(`${base}/words`, { body: b }),
    onSuccess: (r, b) => {
      void qc.invalidateQueries({ queryKey: ["learn"] });
      toast(r.duplicates ? t("lang.addedDup", { n: r.added, d: r.duplicates }) : t("lang.added", { n: r.added }));
      if (b.source === "manual") setOne(BLANK);
      else onClose();
    },
  });
  const preview = useMutation({ mutationFn: () => api<ImportPreview>(`${base}/import`, { body: { text: pasted } }) });
  const extract = useMutation({ mutationFn: () => api<{ words: NewWord[] }>(`${base}/extract`, { body: { text } }), onSuccess: () => setOff(new Set()) });
  const turned = (w: NewWord): NewWord => (swap ? { ...w, term: w.translation, translation: w.term } : w);
  const failure = [add, way === "list" ? preview : null, way === "text" ? extract : null].find((m) => m?.isError);
  const rows = (words: NewWord[], pick: boolean) => (
    <ul className="scrollbar-thin -mx-1 max-h-72 overflow-y-auto px-1">
      {words.slice(0, 200).map((w, i) => (
        <li key={i} className="row">
          <label className={`flex items-start gap-3 py-2.5 ${pick ? "cursor-pointer" : ""}`}>
            {pick && (
              <input
                type="checkbox"
                className="mt-1 size-4 accent-crimson-500"
                checked={!off.has(i)}
                onChange={() => {
                  const n = new Set(off);
                  if (!n.delete(i)) n.add(i);
                  setOff(n);
                }}
              />
            )}
            <span className="min-w-0 flex-1 text-sm">
              <span className="font-semibold text-ivory-50">{w.term}</span> <span className="text-ivory-300">{w.translation}</span>
              {w.example && <span className="block text-[13px] text-ivory-400">{w.example}</span>}
            </span>
          </label>
        </li>
      ))}
    </ul>
  );
  return (
    <Dialog title={t("lang.addWords")} onClose={onClose} wide>
      <Choice label={t("lang.addWords")} value={way} options={(["hand", "list", "text"] as const).map((w) => [w, t(`lang.way.${w}`)] as const)} onChange={setWay} className="mb-5 w-full" />
      {way === "hand" && (
        <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), add.mutate({ words: [one], source: "manual" }))}>
          <WordFields value={one} onChange={setOne} />
          <button className="pill-red" disabled={add.isPending}>
            {t("lang.addWord")}
          </button>
        </form>
      )}
      {way === "list" &&
        (preview.data ? (
          <div className="space-y-4">
            <p className="text-sm text-ivory-300">{t("lang.previewLine", { n: preview.data.words.length, d: preview.data.duplicates, s: preview.data.skipped })}</p>
            {rows(preview.data.words.map(turned), false)}
            <div className="flex flex-wrap gap-2">
              <button className="pill-red" disabled={!preview.data.words.length || add.isPending} onClick={() => add.mutate({ words: preview.data!.words.map(turned), source: "import" })}>
                {t("lang.addN", { n: preview.data.words.length })}
              </button>
              <button className="pill-line" onClick={() => setSwap(!swap)}>
                {t("lang.swap")}
              </button>
              <button className="pill-ghost" onClick={() => preview.reset()}>
                {t("lang.changeList")}
              </button>
            </div>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), preview.mutate())}>
            <p className="text-sm leading-relaxed text-ivory-300">{t("lang.listLead")}</p>
            <textarea className="field h-48 py-2.5 font-mono text-[13px]" required value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={"to achieve\tatteindre\nto avoid\téviter"} aria-label={t("lang.way.list")} />
            <button className="pill-red" disabled={!pasted.trim() || preview.isPending}>
              {t("lang.readList")}
            </button>
          </form>
        ))}
      {way === "text" &&
        (!chat ? (
          <p className="text-sm leading-relaxed text-ivory-300">{t("lang.noChat")}</p>
        ) : extract.data ? (
          <div className="space-y-4">
            <p className="text-sm text-ivory-300">{t("lang.extractLead")}</p>
            {rows(extract.data.words, true)}
            <div className="flex gap-2">
              <button
                className="pill-red"
                disabled={off.size === extract.data.words.length || add.isPending}
                onClick={() => add.mutate({ words: extract.data!.words.filter((_, i) => !off.has(i)), source: "text" })}
              >
                {t("lang.addN", { n: extract.data.words.length - off.size })}
              </button>
              <button className="pill-ghost" onClick={() => extract.reset()}>
                {t("lang.otherText")}
              </button>
            </div>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), extract.mutate())}>
            <p className="text-sm leading-relaxed text-ivory-300">{t("lang.textLead", { l: language.level })}</p>
            <textarea className="field h-48 py-2.5" required minLength={20} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} aria-label={t("lang.way.text")} />
            <button className="pill-red" disabled={text.trim().length < 20 || extract.isPending}>
              {t(extract.isPending ? "lang.reading" : "lang.findWords")}
            </button>
          </form>
        ))}
      {failure && (
        <p role="alert" className="mt-4 text-sm text-crimson-400">
          {said(failure.error, t("common.error"))}
        </p>
      )}
    </Dialog>
  );
}

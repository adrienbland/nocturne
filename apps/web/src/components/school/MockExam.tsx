import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../i18n";
import { api } from "../../lib/api";
import type { QuizQuestion } from "../Revision";
import "./mock.css";

export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
export const rightsOf = (q: QuizQuestion) => (q.type === "multi" ? (q.answers ?? q.answer.split(" | ")).map(norm) : [norm(q.answer)]);
/** Only what a machine can mark. */
export const markable = (q: QuizQuestion) => q.type === "vf" || ((q.type === "qcm" || q.type === "multi") && !!q.choices?.length);
/** The notebook of mistakes learns of every answer. */
export const keepMisses = (results: { unitId: string; question: QuizQuestion; ok: boolean }[]) =>
  results.length ? api("/api/quiz/misses", { body: { results } }).catch(() => undefined) : Promise.resolve();

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * As on the day: the clock runs, one goes from question to question as one likes, nothing is
 * corrected before the copy is handed in. Then every mistake with its answer.
 */
export function MockExam({ questions, scoreKey, onClose }: { questions: QuizQuestion[]; scoreKey: string; onClose: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const list = useMemo(
    () =>
      questions.filter(markable).map((q) => ({
        q,
        choices: q.type === "vf" ? ["Vrai", "Faux"] : q.choices!.map((c) => [Math.random(), c] as const).sort((a, b) => a[0] - b[0]).map(([, c]) => c),
      })),
    [questions],
  );
  const all = Math.max(60, list.length * 75);
  const [end] = useState(() => Date.now() + all * 1000);
  const [left, setLeft] = useState(all);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<Record<number, string[]>>({});
  const [flags, setFlags] = useState<number[]>([]);
  const [handed, setHanded] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const ok = (k: number) => {
    const rights = rightsOf(list[k]!.q);
    const mine = (picked[k] ?? []).map(norm);
    return mine.length === rights.length && mine.every((c) => rights.includes(c));
  };
  const save = useMutation({
    mutationFn: async () => {
      const score = list.filter((_, k) => ok(k)).length;
      await api(`/api/revision/${encodeURIComponent(scoreKey)}/quiz`, { body: { score, total: list.length, papers: list.some((x) => !!x.q.from) } });
      await keepMisses(list.map((x, k) => ({ unitId: scoreKey, question: x.q, ok: ok(k) })));
    },
    onSuccess: () => ["revision", "study", "exam-revision", "misses", "bosses", "exams"].forEach((k) => void qc.invalidateQueries({ queryKey: [k] })),
  });
  const hand = () => {
    if (handed) return;
    setHanded(true);
    save.mutate();
    top.current?.scrollIntoView({ block: "nearest" });
  };
  const late = useRef(hand);
  late.current = hand;
  useEffect(() => {
    if (handed) return;
    const id = setInterval(() => {
      const s = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(s);
      if (!s) late.current();
    }, 1000);
    return () => clearInterval(id);
  }, [end, handed]);
  const now = list[i];
  const pick = (c: string) => {
    if (handed || !now) return;
    setPicked((p) => {
      const mine = p[i] ?? [];
      return { ...p, [i]: now.q.type === "multi" ? (mine.includes(c) ? mine.filter((x) => x !== c) : [...mine, c]) : [c] };
    });
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (handed || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "ArrowRight" || (e.key === "Enter" && !(e.target as HTMLElement).closest("button"))) (e.preventDefault(), setI((n) => Math.min(list.length - 1, n + 1)));
      else if (e.key === "ArrowLeft") (e.preventDefault(), setI((n) => Math.max(0, n - 1)));
      else if (/^[1-9]$/.test(e.key) && now?.choices[Number(e.key) - 1]) pick(now.choices[Number(e.key) - 1]!);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!list.length) return <p className="text-ivory-400">{t("mock.none")}</p>;
  const answered = list.filter((_, k) => picked[k]?.length).length;

  if (handed) {
    const score = list.filter((_, k) => ok(k)).length;
    const wrong = list.map((x, k) => ({ ...x, k })).filter((x) => !ok(x.k));
    return (
      <div ref={top}>
        <div className="paper mock-copy -mx-2 px-6 py-9 text-center sm:mx-0 sm:px-10">
          <p className="figure text-[clamp(6rem,18vw,9.500rem)] !leading-[0.85] text-ivory-50">
            {score}
            <span className="text-[.42em] text-ivory-400">/{list.length}</span>
          </p>
          <p className="voice mt-5 text-xl">{t(score / list.length >= 0.8 ? "rev.quizGreat" : score / list.length >= 0.5 ? "rev.quizOk" : "rev.quizLow")}</p>
          <p className="num mt-1 text-sm text-ivory-400">{t("mock.took", { t: clock(all - left) })}</p>
          <div className="mt-5 flex justify-center">
            <button className="pill-ivory" onClick={onClose} autoFocus>
              {t("mock.back")}
            </button>
          </div>
        </div>
        {wrong.length > 0 && (
          <>
            <h3 className="title mb-3 mt-10 text-xl text-ivory-50">{t("mock.wrong", { n: wrong.length })}</h3>
            <ol className="space-y-7">
              {wrong.map(({ q, k }) => (
                <li key={k} className="border-l-[3px] border-crimson-500 pl-4">
                  <p className="font-semibold leading-snug text-ivory-50">{q.question}</p>
                  <p className="mt-1.5 text-[15px] text-crimson-300">{picked[k]?.length ? t("mock.yours", { a: picked[k]!.join(", ") }) : t("mock.blank")}</p>
                  <p className="mt-0.5 text-[15px] text-sage-400">{t("mock.right", { a: q.type === "multi" ? (q.answers ?? [q.answer]).join(", ") : q.answer })}</p>
                  {q.explain && <p className="mt-1.5 text-[14.5px] leading-relaxed text-ivory-300">{q.explain}</p>}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    );
  }
  return (
    <div ref={top}>
      <div className="mb-6 flex items-end gap-4">
        <p className={`figure text-[3.4rem] !leading-[0.8] ${left < 120 ? "text-crimson-400" : "text-ivory-50"}`} role="timer" aria-label={t("mock.left", { t: clock(left) })}>
          {clock(left)}
        </p>
        <p className="text-sm text-ivory-400">{t("mock.answered", { n: answered, m: list.length })}</p>
        <button className="pill-red ml-auto" onClick={() => (answered === list.length || confirm(t("mock.sure", { n: list.length - answered }))) && hand()}>
          {t("mock.hand")}
        </button>
      </div>
      <div className="mock-fuse" aria-hidden="true">
        <i style={{ transform: `scaleX(${left / all})` }} />
      </div>
      <nav className="my-5 flex flex-wrap gap-1.5" aria-label={t("mock.questions")}>
        {list.map((_, k) => (
          <button key={k} className="mock-dot num" data-done={picked[k]?.length ? "" : undefined} data-flag={flags.includes(k) || undefined} aria-current={k === i ? "step" : undefined} onClick={() => setI(k)}>
            {k + 1}
          </button>
        ))}
      </nav>
      <div key={i} className="mock-page max-w-[68ch]">
        <p className="title text-[clamp(1.2rem,2.6vw,1.55rem)] leading-snug text-ivory-50">{now!.q.question}</p>
        {now!.q.type === "multi" && <p className="mt-2 text-[13px] text-ivory-400">{t("rev.severalAnswers")}</p>}
        <ul className="mt-6 grid gap-2">
          {now!.choices.map((c, k) => {
            const on = picked[i]?.includes(c);
            return (
              <li key={c}>
                <button className="answer" data-on={on || undefined} aria-pressed={!!on} onClick={() => pick(c)}>
                  <span className="answer-key num" aria-hidden="true">{k + 1}</span>
                  {c}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-6 flex flex-wrap gap-2">
          <button className="pill-ghost" disabled={i === 0} onClick={() => setI(i - 1)}>
            {t("mock.prev")}
          </button>
          <button className="pill-ghost" aria-pressed={flags.includes(i)} onClick={() => setFlags((f) => (f.includes(i) ? f.filter((x) => x !== i) : [...f, i]))}>
            {t(flags.includes(i) ? "mock.unflag" : "mock.flag")}
          </button>
          {i < list.length - 1 && (
            <button className="pill-ivory ml-auto" onClick={() => setI(i + 1)}>
              {t("rev.next")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

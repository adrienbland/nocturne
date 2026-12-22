import { useEffect, useRef } from "react";
import { useT } from "../../../i18n";
import { COLOURS, fingerOf, KEY, strokesFor } from "./keyboard";
import { LESSONS, type Lesson } from "./lessons";

export function lessonName(id: string, t: ReturnType<typeof useT>): string {
  const l = LESSONS.find((x) => x.id === id);
  if (!l) return id;
  if (id === "capitals-left") return t("typing.lesson.capitalsLeft");
  if (id === "capitals-right") return t("typing.lesson.capitalsRight");
  const upper = l.part === "home" || l.part === "top" || (l.part === "bottom" && /[a-z]/.test(l.keys));
  return [...(upper ? l.keys.toUpperCase() : l.keys)].join(" ");
}
/** What each new key asks of which finger, in a few words. */
export function KeyTips({ lesson }: { lesson: Lesson }) {
  const t = useT();
  const keys = lesson.kind === "capitals" ? [] : [...lesson.keys];
  return (
    <ul className="space-y-1.5">
      {keys.map((c) => {
        const [first, second] = strokesFor(c);
        const s = second ?? first;
        if (!s) return null;
        const finger = t(`typing.finger.${first!.finger}`);
        const how = second
          ? t("typing.how.dead", { mark: first!.hold ? "¨" : "^", letter: KEY.get(second.code)!.base! })
          : s.hold === "AltRight"
            ? t("typing.how.altgr", { key: KEY.get(s.code)!.shift! })
            : s.hold
              ? t("typing.how.shift")
              : t(`typing.how.row${KEY.get(s.code)!.row as 0 | 1 | 2 | 3}`);
        return (
          <li key={c} className="flex items-baseline gap-2.5 text-[13px] leading-snug text-ivory-300">
            <span className="w-4 shrink-0 text-center font-mono text-[15px] text-ivory-50">{lesson.part === "home" || lesson.part === "top" ? c.toUpperCase() : c}</span>
            <span className="relative top-px size-2 shrink-0 rounded-full" style={{ background: COLOURS[first!.finger].screen }} />
            <span>
              {finger}, {how}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The course on one line: passed lessons are cast, the next is lit, the others are still etched. */
export function Path({ passed, current, open, onOpen }: { passed: ReadonlySet<string>; current: number; open: number; onOpen: (i: number) => void }) {
  const t = useT();
  const here = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = here.current;
    const strip = el?.closest<HTMLElement>("[data-strip]");
    if (el && strip) strip.scrollLeft = el.offsetLeft - strip.clientWidth / 2;
  }, [open]);
  return (
    <nav data-strip className="scrollbar-none relative -mx-1 mb-6 overflow-x-auto px-1 pb-1" aria-label={t("typing.path")}>
      <ol className="flex w-max min-w-full items-end gap-1">
        {LESSONS.map((l, i) => {
          const done = passed.has(l.id);
          const locked = i > current && !done;
          const name = lessonName(l.id, t);
          const colour = COLOURS[fingerOf([...l.keys][0]!) ?? "li"].screen;
          const second = COLOURS[fingerOf([...l.keys].at(-1)!) ?? "li"].screen;
          return (
            <li key={l.id} className={`flex-1 ${i > 0 && LESSONS[i - 1]!.part !== l.part ? "ml-2.5" : ""}`}>
              <button
                ref={i === open ? here : undefined}
                disabled={locked}
                onClick={() => onOpen(i)}
                aria-current={i === open ? "step" : undefined}
                aria-label={t(locked ? "typing.lessonLocked" : done ? "typing.lessonDone" : "typing.lessonOpen", { n: i + 1, l: name })}
                title={name}
                className={`relative h-10 w-full min-w-[34px] md:min-w-0 overflow-hidden rounded-md px-1 font-mono text-[12px] transition-colors ${
                  i === open ? "bg-ivory-100 font-semibold text-ink-950" : locked ? "text-ivory-600" : "bg-ivory-100/[.08] text-ivory-100 hover:bg-ivory-100/[.14]"
                }`}
              >
                {locked && <span className="hatch absolute inset-0 text-ink-700" aria-hidden="true" />}
                <span className="relative">{short(l)}</span>
                {!locked && (
                  <span className="absolute inset-x-0 bottom-0 flex h-[3px]" aria-hidden="true">
                    <span className="flex-1" style={{ background: colour, opacity: done || i === open ? 1 : 0.5 }} />
                    <span className="flex-1" style={{ background: second, opacity: done || i === open ? 1 : 0.5 }} />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
const short = (l: Lesson) =>
  l.kind === "capitals" ? (l.id === "capitals-left" ? "Aa" : "Mm") : l.id === "digits-left" ? "1-5" : l.id === "digits-right" ? "6-0" : l.part === "home" || l.part === "top" || /^[a-z]+$/.test(l.keys) ? l.keys.toUpperCase() : [...l.keys].slice(0, 2).join("");

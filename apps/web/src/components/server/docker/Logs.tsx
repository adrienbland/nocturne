import type { LogLines } from "@nocturne/shared";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../../i18n";
import { api, ApiError } from "../../../lib/api";
import { Icon } from "../../Icon";
import { Segmented } from "../../ui";
import { lng } from "../engine/lng";

/** The logs as they come: only what is new is asked for. Search, level, and the whole text to download. */

type Level = "error" | "warn" | "info";
type Item = { id: number; at: string; text: string; level: Level };
const KEEP = 5000;
export const levelOf = (s: string): Level =>
  /\b(err|error|fatal|panic|critical|crit|exception|traceback|emerg)\b/i.test(s) && !/\b(0|no) errors?\b|error[=:]\s*(null|nil|false|0|""|none)\b/i.test(s) ? "error" : /\b(warn|warning)\b/i.test(s) ? "warn" : "info";
const time = (iso: string) => new Date(iso).toLocaleTimeString(lng(), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString(lng(), { weekday: "long", day: "numeric", month: "long" });

export function Logs({ name }: { name: string }) {
  const t = useT();
  const [lines, setLines] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tail, setTail] = useState(500);
  const [find, setFind] = useState("");
  const [level, setLevel] = useState<"all" | "warn" | "error">("all");
  const [follow, setFollow] = useState(true);
  const live = useRef(follow);
  live.current = follow;
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    let have: Item[] = [];
    let n = 0;
    let first = true;
    const look = async () => {
      if (first || (live.current && !document.hidden))
        try {
          const last = have.at(-1)?.at;
          const got = await api<LogLines>(`/api/server/docker/containers/${name}/logs?${last ? `since=${encodeURIComponent(last)}&tail=${KEEP}` : `tail=${tail}`}`);
          if (gone) return;
          // The last line comes back with the new ones, and maybe its neighbours of the same instant.
          const known = new Set(have.filter((l) => l.at === last).map((l) => l.text));
          const fresh = got.lines.filter((l) => !last || l.at > last || (l.at === last && !known.has(l.text))).map((l) => ({ ...l, id: n++, level: levelOf(l.text) }));
          if (fresh.length || first) setLines((have = [...have, ...fresh].slice(-KEEP)));
          first = false;
          setError(null);
        } catch (e) {
          if (gone) return;
          setError(e instanceof ApiError ? e.message : String(e));
        }
      if (!gone) timer = setTimeout(() => void look(), 2000);
    };
    void look();
    return () => ((gone = true), clearTimeout(timer));
  }, [name, tail]);

  const words = find.trim().toLowerCase();
  const shown = (lines ?? []).filter((l) => (level === "all" || l.level === "error" || (level === "warn" && l.level === "warn")) && (!words || l.text.toLowerCase().includes(words)));
  useEffect(() => {
    if (follow) box.current?.scrollTo(0, box.current.scrollHeight);
  }, [lines, follow, level, words]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input className="field min-w-0 flex-1 basis-52" type="search" placeholder={t("server.c.findLog")} aria-label={t("server.c.findLog")} value={find} onChange={(e) => setFind(e.target.value)} />
        <Segmented
          label={t("dk.log.level")}
          value={level}
          options={[
            ["all", t("dk.log.all")],
            ["warn", t("dk.log.warn")],
            ["error", t("dk.log.error")],
          ]}
          onChange={setLevel}
        />
      </div>
      <div
        ref={box}
        tabIndex={0}
        role="log"
        aria-label={t("server.c.logs")}
        className="panel-quiet scrollbar-thin min-h-[40vh] flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed"
        onScroll={(e) => {
          const b = e.currentTarget;
          const low = b.scrollHeight - b.scrollTop - b.clientHeight < 40;
          if (low !== follow) setFollow(low);
        }}
      >
        {shown.map((l, i) => (
          <div key={l.id}>
            {(i === 0 || shown[i - 1]!.at.slice(0, 10) !== l.at.slice(0, 10)) && <p className="pb-1 pt-2 font-sans text-[13px] text-ivory-500">{day(l.at)}</p>}
            <p className="flex gap-3">
              <span className="shrink-0 select-none text-ivory-600" title={l.at}>
                {time(l.at)}
              </span>
              <span className={`min-w-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${l.level === "error" ? "text-crimson-400" : l.level === "warn" ? "text-ember-400" : "text-ivory-300"}`}>
                <Found text={l.text} words={words} />
              </span>
            </p>
          </div>
        ))}
        {lines && !shown.length && <p className="font-sans text-[15px] text-ivory-400">{t(lines.length ? "dk.log.noMatch" : "server.c.noLog")}</p>}
      </div>
      <div className="mt-2 flex min-h-10 flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-ivory-400">
        <button
          className="link flex items-center gap-2 text-[13px]"
          aria-pressed={follow}
          onClick={() => setFollow(!follow)}
        >
          <span className={`size-2 rounded-full ${error ? "bg-crimson-500" : follow ? "bg-sage-500" : "shadow-[inset_0_0_0_1.5px_#858078]"}`} aria-hidden="true" />
          {error ?? t(follow ? "dk.log.live" : "dk.log.paused")}
        </button>
        <span className="num">{t("dk.log.count", { n: shown.length })}</span>
        <span className="ml-auto flex flex-wrap items-center gap-x-5">
          {tail < KEEP && (lines?.length ?? 0) >= tail && (
            <button className="link text-[13px]" onClick={() => (setLines(null), setTail(KEEP))}>
              {t("dk.log.older")}
            </button>
          )}
          <a className="link flex items-center gap-1.5 text-[13px]" href={`/api/server/docker/containers/${name}/logs.txt`} download>
            <Icon name="download" className="size-4" /> {t("dk.log.download")}
          </a>
        </span>
      </div>
    </div>
  );
}

function Found({ text, words }: { text: string; words: string }) {
  if (!words) return text;
  const low = text.toLowerCase();
  const out = [];
  let from = 0;
  for (let i = low.indexOf(words); i >= 0 && out.length < 40; i = low.indexOf(words, from)) {
    out.push(text.slice(from, i), <mark key={i} className="rounded-sm bg-ivory-100 text-ink-950">{text.slice(i, i + words.length)}</mark>);
    from = i + words.length;
  }
  return [...out, text.slice(from)];
}

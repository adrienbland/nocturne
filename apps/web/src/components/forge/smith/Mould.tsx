import { useMemo, useState, type DragEvent, type ReactNode } from "react";
import { useT } from "../../../i18n";
import { sparks } from "../../realm/air/touch";
import { life } from "../../realm/alive";
import { FlipList } from "../../ui";
import { useTree, type Source } from "../tree/api";

/** What the work of a repository goes through: raw bars on the tray, then the crucible, then the mould of the message. */
export interface Piece {
  path: string;
  code: string;
}
const TYPE = "application/x-nocturne-piece";
const letter = (code: string) => (code === "??" ? "N" : code.replace(/\./g, "").slice(0, 1));

export function Tray({
  hot = false,
  title,
  files,
  can,
  actions,
  onOpen,
  onDropped,
  all,
  empty,
  shown,
}: {
  hot?: boolean;
  title: string;
  files: Piece[];
  can: boolean;
  actions: [string, string, (path: string) => void][];
  onOpen: (path: string) => void;
  /** A piece of the other tray let go here. */
  onDropped: (path: string) => void;
  all: [string, () => void] | null;
  empty: ReactNode;
  shown: string | null;
}) {
  const [over, setOver] = useState(false);
  const mine = `${TYPE}-${hot ? "hot" : "cold"}`;
  const other = `${TYPE}-${hot ? "cold" : "hot"}`;
  const takes = (e: DragEvent) => can && e.dataTransfer.types.includes(other);
  return (
    <section
      className="smith-tray night"
      data-hot={hot || undefined}
      data-over={over || undefined}
      onDragOver={(e) => takes(e) && (e.preventDefault(), setOver(true))}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (!takes(e)) return;
        e.preventDefault();
        if (hot && life() === 2) sparks(e.clientX, e.clientY, ["#fff3d6", "#ffc078", "#ef6a2e"], 26);
        onDropped(e.dataTransfer.getData(other));
      }}
    >
      {hot && <span className="smith-melt" style={{ height: `${files.length ? Math.min(92, 26 + files.length * 9) : 0}%` }} aria-hidden="true" />}
      <header className="relative flex min-h-12 items-center justify-between gap-3 px-4 text-sm">
        <span className="font-semibold">{title}</span>
        {all && can && (
          <button className="link min-h-10" onClick={all[1]}>
            {all[0]}
          </button>
        )}
      </header>
      {files.length ? (
        <FlipList className="scrollbar-thin relative max-h-80 space-y-1.5 overflow-y-auto px-3 pb-3 pt-0.5">
          {files.map((f) => {
            const cut = f.path.lastIndexOf("/") + 1;
            return (
              <li
                key={f.path}
                className="smith-ingot group"
                data-on={shown === f.path || undefined}
                draggable={can}
                onDragStart={(e) => {
                  e.dataTransfer.setData(mine, f.path);
                  e.dataTransfer.effectAllowed = "move";
                }}
              >
                <span className="smith-stamp" data-kind={letter(f.code)}>
                  {letter(f.code)}
                </span>
                <button className="flex min-h-11 min-w-0 flex-1 items-center text-left lg:min-h-9" onClick={() => onOpen(f.path)} title={f.path}>
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate font-medium">{f.path.slice(cut) || f.path}</span>
                    {cut > 0 && cut < f.path.length && <span className="min-w-0 truncate text-xs opacity-65">{f.path.slice(0, cut - 1)}</span>}
                  </span>
                </button>
                {can &&
                  actions.map(([sym, label, run]) => (
                    <button key={label} className="smith-tool" onClick={() => run(f.path)} aria-label={`${label} ${f.path}`} title={label}>
                      {sym}
                    </button>
                  ))}
              </li>
            );
          })}
        </FlipList>
      ) : (
        <p className="relative px-4 pb-5 pt-1 text-sm text-ivory-300">{empty}</p>
      )}
    </section>
  );
}

/** How the messages of this repository begin ("Forge: ", "fix: "), the most used of the last ones first. */
export function useHabits(source: Source): string[] {
  const { data } = useTree(source, { order: "date", path: "" });
  return useMemo(() => {
    const n = new Map<string, number>();
    for (const c of data?.commits.slice(0, 120) ?? []) {
      const p = /^([\p{L}\d][\p{L}\d _/-]{1,20}(?:\([^)]{1,20}\))?!?): \S/u.exec(c.s)?.[1];
      if (p) n.set(p, (n.get(p) ?? 0) + 1);
    }
    return [...n].filter(([, k]) => k > 1).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p]) => p);
  }, [data]);
}
const STARTS = /^[\p{L}\d][\p{L}\d _/-]{1,20}(?:\([^)]{1,20}\))?!?: ?/u;

/** The starts of a message, one press each, and the length of its first line. */
export function Habits({ list, message, onChange, disabled }: { list: string[]; message: string; onChange: (m: string) => void; disabled: boolean }) {
  const t = useT();
  const first = message.split("\n")[0]!.length;
  const now = STARTS.exec(message)?.[0].replace(/: ?$/, "");
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {list.map((p) => (
        <button key={p} type="button" className="smith-prefix" aria-pressed={now === p} disabled={disabled} onClick={() => onChange(now === p ? message.replace(STARTS, "") : `${p}: ${message.replace(STARTS, "")}`)}>
          {p}
        </button>
      ))}
      {first > 0 && (
        <span className={`ml-auto text-xs tabular-nums ${first > 72 ? "font-semibold text-crimson-500" : "text-ivory-400"}`} title={t("smith.git.first")}>
          {t("smith.git.length", { n: first })}
        </span>
      )}
    </div>
  );
}

/** A text begun here is found again on this device, until it is sent. */
export function useDraft(key: string): [string, (v: string) => void] {
  const [text, set] = useState(() => {
    try {
      return localStorage.getItem(key) ?? "";
    } catch {
      return "";
    }
  });
  return [
    text,
    (v) => {
      set(v);
      try {
        if (v.trim()) localStorage.setItem(key, v);
        else localStorage.removeItem(key);
      } catch {
        // Private window: the text only lives as long as the page.
      }
    },
  ];
}

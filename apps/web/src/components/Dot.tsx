import type { Badge } from "../lib/badges";

const TONE = { new: "bg-crimson-500", warn: "bg-ember-400", alert: "bg-loss-500" } as const;

/** A small dot (or a count) on an icon or a card corner; the reason is in the tooltip. */
export function Dot({ badge, className = "", count = true }: { badge?: Badge; className?: string; count?: boolean }) {
  if (!badge) return null;
  const n = count && badge.count && badge.count > 1 ? (badge.count > 99 ? "99+" : String(badge.count)) : null;
  return (
    <span
      title={badge.hint}
      aria-label={badge.hint}
      role="img"
      className={`pointer-events-auto inline-grid place-items-center rounded-full ring-2 ring-ink-950 ${TONE[badge.tone]} ${
        n ? "num h-4 min-w-4 px-1 text-[10px] font-semibold leading-none text-white" : "size-2"
      } ${badge.tone === "new" ? "animate-[pulse_2.4s_ease-in-out_3]" : ""} ${className}`}
    >
      {n}
    </span>
  );
}

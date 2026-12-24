import type { ReactNode } from "react";
import { useMinWidth } from "../../../lib/ui";
import { Icon } from "../../Icon";
import { Logo } from "../../Logo";
import { InRoom } from "../../rooms/Room";

/** One thing of the Forge in hand: the way back, its logo (to change on a press) and its name, in the room. */
export function Head({ name, title = name, back, onBack, mark, onRename, children }: { name: string; title?: string; back: string; onBack: () => void; mark?: ReactNode; onRename?: { label: string; run: () => void }; children?: ReactNode }) {
  const wide = useMinWidth(768);
  return (
    <InRoom>
      <header className="room-low-words flex flex-wrap items-end gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <button className="pill-ghost size-10 shrink-0 px-0 max-sm:-ml-2" aria-label={back} title={back} onClick={onBack}>
            <Icon name="back" className="size-[18px]" />
          </button>
          <span className="shrink-0" data-act>
            {mark ?? <Logo kind="project" name={name} size={wide ? 52 : 40} pick />}
          </span>
          <div className="min-w-0">
            <h1 className={`display min-w-0 break-words ${title.length > 14 ? "text-[clamp(1.5rem,3.4vw,2.6rem)]" : "text-[clamp(1.9rem,4.6vw,3.5rem)]"}`}>
              {onRename ? (
                <button className="text-left [font:inherit] hover:text-ivory-200" title={onRename.label} onClick={onRename.run}>
                  {title}
                </button>
              ) : (
                title
              )}
            </h1>
            {children}
          </div>
        </div>
      </header>
    </InRoom>
  );
}

import { useRef } from "react";
import { useT } from "../../../i18n";
import { useOverlay } from "../../Overlay";
import { FileView, ViewerActions, type ViewerTarget } from "../../Viewer";
import { Line } from "./kit";

/** The note itself, read over the sky. A link of the note goes to its star. */
export default function Reader({ path, title, vault, onLink, onClose }: { path: string; title: string; vault: string | null; onLink: (text: string) => boolean; onClose: () => void }) {
  const t = useT();
  const box = useRef<HTMLElement>(null);
  useOverlay(box, onClose);
  const target: ViewerTarget = { root: "vault", path, name: path.slice(path.lastIndexOf("/") + 1), preview: "markdown" };
  return (
    <div className="veil fixed inset-0 z-40" data-over onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="panel absolute inset-y-0 right-0 flex w-full animate-drawer-in flex-col rounded-none bg-ink-950 shadow-lift outline-none sm:max-w-3xl">
        <header className="flex min-h-16 shrink-0 items-center gap-2 border-b border-ink-700/80 pl-5 pr-3 pt-safe">
          <h2 className="title min-w-0 flex-1 truncate text-lg">{title}</h2>
          <ViewerActions target={target} obsidianVault={vault} />
          <button className="pill-ghost size-10 shrink-0 px-0" onClick={onClose} aria-label={t("sky.s.close")}>
            <Line name="x" className="size-4" />
          </button>
        </header>
        <div
          className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain [&_.wikilink]:cursor-pointer"
          onClick={(e) => {
            const link = (e.target as Element).closest(".wikilink");
            if (link && onLink(link.textContent ?? "")) e.preventDefault();
          }}
        >
          <FileView target={target} />
        </div>
      </aside>
    </div>
  );
}

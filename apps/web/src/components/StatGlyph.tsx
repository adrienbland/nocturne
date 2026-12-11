import type { RpgStat } from "@nocturne/shared";
import type { ReactElement } from "react";

/** One drawn glyph per stat, so stats read by shape, not by colour. */
const paths: Record<RpgStat, ReactElement> = {
  // Four-point star
  arcana: <path d="M8 1.5 9.6 6.4 14.5 8 9.6 9.6 8 14.5 6.4 9.6 1.5 8 6.4 6.4Z" />,
  // Anvil
  forge: <path d="M2 4.5h9.5c0 1.6 1.2 2.5 2.5 2.5v1H10.5L9.5 10v1.5h2V13h-7v-1.5h2V10L5.5 8H4c-1.2 0-2-1-2-2.2Z" />,
  // Tower with battlements
  dominion: <path d="M3.5 2h2v1.6h1.5V2h2v1.6h1.5V2h2v4l-1.2 1.2V13h1.2v1.5h-9V13h1.2V7.2L3.5 6Zm3.8 7.5V13h1.4V9.5a.7.7 0 0 0-1.4 0Z" />,
  // Blood drop
  vitality: <path d="M8 1.5C8 1.5 3.5 7 3.5 10a4.5 4.5 0 0 0 9 0C12.5 7 8 1.5 8 1.5Z" />,
};

export function StatGlyph({ stat, className = "size-4" }: { stat: RpgStat; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden="true">
      {paths[stat]}
    </svg>
  );
}

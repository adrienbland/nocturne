import type { ReactNode } from "react";
import type { Hold } from "./engine";
import type { RoomId } from "./world";

/** One sign a room, and one for each thing to carry: a 24 grid, 1.5 lines, like the icons of the app. */
const ROOM: Record<RoomId, string> = {
  hall: "M4 20V11l8-7 8 7v9M9.500 20v-5a2.500 2.500 0 0 1 5 0v5M2.500 20h19",
  library: "M4 5h3.500v14H4ZM7.500 5H11v14H7.500ZM12.400 6l3.300-1 4 13.400-3.300 1ZM4 9h3.500M7.500 15H11",
  forge: "M3 8h11c0 2.500 2 3.500 6.500 3.500-1 2.500-3 3.500-6 3.500l1 4H8l1.200-4C5.500 15 3.500 11.500 3 8ZM6 4.500h6",
  tower: "M7 21V9h10v12M5.500 9V4.500h2.700V6.500h2.400V4.500h2.800v2h2.400v-2h2.700V9ZM12 13v3.500M5 21h14",
  treasury: "M3.500 11h17v8.500h-17ZM3.500 11c0-4 2-6 4.500-6h8c2.500 0 4.500 2 4.500 6M10 11v3.500h4V11M12 14.500V16",
  garden: "M12 21V9M12 15c-4.500 0-7-2-7-6 4.500 0 7 2 7 6ZM12 11c0-4.500 2.500-7 7-7 0 4.500-2.500 7-7 7ZM7 21h10",
  laboratory: "M9.500 3.500h5M10.500 3.500v6L5 18.500c-.6 1.200.2 2.500 1.500 2.500h11c1.300 0 2.100-1.300 1.500-2.500l-5.500-9v-6M7.500 15h9M11 18h.01M14 17.500h.01",
  scriptorium: "M20 3.500C12 4 8 9 7 17M20 3.500c0 6-3 10.500-10 11.500M7 17l-2.500 4M13 20.500h7",
  crypt: "M12 3.500c4.500 0 7.500 3 7.500 7 0 2.600-1.200 4.200-3 5.200v3.800h-9v-3.800c-1.800-1-3-2.600-3-5.200 0-4 3-7 7.500-7ZM9 10.500v1.200M15 10.500v1.200M10.500 19.500V17M13.500 19.500V17",
  roof: "M15.500 4.200a8.500 8.500 0 1 0 4.700 11.300A7 7 0 0 1 15.500 4.200ZM19 4.500v3M17.500 6h3",
  dungeon: "M5 21V10a7 7 0 0 1 14 0v11M9.500 21V5M14.500 21V5M5 13h14M3.500 21h17",
};
const HOLD: Record<Hold, string> = {
  none: "M8 12.500V7a1.300 1.300 0 0 1 2.600 0V5.500a1.300 1.300 0 0 1 2.600 0V7a1.300 1.300 0 0 1 2.600 0v6c0 4-1.800 6.500-4.800 6.500-2.500 0-3.700-1.300-5.500-4.500-.8-1.500.8-2.500 2.500-.5",
  lantern: "M12 3a2.500 2.500 0 0 1 2.500 2.500M9.500 5.500A2.500 2.500 0 0 1 12 3M8 8.500 9.500 5.500h5L16 8.500ZM8 8.500h8l-.8 10H8.800ZM7.500 20.500h9M12 16.500c-1.500-1-1.300-2.600 0-4.500 1.300 1.900 1.500 3.500 0 4.500Z",
  book: "M12 6.500C10 5 7 4.500 4 5v13.500c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500ZM12 6.500V20",
  staff: "M12 21V10.500M12 3.500l3 3.500-3 3.500L9 7ZM8.500 10.500c1 1.500 6 1.500 7 0",
  raven: "M4 19c3-.5 5-2 6-4.500M10 14.500C8 9 10 5.500 14 5.500c2 0 3.200 1 3.700 2.500l3.300 1-3.400 1c0 4-2.600 6.500-7.600 6.500M14.500 8.500h.01M11.500 16.500V20M14 15.800V20",
};
const Line = ({ d, className, children }: { d: string; className: string; children?: ReactNode }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
    {children}
  </svg>
);
export const RoomGlyph = ({ id, className = "size-6" }: { id: RoomId; className?: string }) => <Line d={ROOM[id]} className={className} />;
export const HoldGlyph = ({ id, className = "size-6" }: { id: Hold; className?: string }) => <Line d={HOLD[id]} className={className} />;
const TOOLS = {
  /** A dial with a needle. */
  wheel: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M15.500 8.500l-2.200 4.800-4.800 2.200 2.200-4.800Z",
  closer: "M12 5v14M5 12h14",
  further: "M5 12h14",
  cloak: "M12 3c-3.500 0-5 3-5 6 0 1.500-3 6-3.500 12h17C20 15 17 10.500 17 9c0-3-1.500-6-5-6ZM9.500 9c0-2 1-3.500 2.500-3.500S14.500 7 14.500 9 13.500 12 12 12 9.500 11 9.500 9ZM12 12v9",
};
export const Tool = ({ id, className = "size-[22px]" }: { id: keyof typeof TOOLS; className?: string }) => <Line d={TOOLS[id]} className={className} />;

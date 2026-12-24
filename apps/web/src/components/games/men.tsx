import type { Kind } from "./boards";

/** Chessmen turned on one lathe: the right half of each, in a box of 100 by 110. */
const HALF: Record<Exclude<Kind, "knight">, string> = {
  pawn: "M50 30C60 30 66 37 66 45C66 51 62 56 58 58L63 62L57 65C58 76 63 84 71 90L72 97L50 97",
  rook: "M50 26L58 26L58 32L64 32L64 24L72 24L72 40L66 46C64 62 66 76 73 88L75 97L50 97",
  bishop: "M50 12C53 12 55 14 55 17C55 19 54 20 53 21C62 28 67 37 65 46C64 51 61 54 58 56L64 60L58 64C59 76 64 84 73 90L74 97L50 97",
  queen: "M50 10C54 10 56 13 56 16C56 18 55 20 54 21L60 28L68 20L75 24L66 46L69 50L62 54C61 70 65 82 75 90L76 97L50 97",
  king: "M50 4L53 4L53 10L59 10L59 16L53 16L53 23C64 21 74 27 72 37C71 43 67 47 64 50L68 54L61 58C61 72 66 82 76 90L77 97L50 97",
};
const flip = (d: string) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x: string, y: string) => `${100 - Number(x)} ${y}`);
const HORSE = "M30 97C29 80 40 72 46 60C40 63 34 66 28 70C22 74 14 72 12 65C10 59 14 55 18 51C24 42 28 32 38 26L36 12L50 20C74 20 90 41 88 70C87 82 84 90 82 97Z";
const MANE = "M50 20C74 20 90 41 88 70C87 82 84 90 82 97L72 97C78 78 78 62 72 49L78 51C72 40 64 33 58 31L62 28C58 24 54 21 50 20Z";

export function Man({ kind, own = false }: { kind: Kind; own?: boolean }) {
  const id = own ? "own" : kind === "king" ? "king" : "man";
  return (
    <svg viewBox="0 0 100 110" className={`man is-${id}`} aria-hidden="true">
      <defs>
        <pattern id={`men-${id}`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
          <path d="M0 1H4" className="man-cut" />
        </pattern>
      </defs>
      <ellipse cx="50" cy="101" rx="34" ry="7" className="man-shade" />
      {kind === "knight" ? (
        <>
          <path d={HORSE} className="man-body" />
          <path d={MANE} className="man-dark" />
          <path d={HORSE} fill={`url(#men-${id})`} clipPath="inset(0 0 0 52%)" />
          <path d="M50 60C57 58 63 51 65 43M17 62C20 64 23 64 25 62M37 26C41 30 46 31 50 30" className="man-line" />
          <circle cx="38" cy="42" r="3.4" className="man-eye" />
        </>
      ) : (
        <>
          <path d={HALF[kind]} className="man-body" />
          <path d={flip(HALF[kind])} className="man-body" />
          <path d={HALF[kind]} fill={`url(#men-${id})`} />
          {kind === "bishop" && <path d="M44 40L58 28" className="man-line" />}
        </>
      )}
      <path d="M20 95H80L82 104H18Z" className="man-dark" />
      <path d="M20 95H80L82 104H18Z" className="man-line" />
    </svg>
  );
}

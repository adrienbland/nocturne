import type { LabWorld } from "@nocturne/shared";

/** The nine worlds of the observatory as signs, in a box of 40: cut in ivory, one touch of colour for what matters there. */
const INK = "#f2ede3";
const RED = "#e8485c";
const SIGNS: Record<LabWorld, React.ReactNode> = {
  village: (
    <>
      <path d="M6 30V20l7-6 7 6v10ZM22 30V16l6-5 6 5v14Z" />
      <path d="M11 30v-6h4v6M26 30v-7h4v7" />
      <path d="M4 30h32" />
      <circle cx="28" cy="18.500" r="1.400" fill="#ee8a3a" stroke="none" />
    </>
  ),
  cachecache: (
    <>
      <path d="M6 6v28M6 20h10M24 6v14h10M16 34V28" />
      <path d="M13 13 28 25 22 31Z" fill="#ee8a3a" fillOpacity=".55" stroke="none" />
      <circle cx="12.500" cy="12.500" r="3" fill={INK} />
    </>
  ),
  football: (
    <>
      <rect x="5" y="10" width="30" height="20" />
      <path d="M20 10v20M5 16h4v8H5M35 16h-4v8h4" />
      <circle cx="20" cy="20" r="3.200" fill={RED} stroke="none" />
    </>
  ),
  marcheurs: (
    <>
      <path d="M8 18h20l5-6M10 18l-3 7 3 7M16 18l4 7-3 7M24 18l-3 7 4 7M28 18l4 7-2 7" />
      <path d="M4 32.500h32" stroke={RED} />
      <circle cx="33.500" cy="11" r="2.200" fill={INK} />
    </>
  ),
  circuit: (
    <>
      <path d="M12 9c6-4 9 5 15 2s9 5 6 10-1 10-9 9-8-4-13-1-9-4-6-9 1-8 7-11Z" strokeWidth="3.600" />
      <circle cx="28" cy="29" r="3" fill={RED} stroke="none" />
    </>
  ),
  labyrinthe: (
    <>
      <path d="M6 6h28v28H6V13M13 34V20h7v7h7V13H13M34 20h-7" />
      <circle cx="16.500" cy="23.500" r="1.800" fill={RED} stroke="none" />
    </>
  ),
  equilibre: (
    <>
      <path d="M5 31h30M14 26h12v5H14Z" />
      <path d="M20 26 26 8" strokeWidth="2.600" />
      <circle cx="26" cy="8" r="2.600" fill={RED} stroke="none" />
    </>
  ),
  chasse: (
    <>
      <path d="M7 11 29 20 7 29l6-9Z" fill={RED} fillOpacity=".35" stroke={RED} />
      <path d="M30 13l4 2-4 2M31 25l4 2-4 2M26 33l4 1.500-4 1.500" />
    </>
  ),
  ecosysteme: (
    <>
      <path d="M20 34V18M20 24c-8 0-11-5-11-11 8 0 11 5 11 11ZM20 20c0-7 4-12 12-12 0 8-5 12-12 12Z" />
      <circle cx="32" cy="29" r="2.200" fill={RED} stroke="none" />
      <circle cx="8" cy="30" r="1.600" fill={INK} stroke="none" />
    </>
  ),
};
export function WorldSign({ world, className = "" }: { world: LabWorld; className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" stroke={INK} strokeWidth="1.600" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      {SIGNS[world]}
    </svg>
  );
}

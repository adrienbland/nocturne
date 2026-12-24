const paths = {
  play: "M6.5 4.200v11.600l9-5.800-9-5.800Z",
  pause: "M7 4.500v11M13 4.500v11",
  step: "M5 4.800v10.400l7-5.200-7-5.200ZM15 4.800v10.400",
  zero: "M5 6.200A6.500 6.500 0 1 1 3.600 11M4.800 2.800v3.600h3.600",
  full: "M3.500 7.500v-4h4M12.500 3.500h4v4M16.500 12.500v4h-4M7.500 16.500h-4v-4",
  small: "M7.500 3.500v4h-4M16.500 7.500h-4v-4M12.500 16.500v-4h4M3.500 12.500h4v4",
  crown: "M3.500 15.500h13M4 12.500 3 5.500l4.200 3L10 4l2.800 4.500 4.200-3-1 7Z",
  save: "M10 3v9M6.500 8.500 10 12l3.500-3.500M4 16.500h12",
  eye: "M2.500 10S5.500 5 10 5s7.500 5 7.500 5-3 5-7.500 5-7.500-5-7.500-5ZM10 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
  pen: "M4 16l.8-3.400L13.500 4 16 6.500l-8.600 8.700L4 16Z",
  desk: "M4 5.500h6M14 5.500h2M12 3.700v3.600M4 10h2M10 10h6M8 8.200v3.600M4 14.500h7M15 14.500h1M13 12.700v3.600",
  dice: "M4 4h12v12H4ZM7.300 7.300h.01M12.700 7.300h.01M10 10h.01M7.300 12.700h.01M12.700 12.700h.01",
} as const;
/** Icons of the simulations, same drawing as the shared set. */
export function LabIcon({ name, className = "size-5" }: { name: keyof typeof paths; className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill={name === "play" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={name === "pause" ? 2.4 : 1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

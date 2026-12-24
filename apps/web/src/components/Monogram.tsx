/**
 * What has no logo yet: a small moon of its own phase, whose shadow is etched, with the initials cut
 * out over it. Always the same for the same name.
 */

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** "game-center" → GC, "Boulangerie Ange" → BA, "gambitLab" → GL, "n8n" → N8. */
export function initials(name: string): string {
  const words = name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const s = words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? "?").slice(0, 2);
  return s.toUpperCase();
}

export function Monogram({ name, size }: { name: string; size: number }) {
  const h = hash(name.toLowerCase());
  const small = size < 28;
  const text = small ? initials(name)[0]! : initials(name);
  // The shadow turns around the disc; its edge is the terminator of a moon.
  const turn = h % 360;
  const bend = 4 + ((h >>> 9) % 12);
  const step = small ? 5 : size < 48 ? 3.4 : 2.4;
  const lines: string[] = [];
  const R = 18.4;
  for (let y = -R + step / 2; y < R; y += step) {
    const x = Math.sqrt(R * R - y * y);
    const edge = -bend * Math.sqrt(1 - (y / R) ** 2);
    lines.push(`M${edge.toFixed(1)} ${y.toFixed(1)}H${x.toFixed(1)}`);
  }
  return (
    <svg viewBox="-20 -20 40 40" width={size} height={size} className="absolute inset-0 block" aria-hidden="true">
      <circle r="19.2" fill="#17171A" stroke="#54545C" strokeWidth={small ? 1.6 : 1} />
      <path d={lines.join("")} transform={`rotate(${turn})`} stroke="#6B6760" strokeWidth={small ? 1.5 : size < 48 ? 0.9 : 0.6} fill="none" />
      <text
        y="0.5"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#F2EDE3"
        stroke="#17171A"
        strokeWidth={small ? 5 : 4}
        strokeLinejoin="round"
        style={{ paintOrder: "stroke", fontFamily: 'Archivo, "Arial Black", sans-serif', fontWeight: 820, fontStretch: text.length > 1 ? "88%" : "112%", fontSize: small ? 23 : text.length > 1 ? 17.5 : 22 }}
      >
        {text}
      </text>
    </svg>
  );
}

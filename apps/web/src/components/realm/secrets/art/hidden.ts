import { arc, bar, bead, body, flat, lathe, line, mirror, oval, type Piece, polar, poly, rect, ticks, turn } from "./kit";

/** The relics nobody announces. */

const moonstone: Piece[] = [
  bar("M22 2C26 22 44 32 60 32C76 32 94 22 98 2", 1.600, "steel"),
  bar(oval(60, 34, 5), 2.200, "steel"),
  body(oval(60, 76, 36, 37), "steel"),
  line(ticks(60, 76, 31.500, 35, 28), 0.9),
  body(oval(60, 76, 28, 29), "accent"),
  body("M70 52C52 52 40 64 42 80C44 94 58 102 72 98C60 94 54 86 54 76C54 66 60 57 70 52Z", "blood"),
  line("M46 62C50 56 56 53 62 52", 1.800),
  line("M76 66C82 74 80 86 74 92", 0.9),
  ...[45, 135, 225, 315].map((a) => { const [x, y] = polar(60, 76, 29.500, a); return bead(x, y, 3.200, "bone"); }),
];

const fang: Piece[] = [
  bar("M58 22C40 16 28 8 20 -2M62 22C80 16 92 8 100 -2", 1.800, "leather"),
  body("M40 34C48 38 72 38 80 34C84 58 76 86 54 108C58 88 44 62 40 34Z", "bone"),
  line("M52 46C54 60 58 74 58 88M62 44C64 56 64 66 62 76", 0.9, "coal"),
  body("M36 24C44 16 76 16 84 24L82 40C72 45 48 45 38 40Z", "steel"),
  line("M38 34C50 39 70 39 82 34M44 26C52 23 68 23 76 26", 0.9),
  bead(60, 31, 3.400, "accent"),
  body("M55 104C59 110 60 113 57 116C53 119 48 116 50 112C51 109 54 108 55 104Z", "accent"),
];

/** Also the horse that crosses the window (scenes.ts). */
export const KNIGHT = {
  head: "M34 88C34 74 44 66 50 56C44 58 38 62 32 66C26 70 18 68 16 61C14 55 18 51 22 47C28 39 32 29 42 23L40 9L54 17C78 17 94 38 92 66C91 76 88 82 86 88Z",
  mane: "M54 17C78 17 94 38 92 66C91 76 88 82 86 88L76 88C82 72 82 56 76 44L82 46C76 36 68 30 62 28L66 25C62 21 58 19 54 17Z",
  base: "M28 88L92 88L96 98L98 112L22 112L24 98Z",
};
const chessKnight: Piece[] = [
  body(KNIGHT.head, "accent"),
  body(KNIGHT.mane, "blood"),
  line("M50 56C56 54 62 48 64 40M22 58C25 60 27 60 29 58M42 23C46 27 50 28 54 27", 1.100),
  bead(43, 38, 2.900, "bone"), bead(20.500, 53.500, 1.300, "void"),
  body(KNIGHT.base, "blood"),
  line("M25 98L95 98M23 106L97 106", 1),
];

const bat: Piece[] = (() => {
  const wing = "M54 50C46 40 36 32 18 34C14 44 14 54 18 68C22 62 26 62 30 68C33 63 38 64 41 71C44 66 49 66 53 72Z";
  return [
    body("M8 8L112 8L112 112L8 112Z", "wood"),
    line("M8 8L20 20M112 8L100 20M8 112L20 100M112 112L100 100", 1),
    body("M18 18L102 18L102 102L18 102Z", "gold"),
    flat("M22 22L98 22L98 98L22 98Z", "parchment"),
    body(wing.replace(/^/, ""), "coal"), body(mirror(wing), "coal"),
    line("M54 50C44 46 30 42 19 36M54 54C44 54 32 58 30 67M54 58C48 60 42 66 41 70M66 50C76 46 90 42 101 36M66 54C76 54 88 58 90 67M66 58C72 60 78 66 79 70", 1),
    body("M60 44C68 44 70 54 68 64C66 74 63 80 60 84C57 80 54 74 52 64C50 54 52 44 60 44Z", "stone"),
    body("M50 48L48 30L56 38C58 37 62 37 64 38L72 30L70 48C68 53 52 53 50 48Z", "stone"),
    bead(56, 44.500, 1.400, "accent"), bead(64, 44.500, 1.400, "accent"),
    body("M57.500 49L59 53L60 49.500L61 53L62.500 49Z", "bone"),
    bead(24, 38, 1.900, "accent"), bead(96, 38, 1.900, "accent"), bead(60, 66, 1.900, "accent"),
    body(rect(43, 87, 34, 7), "bone"), line("M47 90.500L73 90.500", 0.9, "coal"),
    line("M24 24L52 24M24 28L40 28", 1),
  ];
})();

const coffin: Piece[] = [
  body("M42 4L74 4L90 34L78 116L38 116L26 34Z", "wood"),
  flat("M44 9L72 9L84 35L74 111L42 111L32 35Z", "blood"),
  line("M38 34L50 30M36 46L52 42M38 60L54 56M40 76L54 72M42 92L56 88", 0.9, "accent"),
  body("M46 16C52 12 64 12 70 16C72 24 66 28 58 28C50 28 44 24 46 16Z", "bone"),
  ...turn(
    [
      body("M46 4L78 4L94 34L82 116L42 116L30 34Z", "wood"),
      line("M50 11L74 11L87 35L77 109L47 109L37 35Z", 1),
      line("M40 50L84 50M42 66L82 66M44 84L80 84", 0.7),
      body("M66 28C57 29 51 36 52 43C53 50 60 54 68 52C62 50 59 46 60 40C60 35 63 30 66 28Z", "gold"),
      bead(48, 12, 1.500, "gold"), bead(76, 12, 1.500, "gold"), bead(89, 35, 1.500, "gold"), bead(35, 35, 1.500, "gold"), bead(46, 110, 1.500, "gold"), bead(78, 110, 1.500, "gold"),
    ],
    14, 62, 116,
  ),
];

const snuffer: Piece[] = [
  body(rect(18, 74, 22, 38), "bone"),
  body("M18 76C14 78 15 90 18 92C22 92 20 82 24 80C28 79 28 98 32 98C36 97 33 80 40 78L40 73C34 70 24 70 18 73Z", "bone"),
  bar("M29 72L29 66", 1.400, "coal"),
  line("M29 62C22 54 36 48 28 38C22 30 32 24 28 14M34 58C40 50 32 44 38 36", 1.400, "steel"),
  bead(29, 65, 1.700, "ember"),
  bar("M62 48C80 38 96 28 112 10", 3.600, "gold"),
  bead(112, 10, 4.600, "gold"),
  bead(80, 38, 3.200, "accent"),
  body("M52 34L70 60C62 72 48 80 34 80L48 36C49 33 51 32 52 34Z", "gold"),
  line("M44 52C50 52 58 48 62 45M41 62C50 62 62 56 67 52", 1),
  bead(50.500, 33, 3, "gold"),
];

const handMirror: Piece[] = turn(
  [
    body(lathe("M60 76L66 78L65 86C70 90 69 96 65 98L66 112C66 118 62 120 60 120"), "steel"),
    line("M55 90C58 92 62 92 65 90M55 97C58 99 62 99 65 97", 1),
    body("M60 -2C64 4 74 2 80 6C92 12 98 26 97 42C96 62 82 78 60 80C38 78 24 62 23 42C22 26 28 12 40 6C46 2 56 4 60 -2Z", "steel"),
    line(ticks(60, 41, 33, 36, 40), 0.9),
    body(oval(60, 41, 29, 31), "void"),
    // Nobody in the glass, only the light of the room behind.
    line("M40 26L52 16M38 36L62 16M39 46L56 32", 1.300, "moon"),
    line("M68 70L74 56L68 46L80 36L78 24M74 56L86 54M68 46L58 48", 0.9),
    body("M60 -4L65 1L60 7L55 1Z", "accent"),
  ],
  24, 60, 58, 0.93,
);

const die = (cx: number, cy: number, s: number, up: [number, number][], left: [number, number][], right: [number, number][], red: string): Piece[] => {
  const [a, b, c] = [[s * 0.87, -s * 0.5], [-s * 0.87, -s * 0.5], [0, s]] as [number, number][];
  const at = (u: [number, number], v: [number, number], x: number, y: number): [number, number] => [cx + u[0] * x + v[0] * y, cy + u[1] * x + v[1] * y];
  const face = (u: [number, number], v: [number, number]) => poly([at(u, v, 0, 0), at(u, v, 1, 0), at(u, v, 1, 1), at(u, v, 0, 1)].map(([x, y]) => [Number(x.toFixed(1)), Number(y.toFixed(1))]));
  const pip = (u: [number, number], v: [number, number], list: [number, number][], tone: "coal" | "accent") => flat(list.map(([x, y]) => { const [px, py] = at(u, v, x, y); return oval(Number(px.toFixed(1)), Number(py.toFixed(1)), s * 0.095, s * 0.085); }).join(""), tone);
  return [body(face(a, b), "bone"), body(face(b, c), "bone"), body(face(a, c), "parchment"), pip(a, b, up, red === "up" ? "accent" : "coal"), pip(b, c, left, red === "left" ? "accent" : "coal"), pip(a, c, right, "coal")];
};
const SIX: [number, number][] = [[0.25, 0.22], [0.25, 0.5], [0.25, 0.78], [0.75, 0.22], [0.75, 0.5], [0.75, 0.78]];
const dice: Piece[] = [
  ...die(40, 44, 30, SIX, [[0.5, 0.5]], [[0.25, 0.25], [0.75, 0.75]], "up"),
  ...die(80, 82, 29, SIX, [[0.25, 0.25], [0.75, 0.75], [0.5, 0.5]], [[0.25, 0.25], [0.25, 0.75], [0.75, 0.25], [0.75, 0.75], [0.5, 0.5]], ""),
];

const planchette: Piece[] = [
  bead(28, 100, 5, "gold"), bead(92, 100, 5, "gold"),
  body("M60 6C66 24 78 38 94 52C112 68 108 96 86 100C74 102 66 96 60 90C54 96 46 102 34 100C12 96 8 68 26 52C42 38 54 24 60 6Z", "wood"),
  line("M60 18C66 34 78 46 90 58C102 70 100 90 84 93C74 94 66 88 60 82C54 88 46 94 36 93C20 90 18 70 30 58C42 46 54 34 60 18Z", 1),
  body(oval(60, 58, 14), "gold"), body(oval(60, 58, 10.500), "void"),
  body("M64 49.500C57 50 52 55 53 60.500C54 65.500 59 68 65 66.500C60 65 58 62 58.500 58C59 54 61 51 64 49.500Z", "accent"),
  line("M53 52C55 50 57 49 59 49", 1.100),
  line("M34 74L38 66L42 74M35.500 71L40.500 71M78 66L78 74M78 66C84 66 84 70 78 70C85 70 85 74 78 74", 1.300, "gold"),
  bead(60, 30, 1.500, "gold"), bead(60, 77, 1.500, "gold"),
];

const wildCompass: Piece[] = (() => {
  const N = (deg: number): string => {
    const [x, y] = polar(60, 66, 30, deg);
    const p = ([dx, dy]: [number, number]) => { const [s, c] = [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)]; return `${(x + dx * c - dy * s).toFixed(1)} ${(y + dx * s + dy * c).toFixed(1)}`; };
    return `M${p([-2.6, 3.4])}L${p([-2.6, -3.4])}L${p([2.6, 3.4])}L${p([2.6, -3.4])}`;
  };
  return [
    bar(arc(60, 12, 6, 0, 360), 2.400, "brass"),
    body(rect(54.500, 17, 11, 7), "brass"),
    body(oval(60, 66, 45), "brass"), body(oval(60, 66, 38), "bone"),
    // Four norths.
    line([0, 90, 180, 270].map(N).join(""), 1.500, "coal"),
    line(ticks(60, 66, 34.500, 37, 32), 0.8, "coal"),
    body(poly(Array.from({ length: 16 }, (_, i) => polar(60, 66, i % 2 ? 6 : i % 4 ? 15 : 23, i * 22.5))), "steel"),
    line(arc(60, 66, 26, 48, 100) + arc(60, 66, 21, 60, 118) + arc(60, 66, 26, 228, 280) + arc(60, 66, 21, 240, 298), 1.200, "steel"),
    ...turn([body("M60 34L65 66L55 66Z", "accent"), body("M60 98L65 66L55 66Z", "coal")], 38, 60, 66),
    bead(60, 66, 3.600, "gold"),
    line("M30 54C33 44 40 37 48 34", 1.600),
  ];
})();

const midnightClock: Piece[] = [
  bar("M60 84L56 106", 2.200, "gold"),
  body(oval(55, 108, 8.500), "accent"),
  line("M50 106C51 103 54 101 57 101", 1.200),
  bar("M36 84L36 100M84 84L84 96", 1, "steel"),
  body("M32 98L40 98L38.500 112L33.500 112Z", "iron"), body("M80 94L88 94L86.500 108L81.500 108Z", "iron"),
  body("M26 34L94 34L94 84L60 92L26 84Z", "wood"),
  body("M60 2L106 38L98 44L60 16L22 44L14 38Z", "wood"),
  body("M60 -2L65 6L60 12L55 6Z", "gold"),
  body("M52 33L52 27C52 20 68 20 68 27L68 33Z", "void"),
  body("M56 33C55 28 57 25 60 25C63 25 65 28 64 33L62.500 33L60 36L57.500 33Z", "bone"),
  flat(oval(58.500, 29, 1.100) + oval(61.700, 29, 1.100), "void"),
  body(oval(60, 60, 21.500), "bone"),
  line(ticks(60, 60, 16, 20, 12), 1.800, "coal"),
  body("M58 61L60 41.500L62 61Z", "coal"), body("M57.500 60L60 48L62.500 60Z", "coal"),
  bead(60, 60, 2.400, "accent"),
  line("M31 40L31 80M89 40L89 80", 1),
];

const calendarLeaf: Piece[] = [
  ...turn(
    [
      body("M24 18L30 22L35 17L42 22L48 17L54 21L61 17L68 22L74 17L80 21L86 17L93 21L98 18L98 92L78 108L22 108Z", "parchment"),
      body("M98 92L78 108L80 90Z", "bone"),
      flat("M24 24L98 24L98 36L23.500 36Z", "accent"),
      line("M34 30L56 30M62 30L74 30", 2, "bone"),
      // The thirtieth of February.
      line("M36 52C38 45 54 45 54 55C54 61 48 63 44 63C50 63 56 66 56 73C56 84 38 85 35 76", 4.600, "coal"),
      line(oval(76, 64.500, 9, 16.500), 4.600, "coal"),
      line("M34 94L66 94M34 99L56 99", 1, "coal"),
      bead(38, 21, 1.500, "void"),
    ],
    -7, 60, 62, 0.98,
  ),
];

/** A brush laid across the circle it has just drawn. */
const brush: Piece[] = [
  line("M92 34C78 14 44 10 26 32C8 56 18 92 46 102C74 112 102 90 102 64C102 56 100 50 97 44", 9, "coal"),
  line("M92 34C78 14 44 10 26 32C8 56 18 92 46 102C74 112 102 90 102 64", 1.200),
  line("M99 47C98 45 97 43 96 41M102 54L100 49", 3.500, "coal"),
  ...turn(
    [
      body("M55 -4L65 -4L66 66L54 66Z", "wood"),
      line("M55.500 10L64.500 10M55.500 30L64.500 30M55.200 50L64.800 50", 1.300),
      bar("M60 -4C60 -12 66 -12 66 -7", 1.500, "accent"),
      body("M52.500 64L67.500 64L68 76L52 76Z", "gold"),
      line("M53 68L67.500 68M53 72L67.800 72", 0.9),
      body("M52 76L68 76C72 88 66 100 60 114C54 100 48 88 52 76Z", "coal"),
      line("M57 79C55 90 57 98 60 108M63 79C65 90 63 98 60 108", 0.9),
      bead(60, 113, 2.200, "accent"),
    ],
    38, 60, 60, 0.94,
  ),
];

/** Folded paper and a flame no larger than a nail. */
const paperLantern: Piece[] = [
  bar("M60 2L60 14", 1.400, "steel"),
  bar(oval(60, 5, 3.500), 1.300, "gold"),
  body("M44 14L76 14L79 22L41 22Z", "wood"),
  body("M42 22C16 34 12 70 34 90L86 90C108 70 104 34 78 22Z", "parchment"),
  flat("M56 88C44 76 50 62 58 52C58 60 63 60 62 50C74 62 76 78 64 88Z", "ember"),
  flat("M58 88C52 80 56 72 60 66C64 72 68 80 62 88Z", "bone"),
  line("M29 34C48 40 72 40 91 34M20 48C44 56 76 56 100 48M19 63C44 71 76 71 101 63M25 78C46 85 74 85 95 78", 1.100, "leather"),
  line("M50 22C36 40 36 72 46 90M70 22C84 40 84 72 74 90", 0.8, "leather"),
  body("M32 90L88 90L84 98L36 98Z", "wood"),
  bar("M60 98L60 106", 1.500, "accent"),
  body("M56 105L64 105L66 120L54 120Z", "accent"),
  line("M58 108L57 119M60 108L60 119M62 108L63 119", 0.8),
];

/** The king of the board, on his side, where he chose to be. */
const fallenKing: Piece[] = [
  body(oval(60, 100, 52, 9), "coal"),
  line("M14 100C30 106 90 106 106 100", 1),
  ...turn(
    [
      body(lathe("M60 6L63.500 6L63.500 13L70 13L70 20L63.500 20L63.500 27C76 25 86 33 83 45C81 52 76 57 72 60L77 65L68 69C68 80 74 89 84 95L86 106L60 106Z"), "blood"),
      line("M48 60L72 60M43 65L77 65M52 69L68 69M36 95L84 95", 1.200),
      line("M53 33C49 39 50 48 55 55M67 33C71 39 70 48 65 55M60 28L60 56", 1),
      bead(60, 45, 3, "gold"),
      body("M34 95L86 95L88 106L32 106Z", "iron"),
      line("M35 100L87 100", 1),
    ],
    78, 60, 66, 0.92,
  ),
  bead(24, 104, 1.800, "bone"), bead(31, 108, 1.200, "bone"), bead(98, 106, 1.500, "bone"),
];

export const HIDDEN: Record<string, Piece[]> = {
  moonstone, fang, "chess-knight": chessKnight, bat, coffin, snuffer, "hand-mirror": handMirror, dice, planchette,
  "wild-compass": wildCompass, "midnight-clock": midnightClock, "calendar-leaf": calendarLeaf,
  brush, "paper-lantern": paperLantern, "fallen-king": fallenKing,
};

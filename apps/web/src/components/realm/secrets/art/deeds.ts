import { arc, bar, bead, body, flame, flat, gear, lathe, line, mirror, oval, type Piece, polar, poly, rect, shift, ticks, turn } from "./kit";

/** The relics one deserves. A key is the id of the server (services/relics.ts). */

const both = (d: string) => d + mirror(d);
const leaf = (x: number, y: number, len: number, deg: number, fat = 0.3): string => {
  const at = (r: number, side: number): [number, number] => {
    const [px, py] = polar(x, y, r, deg);
    const [sx, sy] = polar(0, 0, side, deg + 90);
    return [px + sx, py + sy];
  };
  const p = [at(len * 0.3, len * fat), at(len * 0.75, len * fat * 0.8), at(len, 0), at(len * 0.7, -len * fat * 0.9), at(len * 0.25, -len * fat)].map((q) => q.map((v) => v.toFixed(1)).join(" "));
  return `M${x} ${y}C${p[0]} ${p[1]} ${p[2]}C${p[3]} ${p[4]} ${x} ${y}Z`;
};

/* ── Promises kept ── */

const seal: Piece[] = [
  body("M26 99C23 92 33 88 42 90C50 85 70 85 78 89C90 87 98 93 94 100C97 108 81 112 72 109C62 114 47 112 41 109C30 111 23 106 26 99Z", "accent"),
  line("M32 101C44 106 76 106 88 101", 0.9),
  body(lathe("M60 77L79 77L82 92C74 96 66 97 60 97"), "gold"),
  line("M41 82C52 86 68 86 79 82", 0.9),
  body(lathe("M60 70L74 70L76 78L60 78"), "brass"),
  body(lathe("M60 9C73 9 79 17 77 26C75 34 67 36 67 42C67 51 74 57 73 70L60 70"), "wood"),
  line("M53 42C57 44 63 44 67 42M48 62C54 65 66 65 73 62", 0.9),
];

const quill: Piece[] = [
  body("M34 90C32 82 34 76 38 72L33 74C34 62 41 54 47 49L41 50C48 36 62 20 92 8C96 22 92 38 84 50L88 49C84 60 77 67 70 72L74 72C64 82 48 88 34 90Z", "coal"),
  line("M40 82L52 80M42 75L60 74M46 66L72 62M50 58L80 50M56 48L86 38M63 38L90 27M72 28L92 18M82 18L91 11", 0.7),
  bar("M22 109C38 78 62 40 91 10", 1.8, "bone"),
  body("M22 111L27 97L31 99Z", "steel"),
  body("M16 101C20 107 21 110 18 113C14 116 9 113 11 109C12 106 15 105 16 101Z", "accent"),
];

const pact: Piece[] = [
  body("M31 24L91 24L86 92L26 92Z", "parchment"),
  line("M41 36L79 36M40 43L82 43M40 50L74 50M39 57L80 57M38 64L70 64", 1.1, "coal"),
  line("M38 78C42 70 46 84 50 76C54 70 54 82 60 77C64 74 66 79 70 76", 1.5, "accent"),
  body("M25 14C21 16 21 24 26 26L94 26C98 24 99 16 95 14Z", "parchment"),
  body(oval(25, 20, 4.5, 7), "bone"),
  line(oval(25, 20, 2, 3.4), 0.8, "coal"),
  body("M21 90C16 92 16 101 21 103L87 103C92 101 92 92 88 90Z", "parchment"),
  body(oval(88, 96.5, 4.5, 7), "bone"),
  line(oval(88, 96.5, 2, 3.4), 0.8, "coal"),
  body("M64 86L60 113L66 108L69 114L73 88Z", "blood"),
  body("M60 80C64 77 72 77 76 81C81 84 80 92 76 95C72 99 63 98 60 94C56 90 56 84 60 80Z", "accent"),
  line(arc(69, 87, 4.6, -30, 200), 1.3),
];

const gauntlet: Piece[] = [
  body("M40 72C28 70 19 60 18 47C22 41 29 43 31 50C33 57 38 58 43 59Z", "steel"),
  line("M20 53C24 55 28 54 32 52M26 63C30 63 33 60 35 57", 0.9),
  ...([[40, 21, 9.5], [50.5, 12, 10], [61.5, 14, 10], [72.5, 24, 9]] as const).flatMap(([x, y, w]): Piece[] => [
    body(`M${x} 52L${x} ${y + 6}C${x} ${y - 1} ${x + w} ${y - 1} ${x + w} ${y + 6}L${x + w} 52Z`, "steel"),
    line(`M${x} ${y + 13}C${x + 3} ${y + 16} ${x + w - 3} ${y + 16} ${x + w} ${y + 13}M${x} ${y + 24}C${x + 3} ${y + 27} ${x + w - 3} ${y + 27} ${x + w} ${y + 24}`, 0.9),
  ]),
  body("M38 78C35 66 36 55 39 49C52 44 72 44 83 50C85 58 85 68 80 78Z", "iron"),
  line("M39 57C52 52 70 52 84 57M38 65C52 60 70 60 84 65M38 72C52 68 70 68 82 72", 0.9),
  bead(60, 61, 4.4, "accent"),
  body("M38 76C52 72 68 72 81 76L92 104C74 113 46 113 28 104Z", "steel"),
  line("M33 96C50 104 70 104 88 96M36 87C52 93 68 93 85 87", 0.9),
  ...[34, 47, 60, 73, 86].map((x) => bead(x, 103.5 + (1 - ((x - 60) / 30) ** 2) * 4, 1.4, "bone")),
];

const sundial: Piece[] = [
  body(lathe("M60 78L72 78L70 92L80 100L82 110L60 110"), "stone"),
  body("M12 62C12 82 40 88 60 88C80 88 108 82 108 62L108 56L12 56Z", "iron"),
  body(oval(60, 56, 48, 21), "stone"),
  line(oval(60, 56, 41, 17), 0.9),
  line([-80, -64, -48, -32, -16, 0, 16, 32, 48, 64, 80].map((a) => { const s = Math.sin((a * Math.PI) / 180), c = Math.cos((a * Math.PI) / 180); return `M${60 + 33 * s} ${56 - 13.4 * c}L${60 + 40 * s} ${56 - 16.4 * c}`; }).join(""), 1.3),
  flat("M60 62L93 49L89 45Z", "void"),
  body("M60 63L32 58L62 12Z", "gold"),
  line("M42 55L56 34M50 56L59 42", 0.9),
  bead(89.5, 47.2, 2.2, "ember"),
];

const chain: Piece[] = (() => {
  const out: Piece[] = [];
  const at: [number, number, number][] = [[27, 18, 30], [43, 27, 118], [53, 42, 24], [51, 60, 100], [61, 74, 18], [77, 81, 116], [92, 94, 34]];
  at.forEach(([x, y, a], i) => out.push(bar(oval(x, y, 7, 12.5, a), 4.4, i === 6 ? "accent" : i % 2 ? "steel" : "iron")));
  // Each link passes over the next on one side.
  at.slice(0, -1).forEach(([x, y, a], i) => {
    const [nx, ny] = at[i + 1]!;
    const mid = Math.atan2(nx - x, y - ny) * (180 / Math.PI);
    const rel = ((mid - a) * Math.PI) / 180;
    const pts = [-0.42, 0, 0.42].map((o) => { const t = rel + o; const [ex, ey] = [7 * Math.sin(t), -12.5 * Math.cos(t)]; const r = (a * Math.PI) / 180; return [x + ex * Math.cos(r) - ey * Math.sin(r), y + ex * Math.sin(r) + ey * Math.cos(r)]; });
    if (i % 2) out.push(bar(`M${pts[0]!.join(" ")}Q${(2 * pts[1]![0]! - (pts[0]![0]! + pts[2]![0]!) / 2).toFixed(1)} ${(2 * pts[1]![1]! - (pts[0]![1]! + pts[2]![1]!) / 2).toFixed(1)} ${pts[2]!.join(" ")}`, 4.4, "steel"));
  });
  return out;
})();

const rosary: Piece[] = (() => {
  const out: Piece[] = [line("M60 78C22 78 14 12 60 12C106 12 98 78 60 78M60 78L60 92", 1, "steel")];
  const N = 25;
  for (let i = 0; i < N; i++) {
    const a = 180 + (360 * (i + 0.5)) / N;
    const [x, y] = polar(60, 45, 1, a);
    out.push(bead(60 + (x - 60) * 36, 45 + (y - 45) * 33, i % 6 === 3 ? 4.6 : 3.5, i % 6 === 3 ? "iron" : "bone"));
  }
  out.push(bead(60, 82, 3.2, "bone"), bead(60, 89, 2.6, "bone"));
  // A small skull, where others hang a cross.
  out.push(
    body("M60 92C69 92 73 98 72 104C71 107 68 108 68 110L67 115L53 115L52 110C52 108 49 107 48 104C47 98 51 92 60 92Z", "bone"),
    flat(oval(55.500, 103, 3, 3.2) + oval(64.5, 103, 3, 3.2), "void"),
    bead(55.5, 103.2, 1.2, "accent"),
    line("M60 106L59 109M57 111.500L57 115M60 111.500L60 115M63 111.500L63 115", 0.8, "coal"),
  );
  return out;
})();

const chalice: Piece[] = [
  body(lathe("M60 78L66 78C67 88 74 96 88 100L88 108L60 108"), "gold"),
  line("M34 103C50 107 70 107 86 103", 0.9),
  body(lathe("M60 54L66 54L65 62C74 63 76 69 74 73C72 77 66 77 66 82L60 82"), "gold"),
  line("M48 66C54 70 66 70 72 66", 0.9),
  bead(60, 69, 3.2, "accent"),
  body("M28 18C28 44 40 58 60 58C80 58 92 44 92 18Z", "brass"),
  body(oval(60, 18, 32, 8), "gold"),
  flat(oval(60, 19, 28, 5.800), "void"),
  flat("M33 20C40 16 80 16 87 20C80 25.500 40 25.500 33 20Z", "accent"),
  line("M40 20C50 18 62 18 70 19", 0.9),
  line("M33 34C48 42 72 42 87 34M36 42C50 49 70 49 84 42", 0.9),
  line("M42 38L46 45L50 39M56 40L60 47L64 40M70 39L74 45L78 38", 0.9),
];

const candelabra: Piece[] = [
  body(lathe("M60 84L66 84C68 94 76 98 86 101L88 110L60 110"), "brass"),
  bar("M60 64C40 72 24 64 24 46", 4, "brass"),
  bar("M60 64C80 72 96 64 96 46", 4, "brass"),
  body(lathe("M60 34L65 34L64 48C70 51 71 58 65 62L65 72C71 75 70 82 65 86L60 86"), "brass"),
  ...([[24, 46], [96, 46], [60, 35]] as const).flatMap(([x, y], i): Piece[] => [
    body(`M${x - 9} ${y - 5}L${x + 9} ${y - 5}C${x + 8} ${y + 2} ${x + 4} ${y + 3} ${x} ${y + 3}C${x - 4} ${y + 3} ${x - 8} ${y + 2} ${x - 9} ${y - 5}Z`, "gold"),
    body(`M${x - 4.5} ${y - 5}L${x - 4.5} ${y - (i === 2 ? 17 : 20)}C${x - 3} ${y - (i === 2 ? 19 : 22)} ${x + 3} ${y - (i === 2 ? 19 : 22)} ${x + 4.5} ${y - (i === 2 ? 17 : 20)}L${x + 4.5} ${y - 9}C${x + 5.5} ${y - 7} ${x + 5} ${y - 5} ${x + 4} ${y - 5}Z`, "bone"),
    line(`M${x - 2} ${y - 18}L${x - 2} ${y - 11}`, 1, "steel"),
    body(flame(x, y - (i === 2 ? 18 : 21), 15, i === 0 ? 2 : i === 1 ? -2 : 1), "ember"),
  ]),
  line("M33 105C50 109 70 109 86 105", 0.9),
];

const monstrance: Piece[] = [
  body(lathe("M60 78L65 78L64 90C74 92 84 98 86 104L88 112L60 112"), "brass"),
  line("M34 107C50 111 70 111 86 107", 0.9),
  body(poly(Array.from({ length: 48 }, (_, i) => polar(60, 44, [40, 25, 32, 25][i % 4]!, i * 7.5))), "gold"),
  line(ticks(60, 44, 24, 37, 12), 0.9),
  body(oval(60, 44, 23), "brass"),
  body(oval(60, 44, 18.500), "void"),
  line(oval(60, 44, 14.500), 3.2, "accent"),
  flat(oval(61, 45, 13), "void"),
  line(oval(60, 44, 20.700), 0.7),
  body(lathe("M60 83L68 83L68 89L60 89"), "gold"),
];

/* ── Bosses ── */

const brokenCrown: Piece[] = [
  body("M20 78L14 42L30 56L38 24L52 54L56 48L64 62L58 72L66 84L62 92C46 92 30 90 22 88Z", "gold"),
  flat("M22 80C36 85 50 86 63 86L62 92C46 92 30 90 22 88Z", "brass"),
  line("M20 78C34 83 50 84 65 83", 1),
  bead(14, 40, 3.4), bead(38, 21, 4),
  ...turn([body("M70 58L82 26L90 56L106 42L100 78L98 88C90 91 80 92 72 92L76 82L68 72Z", "gold"), line("M75 83C84 83 92 81 100 78", 1), bead(82, 23, 4), bead(107, 40, 3.4), bead(87, 70, 3.200, "accent")], 16, 86, 90),
  body("M34 62L41 68L34 75L27 68Z", "accent"),
  line("M52 60L48 68L54 74L50 82", 0.9),
  body("M58 104L66 100L68 106L62 109Z", "gold"),
  bead(47, 106, 2.6),
];

const dragonScale: Piece[] = [
  body("M60 5C86 20 104 46 99 74C95 96 76 108 62 115L57 108L52 112C38 104 24 92 21 74C16 46 34 20 60 5Z", "coal"),
  line("M60 17C80 30 94 50 90 72C87 90 73 100 60 107C47 100 33 90 30 72C26 50 40 30 60 17M60 30C75 41 84 55 81 71C79 84 69 92 60 98C51 92 41 84 39 71C36 55 45 41 60 30M60 44C69 52 75 60 73 71C71 79 66 84 60 88C54 84 49 79 47 71C45 60 51 52 60 44", 1),
  line("M60 8L60 106", 1.500),
  line("M27 60L37 63M25 72L36 72M29 84L39 80M93 60L83 63M95 72L84 72M91 84L81 80M40 96L46 89M80 96L74 89M33 46L42 52M87 46L78 52", 0.9),
  body("M60 57C67 62 70 68 67 75C65 80 62 82 60 84C58 82 55 80 53 75C50 68 53 62 60 57Z", "ember"),
  line("M60 62L60 79", 1),
];

const warHorn: Piece[] = [
  bar("M24 86C22 108 54 114 76 104C92 97 98 80 98 58", 2, "leather"),
  body("M74 12C86 6 104 20 105 36C100 76 64 102 15 94L13 85C48 86 68 66 74 12Z", "bone"),
  line("M70 44C78 46 88 52 94 60M58 65C66 67 74 73 79 80", 1, "coal"),
  body("M66 52C74 54 84 60 90 68L85 76C78 67 70 61 62 59Z", "gold"),
  body("M40 78C46 80 52 86 55 91L46 94C43 89 39 85 33 83Z", "gold"),
  body("M20 83L12 81C9 85 9 93 13 97L21 95C18 91 18 87 20 83Z", "gold"),
  body(oval(89.500, 24, 10, 19, -48), "gold"),
  flat(oval(90, 23.700, 6.500, 15, -48), "void"),
  bead(77, 64, 2.6, "accent"),
];

/* ── Time ── */

const hourglass: Piece[] = [
  body(rect(24, 100, 72, 10), "wood"),
  body(rect(24, 10, 72, 10), "wood"),
  bar("M31 20L31 100M89 20L89 100", 4, "wood"),
  body("M38 21L82 21C84 44 66 52 64 60C66 68 84 76 82 99L38 99C36 76 54 68 56 60C54 52 36 44 38 21Z", "glass"),
  flat("M43 38C52 41 68 41 77 38C73 48 63 53 60.700 60L59.300 60C57 53 47 48 43 38Z", "accent"),
  line("M60 60L60 86", 1.2, "accent"),
  flat("M39 98C44 91 54 88 60 81C66 88 76 91 81 98Z", "accent"),
  line("M43 27C44 36 48 42 52 46M44 92C45 85 48 80 52 76", 1),
  bead(31, 60, 3.8, "gold"), bead(89, 60, 3.8, "gold"),
  line("M28 15L92 15M28 105L92 105", 0.9),
];

const vanitas: Piece[] = [
  body("M60 32C84 30 98 46 97 65C96 75 91 79 88 82C88 89 86 93 82 94L80 108C70 113 52 113 42 108L39 94C35 93 33 89 33 82C29 79 24 75 23 65C22 46 36 32 60 32Z", "bone"),
  flat("M33 66C36 58 52 58 55 67C56 76 50 82 44 82C37 82 31 75 33 66Z", "void"),
  flat(mirror("M33 66C36 58 52 58 55 67C56 76 50 82 44 82C37 82 31 75 33 66Z"), "void"),
  flat("M60 78C64 82 66 88 64 90C62 91 61 89 60 89C59 89 58 91 56 90C54 88 56 82 60 78Z", "void"),
  line("M42 97C52 101 68 101 80 97M47 95L47 104M52 96L52 106M57 97L57 107M63 97L63 107M68 96L68 106M73 95L73 104", 1, "coal"),
  line("M76 40C80 46 76 50 80 56M36 44C32 50 31 54 31 58", 0.9, "coal"),
  body("M47 36C45 32 49 30 50 30L50 17C52 14 68 14 70 17L70 28C73 30 75 34 73 38C72 43 69 41 69 36C66 35 63 36 62 42C61 48 57 47 57 41C56 35 49 40 47 36Z", "bone"),
  body(flame(60, 16, 14, 2), "ember"),
  bead(45, 71, 1.7, "ember"), bead(75, 71, 1.7, "ember"),
];

const lantern: Piece[] = [
  bar(arc(60, 15, 8.500, 0, 360), 2.800, "iron"),
  body(lathe("M60 22L66 22L68 28C78 30 86 38 88 46L60 46"), "iron"),
  line("M46 38L46 42M53 36L53 42M60 35L60 42M67 36L67 42M74 38L74 42", 1.6, "void"),
  body(rect(33, 46, 54, 50), "coal"),
  flat(rect(41, 53, 38, 37), "void"),
  flat("M41 90L41 70C50 58 70 58 79 70L79 90Z", "blood"),
  body(flame(60, 86, 25, 2), "ember"),
  body(rect(55, 85, 10, 6), "bone"),
  body("M87 48L108 42L108 100L87 94Z", "iron"),
  line("M91 53L104 49L104 93L91 89Z", 0.9),
  bead(104, 71, 2.2, "gold"),
  body(lathe("M60 96L90 96L94 110L60 110"), "iron"),
  line("M29 104L91 104M41 71L79 71M60 53L60 60", 0.9),
];

const weathercock: Piece[] = [
  bar("M60 70L60 114", 3.4, "iron"),
  bar("M20 92L98 92", 3, "iron"),
  body("M8 92L24 84L24 100Z", "iron"),
  body("M96 84L110 84L104 92L110 100L96 100L90 92Z", "iron"),
  bead(60, 92, 4.6, "gold"), bead(60, 76, 3.4, "gold"),
  body("M20 36L32 32C33 24 42 22 46 28C50 36 50 44 56 50C64 54 72 48 74 38C76 22 88 10 106 12C98 16 98 20 102 26C96 24 94 28 97 35C93 33 91 38 92 44C91 60 78 74 62 75C48 75 38 66 37 54C36 49 34 45 32 41Z", "brass"),
  line("M50 56C56 66 72 64 80 54M56 60C62 66 72 65 78 59M80 42C82 30 88 20 98 16M86 44C87 34 90 28 96 24", 1),
  body("M31 31C27 24 33 20 35 24C35 16 42 16 42 22C46 17 51 22 47 29C42 25 35 26 31 31Z", "accent"),
  body("M32 41C29 43 28 50 31 52C35 51 36 46 35 43Z", "accent"),
  bead(37, 32, 1.6, "void"),
];

const stoppedWatch: Piece[] = [
  bar("M60 14C74 2 92 8 104 4", 1.800, "gold"),
  bar(arc(60, 15, 6.500, 0, 360), 2.400, "gold"),
  body(rect(54.5, 20, 11, 8), "gold"),
  body(oval(60, 68, 43), "gold"),
  body(oval(60, 68, 36.500), "bone"),
  line(ticks(60, 68, 29, 34, 12), 2, "coal"),
  line(ticks(60, 68, 32, 34, 60), 0.6, "coal"),
  line(oval(60, 84, 7), 0.8, "coal"),
  body("M57.500 69L60 38L62.500 69Z", "coal"),
  body("M58 67L47 47L62 66Z", "coal"),
  bead(60, 68, 2.8, "accent"),
  line("M88 46L74 58L78 66L66 78L70 88L62 99M74 58L62 56M66 78L52 80", 1.1, "steel"),
];

const astrolabe: Piece[] = [
  bar(arc(60, 11, 5.500, 0, 360), 2.200, "gold"),
  body("M50 24C52 17 68 17 70 24L66 28L54 28Z", "gold"),
  body(oval(60, 68, 45), "brass"),
  line(oval(60, 68, 40), 0.9),
  line(ticks(60, 68, 40.500, 44, 72), 0.6),
  line(ticks(60, 68, 37, 44, 12), 1.100),
  flat(oval(60, 68, 36), "void"),
  bar(oval(60, 60, 23), 3, "gold"),
  bar(oval(60, 68, 33), 2.200, "gold"),
  bar("M27 68C40 62 80 62 93 68", 2.200, "gold"),
  body("M44 82L38 92L49 86Z", "gold"), body("M74 84L82 92L79 81Z", "gold"), body("M40 48L33 40L44 43Z", "gold"), body("M80 50L90 44L82 57Z", "gold"),
  ...turn([body("M57 28L60 22L63 28L63 108L60 114L57 108Z", "steel")], 38, 60, 68),
  bead(60, 68, 4.4, "accent"),
];

const scales: Piece[] = [
  body(lathe("M60 92L66 92C72 98 84 100 84 104L86 112L60 112"), "brass"),
  body(lathe("M60 14L64 18L63 30C67 34 67 40 63 44L64 94L60 94"), "brass"),
  bar("M17 38C34 24 52 30 60 28C68 26 86 14 103 22", 3.200, "gold"),
  bead(60, 27, 5, "gold"), bead(60, 12, 3.4, "gold"),
  line("M17 38L6 76M17 38L30 76M17 38L18 76M103 22L91 60M103 22L115 60M103 22L103 60", 0.9),
  body("M4 76L33 76C31 87 24 89 18.500 89C13 89 6 87 4 76Z", "brass"),
  body("M89 60L118 60C116 71 109 73 103.500 73C98 73 91 71 89 60Z", "brass"),
  body("M18.500 76C8 69 8 61 13 60C16 59 18 61 18.500 64C19 61 21 59 24 60C29 61 29 69 18.500 76Z", "accent"),
  body("M94 59C96 48 104 44 113 42C114 50 108 57 99 59Z", "bone"),
  line("M95 60C100 54 106 48 112 43", 0.8, "coal"),
];

/* ── Study ── */

const ravenSkull: Piece[] = [
  body("M14 84C36 88 58 88 82 82C92 82 95 88 88 92C70 100 38 98 14 84Z", "bone"),
  body("M4 78C18 58 38 46 58 40C70 26 98 26 108 44C116 60 108 78 92 82C82 85 76 78 66 76C44 74 22 78 4 78Z", "bone"),
  flat("M70 56C70 46 82 42 90 48C96 54 94 66 86 69C78 71 70 66 70 56Z", "void"),
  line("M79 56C82 52 87 53 88 57", 0.9),
  bead(82, 59, 2.8, "accent"),
  flat("M34 63C42 58 50 56 56 56C54 61 44 65 34 66Z", "void"),
  line("M58 40C60 50 62 58 66 66M6 77C24 72 46 70 66 73M94 36C98 44 100 52 99 62", 0.9, "coal"),
  flat("M100 72C104 68 108 70 106 75C103 79 98 78 100 72Z", "void"),
];

const claspedBook: Piece[] = [
  body("M88 20L103 27L103 99L88 106Z", "parchment"),
  line("M91 22L91 104M94 23.500L94 103M97 25L97 101M100 26L100 100", 0.8, "coal"),
  body("M28 13L90 20L90 106L28 113Z", "leather"),
  body("M28 13C19 14 16 20 16 26L16 101C16 108 20 113 28 113Z", "leather"),
  line("M16 34C20 31 24 31 28 32M16 54C20 51 24 51 28 52M16 76C20 73 24 73 28 74M16 96C20 93 24 93 28 94", 1.6, "gold"),
  line("M36 22L82 27L82 99L36 105Z", 0.9),
  body("M28 13L46 15L28 33Z", "gold"), body("M90 20L90 38L74 18.200Z", "gold"), body("M28 113L28 93L46 111Z", "gold"), body("M90 106L74 107.800L90 88Z", "gold"),
  body(oval(59, 62, 15, 17), "gold"),
  flat(oval(59, 62, 11.500, 13.500), "void"),
  body("M64 51C54 53 49 60 51 67C53 73 60 75 66 72C59 71 56 66 57 61C58 56 61 53 64 51Z", "accent"),
  body("M78 38L106 44L106 52L78 47Z", "gold"), body("M78 80L106 77L106 85L78 89Z", "gold"),
  bead(83, 43.500, 1.5, "void"), bead(83, 84, 1.5, "void"),
];

const owl: Piece[] = [
  body(rect(32, 102, 56, 10), "wood"),
  body("M28 12C36 18 44 20 60 20C76 20 84 18 92 12C91 22 91 28 90 34C97 54 96 82 80 102L40 102C24 82 23 54 30 34C29 28 29 22 28 12Z", "stone"),
  body("M30 44C22 60 24 84 40 100C46 88 44 60 30 44Z", "coal"),
  body("M90 44C98 60 96 84 80 100C74 88 76 60 90 44Z", "coal"),
  line("M50 60C53 65 57 65 60 60C63 65 67 65 70 60M46 69C50 74 54 74 57 69M57 69C59 74 61 74 63 69M63 69C66 74 70 74 74 69M50 78C53 83 57 83 60 78C63 83 67 83 70 78M50 87C53 92 57 92 60 87C63 92 67 92 70 87", 1.1),
  body(oval(45, 39, 13.500), "iron"), body(oval(75, 39, 13.500), "iron"),
  line(ticks(45, 39, 9, 12.500, 18) + ticks(75, 39, 9, 12.500, 18), 0.8),
  body(oval(45, 39, 8), "ember"), body(oval(75, 39, 8), "ember"),
  flat(oval(46, 39, 4) + oval(74, 39, 4), "void"),
  body("M60 42L66 48L60 58L54 48Z", "bone"),
  bar("M50 102L50 107M55 102L55 107M65 102L65 107M70 102L70 107", 2.200, "bone"),
];

const laurel: Piece[] = (() => {
  const out: Piece[] = [];
  const side = (s: 1 | -1) => {
    out.push(bar(s > 0 ? arc(60, 58, 40, 178, 22) : arc(60, 58, 40, 182, 338), 1.800, "wood"));
    for (let i = 0; i < 9; i++) {
      if (s > 0 && i === 6) continue; // one leaf has fallen
      const a = s > 0 ? 166 - i * 17 : 194 + i * 17;
      const [x, y] = polar(60, 58, 40, a);
      const len = 19 - i * 0.500;
      out.push(body(leaf(x, y, len, a - s * 52, 0.26), i % 3 === 1 ? "parchment" : "brass"), body(leaf(x, y, len * 0.92, a - s * 128, 0.26), i % 3 ? "brass" : "parchment"));
      const tip = polar(x, y, len * 0.8, a - s * 52);
      const tip2 = polar(x, y, len * 0.72, a - s * 128);
      out.push(line(`M${x} ${y}L${tip.join(" ")}M${x} ${y}L${tip2.join(" ")}`, 0.6, "coal"));
    }
  };
  side(-1);
  side(1);
  out.push(body("M60 96L44 114L51 113L54 118L63 100Z", "accent"), body("M60 96L76 114L69 113L66 118L57 100Z", "accent"), bead(60, 97, 4.600, "accent"));
  return out;
})();

const mask: Piece[] = [
  bar("M97 62L84 116", 3.600, "gold"),
  body("M32 40C20 30 16 16 20 4C32 10 40 22 42 36Z", "coal"), body("M44 36C36 24 38 10 46 2C54 12 56 26 52 38Z", "blood"),
  line("M22 8C26 20 32 30 40 38M46 6C46 18 47 28 49 36", 0.9),
  body("M12 44C26 34 46 36 60 43C74 36 94 34 108 44C110 62 100 82 80 82C70 82 66 72 60 66C54 72 50 82 40 82C20 82 10 62 12 44Z", "bone"),
  flat("M60 43C74 36 94 34 108 44C110 62 100 82 80 82C70 82 66 72 60 66Z", "coal"),
  flat("M24 54C32 46 46 50 51 58C44 66 30 66 24 54Z", "void"),
  flat(mirror("M24 54C32 46 46 50 51 58C44 66 30 66 24 54Z"), "void"),
  line("M22 51C32 43 48 47 54 57M66 57C72 47 88 43 98 51", 1.300, "gold"),
  line("M12 44C26 34 46 36 60 43C74 36 94 34 108 44", 1.600, "gold"),
  line("M28 72C24 68 21 63 20 58M92 72C96 68 99 63 100 58", 0.9, "steel"),
  body("M60 46L65 53L60 60L55 53Z", "accent"),
  body("M38 70C41 75 42 78 39.500 80C36 82 33 79 34.500 76C35.500 74 37.500 73 38 70Z", "accent"),
];

const bell: Piece[] = [
  bar(arc(60, 15, 8, -110, 110), 4, "brass"),
  bead(60, 100, 8, "iron"),
  body(lathe("M60 17L70 18C82 22 82 40 84 56C86 74 92 84 102 92L102 98L60 98"), "brass"),
  line("M39 34C50 38 70 38 81 34M36 60C50 65 70 65 84 60M32 70C48 76 72 76 88 70M20 92C44 99 76 99 100 92", 1),
  line("M46 45L50 53L54 45M57 46L61 54L65 46M69 45L73 53L77 45", 1),
  line("M70 98L67 86L73 78L68 68L72 60", 2, "void"),
  line("M71 98L68.500 86L74.500 78L69.500 68L73 61", 0.7, "accent"),
];

const dagger: Piece[] = [
  body("M53 48L67 48L65 90L60 116L55 90Z", "steel"),
  line("M60 50L60 104", 1.4, "coal"), line("M62 50L62 98", 0.7),
  body(lathe("M60 18L65 20L66 30L65 41L60 41"), "leather"),
  line("M54 23L66 26M54 28L66 31M54 33L66 36M54 38L65 40", 1, "gold"),
  body("M28 38C34 44 44 42 60 41C76 42 86 44 92 38C96 40 96 47 91 49C78 50 72 51 60 53C48 51 42 50 29 49C24 47 24 40 28 38Z", "gold"),
  body("M60 6L69 12L66 20L54 20L51 12Z", "gold"),
  bead(60, 46.500, 3.6, "accent"), bead(60, 13.500, 2.600, "accent"),
];

const metronome: Piece[] = [
  body("M46 14L74 14L92 98L28 98Z", "wood"),
  body("M50 22L70 22L82 88L38 88Z", "coal"),
  body("M56 26L64 26L68 88L52 88Z", "brass"),
  line("M56 34L64 34M56 42L65 42M55 50L65 50M55 58L66 58M54 66L66 66M54 74L67 74", 0.9),
  bar("M60 90L86 8", 2, "steel"),
  body("M70 36L84 40L80 54L66 50Z", "accent"),
  body(lathe("M60 98L96 98L98 110L60 110"), "wood"),
  bead(40, 104, 2, "gold"), bead(80, 104, 2, "gold"),
  line("M90 12C98 18 102 24 104 32M96 6C103 11 107 16 110 22", 1),
];

/* ── The forge ── */

const hammer: Piece[] = [
  ...turn(
    [
      body("M56 40L64 40L65 114C63 117 57 117 55 114Z", "wood"),
      line("M58 58L58 100M61.500 62L61.500 108", 0.7),
      body(rect(54, 13, 12, 6), "wood"),
      body("M36 18L82 18C85 18 86 20 86 22L86 40C86 42 85 44 82 44L36 44L30 42C22 38 16 34 12 32L12 29C16 27 22 24 30 20Z", "iron"),
      body(rect(80, 15, 10, 32), "steel"),
      line("M36 18L36 44M46 18L46 44M74 18L74 44", 0.9),
    ],
    32, 60, 62, 0.94,
  ),
  body("M26 60L30 68L38 70L30 73L27 81L23 73L15 70L23 68Z", "ember"),
  bead(41, 84, 1.9, "ember"), bead(12, 86, 1.500, "ember"), bead(36, 55, 1.500, "ember"),
];

const anvil: Piece[] = [
  body("M6 44C20 46 30 46 38 46L38 36L102 36L102 52C88 54 78 60 76 72C77 82 88 86 96 90L96 106L26 106L26 90C36 86 46 82 48 72C46 64 40 60 30 57C18 55 8 52 6 44Z", "iron"),
  line("M38 46L102 46M28 96L94 96", 0.9),
  flat(rect(90, 38, 5, 5), "void"),
  body("M46 27L88 27L91 36L43 36Z", "ember"),
  line("M50 31L84 31", 1),
  line("M40 24L34 16M56 21L54 9M70 21L74 8M86 23L94 14", 1.500, "ember"),
];

const crossbow: Piece[] = turn(
  [
    bar("M14 42C30 26 46 22 60 22C74 22 90 26 106 42", 5, "steel"),
    line("M14 42L60 62L106 42", 1.1),
    body("M54 16L66 16L67 74C72 80 72 90 70 112L52 112C50 90 48 80 53 74Z", "wood"),
    line("M57 78L57 108M63 80L63 108", 0.8),
    bar("M50 86C42 90 40 98 44 104", 2.600, "iron"),
    bar("M60 6L60 64", 2.400, "bone"),
    body("M60 0L65.500 12L54.500 12Z", "accent"),
    body("M54 58L66 58L66 66L54 66Z", "gold"),
    bar("M50 18C50 8 70 8 70 18", 2.600, "iron"),
  ],
  28, 60, 58, 0.95,
);

const horseshoe: Piece[] = [
  body("M24 12L41 14C38 30 36 44 40 60C44 78 52 84 60 84C68 84 76 78 80 60C84 44 82 30 79 14L96 12C102 32 104 52 98 72C91 96 76 106 60 106C44 106 29 96 22 72C16 52 18 32 24 12Z", "iron"),
  line("M30 24C26 42 26 56 31 72C37 88 48 95 60 95C72 95 83 88 89 72C94 56 94 42 90 24", 1.100),
  flat([[27, 34], [27.500, 52], [33, 70], [87, 70], [92.500, 52], [93, 34]].map(([x, y]) => rect(x! - 1.900, y! - 3.600, 3.800, 7.200)).join(""), "void"),
  body("M46 87L53 90L50 97L43 94Z", "void"),
  ...turn([body("M94 82L100 82L99 86L98 110L97 114L96 110L95 86Z", "ember")], 24, 97, 98),
];

const stainedGlass: Piece[] = [
  body("M60 3C88 16 98 36 98 58L98 116L22 116L22 58C22 36 32 16 60 3Z", "stone"),
  flat("M60 12C82 24 91 40 91 58L91 109L29 109L29 58C29 40 38 24 60 12Z", "void"),
  flat("M58 17C44 26 34 38 32 54L48 48C52 42 55 38 58 37Z", "blood"),
  flat("M62 17C76 26 86 38 88 54L72 48C68 42 65 38 62 37Z", "steel"),
  flat("M32 58L45 52C43 58 43 66 46 71L32 78Z", "ember"),
  flat("M88 58L75 52C77 58 77 66 74 71L88 78Z", "accent"),
  flat(oval(60, 59, 13), "bone"),
  flat("M66 48C58 49 53 55 54 62C55 68 60 71 66 70C60 68 58 64 59 59C60 54 62 50 66 48Z", "accent"),
  flat("M32 82L48 74C51 77 54 78 58 79L58 92L32 100Z", "steel"),
  flat("M32 104L58 96L58 106L32 106Z", "blood"),
  flat("M62 96L88 104L88 106L62 106Z", "ember"),
  // One pane is missing: the night comes in.
  line("M62 79C66 78 69 77 72 74L88 82L88 100L62 92Z", 1, "steel"),
  line("M70 82L76 88L74 94M76 88L84 87", 0.8, "steel"),
  line("M35 70L42 66M36 96L52 90M80 34L84 46M38 40L46 32M68 104L82 104", 0.9),
];

const brainJar: Piece[] = [
  body("M32 30C32 18 44 12 60 12C76 12 88 18 88 30L88 96L32 96Z", "glass"),
  flat("M34 36L86 36L86 95L34 95Z", "glass"),
  line("M34 36C46 39 74 39 86 36", 0.9),
  body("M40 66C36 58 40 50 47 50C48 43 57 41 61 45C66 40 76 43 77 50C85 52 86 62 82 67C82 75 74 78 68 75C62 80 53 79 50 75C44 76 39 72 40 66Z", "bone"),
  line("M46 56C50 52 54 56 52 60C50 65 56 66 58 62M61 45C59 50 62 53 60 58M66 50C71 49 72 54 69 57C66 60 70 64 74 61M44 66C48 68 48 72 52 71M58 70C62 66 66 70 64 74M72 68C76 66 78 69 77 72", 1.200, "coal"),
  body("M62 78C64 84 63 88 65 93L59 93C60 88 58 84 57 78Z", "bone"),
  bar("M47 51L36 24M77 51L84 24", 1.400, "gold"),
  bead(47, 51, 2.200, "accent"), bead(77, 51, 2.200, "accent"),
  line("M44 88L44 84M78 86L78 80M80 90L80 88", 1.6, "steel"),
  line("M38 34L38 84", 1.600),
  body(rect(42, 6, 36, 9), "wood"),
  body(lathe("M60 96L94 96L98 112L60 112"), "wood"),
  body(rect(46, 100, 28, 8), "gold"),
  line("M50 104L70 104", 0.9, "coal"),
];

const clockworkHeart: Piece[] = [
  body("M66 32C64 20 66 10 74 6L84 10C78 14 78 22 80 32Z", "blood"),
  body("M48 34C44 24 38 20 32 20L34 9C46 10 56 18 60 32Z", "blood"),
  body("M60 32C74 22 98 28 101 48C104 74 80 96 62 113C38 104 16 82 18 54C20 34 44 26 60 32Z", "blood"),
  line("M84 34C94 44 94 60 86 74M92 40C99 50 97 62 92 72", 0.9),
  body(oval(58, 62, 25), "coal"),
  line(oval(58, 62, 22), 0.8),
  body(gear(50, 58, 15, 12), "gold"), flat(oval(50, 58, 7), "void"), bead(50, 58, 2.800, "bone"),
  body(gear(71, 71, 10.500, 9), "brass"), flat(oval(71, 71, 4.500), "void"), bead(71, 71, 2, "bone"),
  body(gear(70, 50, 7.500, 8), "steel"), bead(70, 50, 1.800, "void"),
  bar("M100 60L112 60", 3.200, "gold"),
  bar(oval(112, 53, 4, 5.500) + oval(112, 67, 4, 5.500), 2.200, "gold"),
  bead(35, 88, 1.700, "gold"), bead(84, 88, 1.700, "gold"),
];

/* ── The house ── */

const silverKey: Piece[] = turn(
  [
    bar(oval(60, 13, 8) + oval(46, 27, 8) + oval(74, 27, 8), 4, "moon"),
    body("M60 21C65 21 68 25 68 29C68 34 65 37 60 37C55 37 52 34 52 29C52 25 55 21 60 21Z", "moon"),
    bead(60, 29, 3.600, "accent"),
    body(rect(52, 36, 16, 5), "moon"),
    body(rect(56.500, 41, 7, 72), "moon"),
    body(rect(53.500, 50, 13, 4.500), "moon"),
    body("M63.500 84L84 84L84 90L78 90L78 95L84 95L84 108L74 108L74 101L70 101L70 108L63.500 108Z", "moon"),
  ],
  38, 60, 62, 0.96,
);

const honeyPot: Piece[] = [
  ...turn([bar("M60 -14L60 32", 3.400, "wood"), body(oval(60, 34, 9, 4), "wood")], 22, 58, 34),
  body("M34 34C18 48 16 84 32 104C40 111 80 111 88 104C104 84 102 48 86 34Z", "leather"),
  body(oval(60, 34, 28, 8), "wood"),
  flat(oval(60, 34.500, 23, 5.600), "ember"),
  body("M34 36C40 42 80 42 86 36C90 44 88 56 84 57C79 58 81 47 76 47C70 47 74 72 68 73C61 74 65 50 58 49C51 48 54 62 48 63C42 63 45 48 40 47C35 47 36 53 33 53C30 52 30 42 34 36Z", "ember"),
  line("M40 42C52 45 68 45 80 42M68 66L68 69", 1),
  body("M60 77C67 77 71 81 70 86C69 89 67 89 67 92L53 92C53 89 51 89 50 86C49 81 53 77 60 77Z", "bone"),
  flat(oval(56, 85, 2.300, 2.600) + oval(64, 85, 2.300, 2.600), "void"),
  bar("M48 98L72 104M72 98L48 104", 2.200, "bone"),
];

const spider: Piece[] = (() => {
  const hub = [60, 58] as const;
  const web = Array.from({ length: 8 }, (_, i) => polar(...hub, 56, i * 45 + 22.5));
  const rings = [22, 34, 46].map((r) => Array.from({ length: 8 }, (_, i) => { const a = polar(...hub, r, i * 45 + 22.5), m = polar(...hub, r * 0.8, i * 45 + 45), b = polar(...hub, r, i * 45 + 67.5); return `M${a.join(" ")}Q${m.join(" ")} ${b.join(" ")}`; }).join(""));
  const leg = (d: string) => [bar(d, 2.400, "steel"), bar(mirror(d), 2.400, "steel")];
  return [
    line(web.map((p) => `M${hub.join(" ")}L${p.join(" ")}`).join("") + rings.join(""), 0.6),
    ...leg("M65 44C78 34 84 24 92 8"), ...leg("M66 48C84 42 96 40 106 26"), ...leg("M66 52C84 54 98 62 108 80"), ...leg("M64 55C78 64 86 82 90 106"),
    body("M60 54C76 56 84 72 78 88C74 97 66 101 60 102C54 101 46 97 42 88C36 72 44 56 60 54Z", "steel"),
    body("M60 63C67 66 70 74 66 82C64 86 62 88 60 90C58 88 56 86 54 82C50 74 53 66 60 63Z", "accent"),
    line("M60 66L60 86M55 73L65 73", 0.9),
    body(oval(60, 46, 9.500, 10), "steel"),
    bar("M56 37C55 33 56 30 58 29M64 37C65 33 64 30 62 29", 1.600, "steel"),
    bead(56.500, 41, 1.500, "accent"), bead(63.500, 41, 1.500, "accent"),
  ];
})();

const phoenixFeather: Piece[] = [
  body("M58 100C40 92 30 78 34 64L26 68C22 54 30 44 38 38L30 38C34 22 50 8 72 2C70 10 72 14 76 18C86 26 90 36 86 46L94 44C94 58 86 66 80 70L86 72C82 86 72 96 58 100Z", "blood"),
  body("M58 86C46 78 42 66 46 56C48 44 56 32 66 20C76 32 78 46 74 58C72 70 66 80 58 86Z", "ember"),
  body("M60 74C52 68 50 58 54 50C56 44 60 40 64 36C69 44 70 54 67 61C66 67 63 71 60 74Z", "gold"),
  flat(oval(61.500, 57, 4.200, 7), "void"),
  line("M36 66C42 66 46 68 50 72M38 40C44 42 48 44 51 48M84 48C80 48 76 50 73 54M80 72C76 71 72 72 68 74M40 82C46 80 52 82 56 86", 1),
  bar("M60 74C58 88 54 100 46 116", 2.200, "bone"),
  body("M96 14C101 20 101 25 97 27C92 28 90 23 93 20C95 18 96 17 96 14Z", "ember"),
  bead(20, 30, 1.800, "ember"), bead(102, 62, 1.600, "ember"),
];

const urn: Piece[] = [
  bar("M40 38C18 32 16 62 34 70", 4, "stone"), bar("M80 38C102 32 104 62 86 70", 4, "stone"),
  body(lathe("M60 90L66 90C70 98 80 100 80 104L82 113L60 113"), "stone"),
  body(lathe("M60 34L74 34C92 44 96 60 84 76C78 86 68 90 68 94L60 94"), "stone"),
  line("M30 50C46 56 74 56 90 50M30 57C46 63 74 63 90 57", 1),
  line("M36 53L40 58M44 55L48 60M52 56L56 61M60 56.500L64 61.500M68 56L72 61M76 55L80 59M84 52L87 56", 0.9),
  body("M28 48C40 56 52 52 62 40L84 36C80 60 56 74 40 72C52 80 50 94 40 104C38 92 34 84 26 76C34 66 32 56 28 48Z", "blood"),
  line("M36 58C50 60 64 52 72 42M42 68C56 66 68 56 76 44M36 80C42 86 44 92 43 98", 1),
  body(lathe("M60 22L68 24C80 26 82 32 80 36L60 38"), "stone"),
  body(lathe("M60 12L65 16C67 20 64 22 64 25L60 25"), "gold"),
];

const ouroboros: Piece[] = [
  bar(arc(60, 60, 38, 28, 352), 14, "sage"),
  line(Array.from({ length: 34 }, (_, i) => { const a = 36 + i * 9; const [x1, y1] = polar(60, 60, 43.500, a), [m1, m2] = polar(60, 60, 38, a + 5), [x2, y2] = polar(60, 60, 32.500, a); return `M${x1} ${y1}Q${m1} ${m2} ${x2} ${y2}`; }).join(""), 0.9),
  body("M58 28C48 24 44 18 46 15C50 14 56 16 62 18L62 26Z", "sage"),
  body("M54 8C68 4 86 8 92 20C95 30 90 40 80 42C72 38 66 32 58 30L52 27C58 27 62 26 65 23C60 21 55 18 51 14Z", "sage"),
  body("M57 28L60 34L63 29Z", "bone"), body("M56 11L58 18L62 14Z", "bone"),
  bead(76, 19, 3.400, "accent"), line("M70 13C75 11 81 13 84 17M82 28C84 31 83 35 80 38", 1.100),
];

const stormVial: Piece[] = [
  body(rect(50, 5, 20, 12), "wood"),
  body("M48 17L72 17L72 24L69 26L69 42C88 50 98 64 94 82C90 102 76 112 60 112C44 112 30 102 26 82C22 64 32 50 51 42L51 26L48 24Z", "glass"),
  body("M34 62C36 54 44 54 47 57C50 50 62 49 65 56C72 52 82 56 83 63C90 66 88 74 82 74L38 74C30 73 29 65 34 62Z", "steel"),
  line("M44 62C48 60 52 62 53 66M62 60C67 59 71 62 71 67", 0.9),
  body("M62 74L48 92L58 92L52 108L74 86L63 86L70 74Z", "ember"),
  line("M42 78L38 86M80 78L77 86M46 98L43 103", 1.200, "moon"),
  line("M32 72C32 86 38 96 46 102", 1.700),
  bar("M48 29L72 29", 2.400, "leather"),
  body("M70 30L84 36L80 48L66 42Z", "parchment"), line("M71 36L79 39.500M70 39.500L76 42", 0.8, "coal"),
];

const handOfGlory: Piece[] = [
  body("M42 116L42 88C30 80 22 68 14 60C16 52 24 54 30 60L40 68L36 36C36 29 44 29 45 36L48 56L50 28C50 21 59 21 59 28L60 56L65 30C66 23 74 24 74 31L71 58L80 42C83 36 91 40 88 46L80 74C79 84 76 90 76 94L78 116Z", "parchment"),
  line("M40 44L44 43M42 52L46 51M51 38L58 38M51 46L59 46M66 40L72 41M67 48L72 49M78 52L83 54M46 76C54 72 66 72 74 76M52 82C54 90 52 98 50 104M64 82C66 90 66 98 68 104", 0.9, "coal"),
  body(flame(40.500, 30, 17, -1), "ember"), body(flame(54.500, 22, 18, 1), "ember"), body(flame(70, 25, 17, 2), "ember"), body(flame(87, 39, 16, 3), "ember"), body(flame(15, 56, 15, -2), "ember"),
  body("M38 96C50 101 68 101 80 96L80 106C68 111 50 111 38 106Z", "leather"),
  line("M39 101C52 106 68 106 79 101", 0.9),
  bead(60, 104, 2.600, "gold"),
];

const piercedCoin: Piece[] = [
  bar("M60 20C44 14 30 4 22 -2M60 20C72 10 88 8 98 -2", 2.400, "accent"),
  body("M61 12C84 10 105 28 107 54C110 82 90 106 64 110C38 113 14 94 11 66C8 38 28 14 61 12Z", "gold"),
  line(oval(59, 61, 40, 41), 1),
  line(ticks(59, 61, 42, 46, 44), 1.200),
  // A crowned moon in profile.
  body("M66 34C48 34 36 48 38 66C40 82 54 92 70 88C62 86 57 82 56 77L51 75L56 71L53 68L57 65C56 56 58 44 66 34Z", "brass"),
  line("M48 60C50 58 52 58 54 60", 1.200),
  body("M42 40L38 26L48 32L53 22L58 31L68 26L64 36C56 34 48 36 42 40Z", "brass"),
  line("M74 56L80 62L74 68M82 50L88 56M80 74L86 70", 1.200),
  body(oval(61, 19.500, 4.600), "void"),
  bar("M61 15C62 11 66 11 65 15", 2.400, "accent"),
];

/* ── Ranks ── */

const medallion: Piece[] = [
  bar("M16 2C20 22 40 32 60 32C80 32 100 22 104 2", 1.600, "steel"),
  ...[18, 25, 35, 47, 73, 85, 95, 102].map((x) => bead(x, 32 - ((x - 60) / 44) ** 2 * 24 - (Math.abs(x - 60) > 38 ? 4 : 0), 2.200, "steel")),
  bar(oval(60, 34, 4.500), 2, "steel"),
  body(oval(60, 76, 37), "iron"),
  line(ticks(60, 76, 32, 36, 36), 0.9),
  body(oval(60, 76, 30), "coal"),
  body("M33 76C44 60 76 60 87 76C76 92 44 92 33 76Z", "bone"),
  body(oval(60, 76, 11.500), "accent"),
  line(ticks(60, 76, 6, 10.500, 16), 0.8),
  flat("M60 66C63 70 63 82 60 86C57 82 57 70 60 66Z", "void"),
  bead(56.500, 72, 1.800, "bone"),
  line("M40 64L36 58M50 60L48 54M60 58L60 52M70 60L72 54M80 64L84 58", 1.200),
];

const signet: Piece[] = [
  bar(oval(60, 80, 29, 30), 7.500, "gold"),
  body("M34 58C30 50 34 44 42 42L78 42C86 44 90 50 86 58C78 66 42 66 34 58Z", "gold"),
  body("M60 6C78 6 90 18 90 32C90 46 78 56 60 56C42 56 30 46 30 32C30 18 42 6 60 6Z", "gold"),
  body("M60 12C74 12 84 21 84 32C84 43 74 51 60 51C46 51 36 43 36 32C36 21 46 12 60 12Z", "blood"),
  body("M64 17C53 18 46 25 47 33C48 41 56 46 66 44C58 42 54 37 55 31C56 25 59 20 64 17Z", "bone"),
  line("M70 24L70 32M66 28L74 28", 1.300),
  line("M34 88C38 100 48 107 60 107", 1.200),
];

const nightblade: Piece[] = turn(
  [
    body("M52.500 74L53 22L60 -6L67 22L67.500 74Z", "steel"),
    line("M60 0L60 72", 1.200, "coal"),
    line("M57 60L63 56L57 50L63 45L57 40L63 34L57 28", 1.300, "accent"),
    body("M20 58C28 78 44 82 60 82C76 82 92 78 100 58C104 78 86 95 60 95C34 95 16 78 20 58Z", "coal"),
    line("M26 72C36 86 48 89 60 89C72 89 84 86 94 72", 1),
    body(lathe("M60 94L64.500 94L66 104L64 118L60 118"), "leather"),
    line("M55 98L65 101M54 104L66 107M55 110L65 113", 1.100, "gold"),
    body(oval(60, 122, 6), "coal"),
    bead(60, 86, 4, "accent"), bead(60, 122, 2.400, "accent"),
  ],
  42, 60, 62, 0.86,
);

const crown: Piece[] = [
  body("M24 82C22 52 36 34 60 30C84 34 98 52 96 82Z", "blood"),
  line("M42 80C40 62 46 46 56 38M78 80C80 62 74 46 64 38", 1),
  bar("M22 82C14 48 36 28 60 26C84 28 106 48 98 82", 6, "gold"),
  bar("M60 26C56 44 56 62 58 82", 5, "gold"),
  ...[[17, 66], [20, 50], [29, 37], [43, 29.500], [77, 29.500], [91, 37], [100, 50], [103, 66], [57.500, 42], [57, 56], [57.500, 69]].map(([x, y]) => bead(x!, y!, 2.200, "bone")),
  body("M16 78L26 70L34 78L44 66L54 78L60 70L66 78L76 66L86 78L94 70L104 78L100 104C76 112 44 112 20 104Z", "gold"),
  line("M19 90C44 98 76 98 102 90M20 101C44 109 76 109 100 101", 1),
  body("M60 90L68 98L60 106L52 98Z", "accent"), bead(38, 97, 3.400, "moon"), bead(82, 97, 3.400, "moon"), bead(25, 93, 2, "accent"), bead(95, 93, 2, "accent"),
  bead(60, 21, 5.600, "gold"),
  body("M60 2C54 4 52 9 54 13C56 17 62 17 65 13C61 13 59 11 59 8C59 5 59 4 60 2Z", "bone"),
];

/* ── The gates ── */

/** The guard of a sword: a moon pierced in the iron, clouds, and the place of the blade. */
const swordGuard: Piece[] = [
  body("M60 6C78 4 92 12 101 25C113 40 115 62 109 79C102 100 82 114 60 114C38 114 18 100 11 79C5 62 7 40 19 25C28 12 42 4 60 6Z", "iron"),
  body(oval(60, 60, 45), "coal"),
  line(ticks(60, 60, 45, 51, 60), 0.8),
  // The open work: a crescent, three clouds, a branch.
  body("M84 28C97 36 101 53 94 66C96 50 90 38 76 33C78 31 81 29 84 28Z", "void"),
  body("M22 74C30 68 34 74 40 72C48 68 52 76 46 80C38 84 28 84 22 74Z", "void"),
  body("M30 90C38 86 44 90 50 88C56 88 56 95 50 97C42 99 34 97 30 90Z", "void"),
  body("M22 46C24 34 32 26 42 23C38 30 34 34 33 44C30 48 25 49 22 46Z", "void"),
  line("M70 92C82 90 92 82 97 72M78 89L82 97M86 84L93 90M74 91L72 98", 1.500, "gold"),
  bead(70, 92, 2, "accent"), bead(83, 97.500, 2, "accent"), bead(94, 91, 2, "accent"), bead(97, 71, 2, "accent"),
  body(oval(60, 60, 19, 24), "gold"),
  line(ticks(60, 60, 19.500, 23, 26), 0.8),
  body("M60 39L66 45L65 77L60 82L55 77L54 45Z", "void"),
  body("M40 54C44 56 44 64 40 66C36 64 36 56 40 54Z", "void"), body("M80 54C84 56 84 64 80 66C76 64 76 56 80 54Z", "void"),
];

export const DEEDS: Record<string, Piece[]> = {
  seal, quill, pact, gauntlet, sundial, chain, rosary, chalice, candelabra, monstrance,
  "broken-crown": brokenCrown, "dragon-scale": dragonScale, "war-horn": warHorn, "sword-guard": swordGuard,
  hourglass, vanitas, lantern, weathercock, astrolabe, "stopped-watch": stoppedWatch, scales,
  "raven-skull": ravenSkull, "clasped-book": claspedBook, owl, laurel, mask, bell, dagger, metronome,
  hammer, anvil, crossbow, horseshoe, "stained-glass": stainedGlass, "brain-jar": brainJar, "clockwork-heart": clockworkHeart,
  "silver-key": silverKey, "honey-pot": honeyPot, spider, "phoenix-feather": phoenixFeather, urn, ouroboros, "storm-vial": stormVial, "hand-of-glory": handOfGlory, "pierced-coin": piercedCoin,
  medallion, signet, nightblade, crown,
};
void [both, shift];

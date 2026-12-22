/**
 * The French AZERTY keyboard (ISO, with the < > key): what each key types, and the one finger that
 * plays it. Everything that shows a finger (screen keyboard, hands, letters, the real keyboard's
 * lights) takes its colour from here.
 */

export type Finger = "lp" | "lr" | "lm" | "li" | "lt" | "rt" | "ri" | "rm" | "rr" | "rp";
/** From the left little finger to the right one. */
export const FINGERS: Finger[] = ["lp", "lr", "lm", "li", "lt", "rt", "ri", "rm", "rr", "rp"];

/**
 * Neighbouring fingers are far apart for every kind of colour blindness (checked: ΔE ≥ 17), and
 * light and dark take turns. `led`: the same hue, saturated, for a lamp under a key.
 */
export const COLOURS: Record<Finger, { screen: string; led: string }> = {
  lp: { screen: "#E86FC5", led: "#ff0090" },
  lr: { screen: "#F2CE3A", led: "#ffc800" },
  lm: { screen: "#4C86F0", led: "#0030ff" },
  li: { screen: "#EF8130", led: "#ff6000" },
  lt: { screen: "#E6DFD1", led: "#ffffff" },
  rt: { screen: "#E6DFD1", led: "#ffffff" },
  ri: { screen: "#39C5D8", led: "#00ffd0" },
  rm: { screen: "#9A6BF0", led: "#8000ff" },
  rr: { screen: "#8FD14F", led: "#40ff00" },
  rp: { screen: "#E0405A", led: "#ff0000" },
};

export interface Key {
  /** KeyboardEvent.code */
  code: string;
  finger: Finger;
  /** Left edge and width, in key widths. */
  x: number;
  w: number;
  row: number;
  base?: string;
  shift?: string;
  altGr?: string;
  /** Name of a key that types nothing. */
  label?: string;
  /** Types nothing alone: the accent goes on the next letter. */
  dead?: boolean;
}

type Def = [code: string, finger: Finger, chars: string, w?: number];
// chars: base, Shift, AltGr. "=" before a name: a key that types nothing.
const ROWS: Def[][] = [
  [
    ["Backquote", "lp", "²"],
    ["Digit1", "lp", "&1"],
    ["Digit2", "lr", "é2~"],
    ["Digit3", "lm", '"3#'],
    ["Digit4", "li", "'4{"],
    ["Digit5", "li", "(5["],
    ["Digit6", "ri", "-6|"],
    ["Digit7", "ri", "è7`"],
    ["Digit8", "rm", "_8\\"],
    ["Digit9", "rr", "ç9^"],
    ["Digit0", "rp", "à0@"],
    ["Minus", "rp", ")°]"],
    ["Equal", "rp", "=+}"],
    ["Backspace", "rp", "=⌫", 2],
  ],
  [
    ["Tab", "lp", "=Tab", 1.5],
    ["KeyQ", "lp", "aA"],
    ["KeyW", "lr", "zZ"],
    ["KeyE", "lm", "eE€"],
    ["KeyR", "li", "rR"],
    ["KeyT", "li", "tT"],
    ["KeyY", "ri", "yY"],
    ["KeyU", "ri", "uU"],
    ["KeyI", "rm", "iI"],
    ["KeyO", "rr", "oO"],
    ["KeyP", "rp", "pP"],
    ["BracketLeft", "rp", "^¨"],
    ["BracketRight", "rp", "$£¤"],
    ["Enter", "rp", "=Entrée", 1.5],
  ],
  [
    ["CapsLock", "lp", "=Verr. maj", 1.75],
    ["KeyA", "lp", "qQ"],
    ["KeyS", "lr", "sS"],
    ["KeyD", "lm", "dD"],
    ["KeyF", "li", "fF"],
    ["KeyG", "li", "gG"],
    ["KeyH", "ri", "hH"],
    ["KeyJ", "ri", "jJ"],
    ["KeyK", "rm", "kK"],
    ["KeyL", "rr", "lL"],
    ["Semicolon", "rp", "mM"],
    ["Quote", "rp", "ù%"],
    ["Backslash", "rp", "*µ"],
  ],
  [
    ["ShiftLeft", "lp", "=Maj", 1.25],
    ["IntlBackslash", "lp", "<>"],
    ["KeyZ", "lp", "wW"],
    ["KeyX", "lr", "xX"],
    ["KeyC", "lm", "cC"],
    ["KeyV", "li", "vV"],
    ["KeyB", "li", "bB"],
    ["KeyN", "ri", "nN"],
    ["KeyM", "ri", ",?"],
    ["Comma", "rm", ";."],
    ["Period", "rr", ":/"],
    ["Slash", "rp", "!§"],
    ["ShiftRight", "rp", "=Maj", 2.75],
  ],
  [
    ["ControlLeft", "lp", "=Ctrl", 1.5],
    ["Fn", "lp", "=Fn"],
    ["MetaLeft", "lt", "=Win", 1.25],
    ["AltLeft", "lt", "=Alt", 1.25],
    ["Space", "rt", " ", 6],
    ["AltRight", "rt", "=AltGr", 1.5],
    ["ControlRight", "rp", "=Ctrl", 2.5],
  ],
];
/** Width of the whole block, in keys. */
export const WIDTH = 15;

export const KEYS: Key[] = ROWS.flatMap((row, r) => {
  let x = 0;
  return row.map(([code, finger, chars, w = 1]) => {
    const key: Key = { code, finger, x, w, row: r };
    x += w;
    if (chars.length > 1 && chars[0] === "=" && code !== "Equal") key.label = chars.slice(1);
    else [key.base, key.shift, key.altGr] = [...chars];
    if (code === "BracketLeft") key.dead = true;
    return key;
  });
});
export const KEY = new Map(KEYS.map((k) => [k.code, k]));

export interface Stroke {
  code: string;
  finger: Finger;
  /** The modifier held by the other hand (Shift) or by the right thumb (AltGr). */
  hold?: "ShiftLeft" | "ShiftRight" | "AltRight";
}
const isLeft = (f: Finger) => f[0] === "l";
const stroke = (k: Key, level: 0 | 1 | 2): Stroke => ({
  code: k.code,
  finger: k.finger,
  // Capitals: the Shift of the hand that does not play the letter.
  ...(level === 1 ? { hold: isLeft(k.finger) ? ("ShiftRight" as const) : ("ShiftLeft" as const) } : level === 2 ? { hold: "AltRight" as const } : {}),
});

const direct = new Map<string, Stroke>();
for (const k of KEYS) {
  if (k.dead) continue;
  [k.base, k.shift, k.altGr].forEach((c, i) => c && !direct.has(c) && direct.set(c, stroke(k, i as 0 | 1 | 2)));
}
direct.set("\n", stroke(KEY.get("Enter")!, 0));
const dead = KEY.get("BracketLeft")!;

/** The strokes that type a character, in order; empty when this keyboard cannot type it. */
export function strokesFor(char: string): Stroke[] {
  const one = direct.get(char);
  if (one) return [one];
  const [letter, mark, ...more] = [...char.normalize("NFD")];
  const under = letter && !more.length ? direct.get(letter) : undefined;
  if (under && (mark === "\u0302" || mark === "\u0308")) return [stroke(dead, mark === "\u0302" ? 0 : 1), under];
  return [];
}
export const fingerOf = (char: string): Finger | undefined => strokesFor(char).at(-1)?.finger;
export const canType = (text: string) => [...text].every((c) => strokesFor(c).length > 0);

/** The fingers at rest: the home row, thumbs on the space bar. */
export const HOME: Record<Finger, string> = { lp: "KeyA", lr: "KeyS", lm: "KeyD", li: "KeyF", lt: "Space", rt: "Space", ri: "KeyJ", rm: "KeyK", rr: "KeyL", rp: "Semicolon" };

/** Laptops lit by zones have four of them, side by side. */
export const zoneOf = (code: string): number => {
  const k = KEY.get(code);
  return k ? Math.min(3, Math.floor(((k.x + k.w / 2) / WIDTH) * 4)) : 0;
};

/**
 * The citadel as data: rooms, floors, stairs and ladders, and the things one can use. One unit is
 * one CSS pixel at zoom 1; y goes down, the ground is at 0, a hooded person is about 60 high.
 * Nothing here draws or moves: `walk.ts` moves people on it, `rooms/` draws it.
 */
export type RoomId = "hall" | "library" | "forge" | "tower" | "treasury" | "garden" | "laboratory" | "scriptorium" | "crypt" | "dungeon" | "roof";

export interface Box {
  x0: number;
  x1: number;
  /** Ceiling and floor. */
  y0: number;
  y1: number;
}
export interface RoomPlan extends Box {
  id: RoomId;
  /** Where one arrives when the room is chosen from the list, the wheel or a key. */
  stand: number;
  /** Which floor of `FLOORS` one stands on. */
  floor: string;
  /** The page it stands for. */
  path: string;
  /** Key that walks there (by its place on the keyboard, whatever the layout). */
  key: string;
}

/** In the order of the keys and of the list. */
export const ROOMS: RoomPlan[] = [
  { id: "hall", x0: 576, x1: 1216, y0: -294, y1: 0, stand: 706, floor: "ground", path: "/", key: "1" },
  { id: "library", x0: 576, x1: 1216, y0: -604, y1: -330, stand: 800, floor: "first", path: "/courses", key: "2" },
  { id: "forge", x0: 0, x1: 540, y0: -288, y1: 0, stand: 262, floor: "ground", path: "/projects", key: "3" },
  { id: "tower", x0: 100, x1: 480, y0: -1090, y1: -640, stand: 300, floor: "second", path: "/server", key: "4" },
  { id: "treasury", x0: 1330, x1: 1800, y0: -288, y1: 0, stand: 1540, floor: "ground", path: "/budget", key: "5" },
  { id: "garden", x0: 1836, x1: 2500, y0: -400, y1: 0, stand: 2120, floor: "ground", path: "/habits", key: "6" },
  { id: "laboratory", x0: 0, x1: 540, y0: -600, y1: -330, stand: 300, floor: "first", path: "/simulations", key: "7" },
  { id: "scriptorium", x0: 1330, x1: 1800, y0: -600, y1: -330, stand: 1520, floor: "first", path: "/languages", key: "8" },
  { id: "crypt", x0: 576, x1: 1800, y0: 44, y1: 330, stand: 1440, floor: "deep", path: "/bosses", key: "9" },
  { id: "roof", x0: 516, x1: 1800, y0: -1180, y1: -640, stand: 860, floor: "second", path: "/constellation", key: "0" },
  { id: "dungeon", x0: 0, x1: 540, y0: 44, y1: 330, stand: 250, floor: "deep", path: "/server/network", key: "-" },
];
export const room = (id: RoomId) => ROOMS.find((r) => r.id === id)!;

/** Behind the wall of the gallery, once the right book has been pulled. */
export const CELL: Box = { x0: 1234, x1: 1320, y0: -586, y1: -470 };

/** All that may be seen. */
export const WORLD: Box = { x0: -820, x1: 3080, y0: -1480, y1: 400 };
/** What a zoom out must hold. */
export const CITADEL: Box = { x0: -330, x1: 2830, y0: -1440, y1: 372 };

export interface Floor {
  id: string;
  y: number;
  x0: number;
  x1: number;
  /** An open edge: how far to the left one may jump off it. Every other edge is a wall. */
  open?: number;
}
export const FLOORS: Floor[] = [
  { id: "deep", y: 330, x0: 14, x1: 1786 },
  { id: "ground", y: 0, x0: -760, x1: 3000 },
  { id: "first", y: -330, x0: 14, x1: 1786 },
  { id: "gallery", y: -470, x0: 1012, x1: 1204, open: 594 },
  { id: "second", y: -640, x0: 114, x1: 1786 },
  { id: "landing", y: -790, x0: 114, x1: 466 },
  { id: "top", y: -940, x0: 114, x1: 466 },
];
/** The gallery goes on into the hidden cell once its wall has opened. */
export const floorsOf = (open: boolean): Floor[] => (open ? FLOORS.map((f) => (f.id === "gallery" ? { ...f, x1: 1308 } : f)) : FLOORS);

export interface Way {
  id: string;
  kind: "stair" | "ladder";
  /** From the lower floor to the upper one. */
  low: string;
  high: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export const WAYS: Way[] = [
  { id: "grand", kind: "stair", low: "ground", high: "first", x0: 820, y0: 0, x1: 1180, y1: -330 },
  { id: "crypt", kind: "stair", low: "deep", high: "ground", x0: 830, y0: 330, x1: 1190, y1: 0 },
  { id: "trap", kind: "ladder", low: "deep", high: "ground", x0: 48, y0: 330, x1: 48, y1: 0 },
  { id: "soot", kind: "ladder", low: "ground", high: "first", x0: 498, y0: 0, x1: 498, y1: -330 },
  { id: "tower", kind: "ladder", low: "first", high: "second", x0: 150, y0: -330, x1: 150, y1: -640 },
  { id: "tower1", kind: "ladder", low: "second", high: "landing", x0: 430, y0: -640, x1: 430, y1: -790 },
  { id: "tower2", kind: "ladder", low: "landing", high: "top", x0: 150, y0: -790, x1: 150, y1: -940 },
  { id: "gallery", kind: "ladder", low: "first", high: "gallery", x0: 1040, y0: -330, x1: 1040, y1: -470 },
  { id: "hatch", kind: "ladder", low: "gallery", high: "second", x0: 1110, y0: -470, x1: 1110, y1: -640 },
  { id: "ink", kind: "ladder", low: "first", high: "second", x0: 1762, y0: -330, x1: 1762, y1: -640 },
];

/** Openings in the walls, with a door that opens when someone comes near. */
export interface Door {
  id: string;
  x0: number;
  x1: number;
  y: number;
  /** Height of the opening. */
  h: number;
}
export const DOORS: Door[] = [
  { id: "gate", x0: -36, x1: 0, y: 0, h: 126 },
  { id: "forge-hall", x0: 540, x1: 576, y: 0, h: 112 },
  { id: "hall-treasury", x0: 1216, x1: 1330, y: 0, h: 112 },
  { id: "treasury-garden", x0: 1800, x1: 1836, y: 0, h: 112 },
  { id: "garden-out", x0: 2500, x1: 2536, y: 0, h: 112 },
  { id: "lab-library", x0: 540, x1: 576, y: -330, h: 112 },
  { id: "library-scriptorium", x0: 1216, x1: 1330, y: -330, h: 112 },
  { id: "tower-roof", x0: 480, x1: 516, y: -640, h: 112 },
  { id: "dungeon-crypt", x0: 540, x1: 576, y: 330, h: 112 },
];

/** What E, or a tap, does. `go` opens a page; `do` is for the scene itself. */
export type Deed = { go: string } | { do: "focus" | "ledger" | "bell" | "book" | "painting" | "sleeper" | "grave" | "well" };
export interface Thing {
  id: string;
  room: RoomId | "west" | "east" | "cell";
  floor: string;
  x: number;
  /** Reach, on each side. */
  r: number;
  /** Height of the prompt above the floor. */
  h: number;
  deed: Deed;
  /** Secrets are not announced: no prompt until something has been noticed. */
  quiet?: boolean;
}
export const THINGS: Thing[] = [
  { id: "hourglass", room: "hall", floor: "ground", x: 700, r: 40, h: 118, deed: { do: "focus" } },
  { id: "board", room: "hall", floor: "ground", x: 612, r: 38, h: 128, deed: { go: "/contracts" } },
  { id: "shelves", room: "library", floor: "first", x: 716, r: 46, h: 150, deed: { go: "/courses" } },
  { id: "cards", room: "library", floor: "first", x: 862, r: 52, h: 108, deed: { go: "/revision" } },
  { id: "sand", room: "library", floor: "first", x: 962, r: 38, h: 120, deed: { go: "/exams" } },
  { id: "book", room: "library", floor: "gallery", x: 1182, r: 24, h: 84, deed: { do: "book" }, quiet: true },
  { id: "painting", room: "treasury", floor: "ground", x: 1392, r: 34, h: 190, deed: { do: "painting" }, quiet: true },
  { id: "anvil", room: "forge", floor: "ground", x: 292, r: 46, h: 96, deed: { go: "/projects" } },
  { id: "hearth", room: "forge", floor: "ground", x: 150, r: 48, h: 150, deed: { go: "/journal" } },
  { id: "rack", room: "forge", floor: "ground", x: 412, r: 42, h: 150, deed: { go: "/git" } },
  { id: "engines", room: "tower", floor: "second", x: 252, r: 50, h: 108, deed: { go: "/server/containers" } },
  { id: "mercury", room: "tower", floor: "second", x: 372, r: 40, h: 132, deed: { go: "/server" } },
  { id: "chests", room: "treasury", floor: "ground", x: 1690, r: 66, h: 100, deed: { go: "/budget/envelopes" } },
  { id: "ledger", room: "treasury", floor: "ground", x: 1516, r: 48, h: 104, deed: { do: "ledger" } },
  { id: "beds", room: "garden", floor: "ground", x: 2080, r: 90, h: 120, deed: { go: "/habits" } },
  { id: "well", room: "garden", floor: "ground", x: 2392, r: 46, h: 110, deed: { do: "well" }, quiet: true },
  { id: "still", room: "laboratory", floor: "first", x: 210, r: 48, h: 118, deed: { go: "/models" } },
  { id: "arena", room: "laboratory", floor: "first", x: 392, r: 62, h: 128, deed: { go: "/simulations" } },
  { id: "desk", room: "scriptorium", floor: "first", x: 1456, r: 50, h: 106, deed: { go: "/languages" } },
  { id: "press", room: "scriptorium", floor: "first", x: 1650, r: 52, h: 132, deed: { go: "/typing" } },
  { id: "grimoire", room: "crypt", floor: "deep", x: 690, r: 50, h: 116, deed: { go: "/grimoire" } },
  { id: "niches", room: "crypt", floor: "deep", x: 1262, r: 60, h: 160, deed: { go: "/relics" } },
  { id: "portcullis", room: "crypt", floor: "deep", x: 1610, r: 80, h: 180, deed: { go: "/bosses" } },
  { id: "pot", room: "dungeon", floor: "deep", x: 300, r: 60, h: 130, deed: { go: "/server/network" } },
  { id: "telescope", room: "roof", floor: "second", x: 760, r: 48, h: 118, deed: { go: "/constellation" } },
  { id: "bell", room: "roof", floor: "second", x: 1560, r: 44, h: 130, deed: { do: "bell" } },
  { id: "grave", room: "west", floor: "ground", x: -470, r: 34, h: 84, deed: { do: "grave" }, quiet: true },
  { id: "sleeper", room: "cell", floor: "gallery", x: 1280, r: 26, h: 96, deed: { do: "sleeper" } },
];

/** The room, or the outside, that holds a point. */
export function whereIs(x: number, y: number): RoomId | "west" | "east" | "cell" | null {
  if (x > CELL.x0 - 6 && x < CELL.x1 + 6 && y > CELL.y0 && y < CELL.y1 + 8) return "cell";
  for (const r of ROOMS) if (r.id !== "roof" && x >= r.x0 - 18 && x <= r.x1 + 18 && y <= r.y1 + 34 && y > r.y0 - 6) return r.id;
  if (y <= -600 && x > 480) return "roof";
  // Inside the thick wall, on the way from a room to the next.
  if (x > 1216 && x < 1330) return y > -200 ? "hall" : "library";
  if (y > -220 && x < 0) return "west";
  if (y > -220 && x > 2500) return "east";
  return null;
}

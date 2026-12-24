import { Component, lazy, Suspense, useEffect, type ComponentType, type ReactNode } from "react";
import type { Spot } from "./Room";

/**
 * The room of each space, and where each of its pages stands in it (path → spot). A space with no
 * room yet keeps its plain title. A page not listed takes the spot of the closest path above it.
 */
interface Place {
  room: ComponentType;
  spots: Record<string, Spot>;
}
const load = {
  today: () => import("./Balcony"),
  server: () => import("./Tower"),
  school: () => import("./Library"),
  forge: () => import("./Smithy"),
  money: () => import("./Vault"),
  lab: () => import("./Observatory"),
  rpg: () => import("./Hall"),
};
const Balcony = lazy(() => load.today().then((m) => ({ default: m.Balcony })));
const Tower = lazy(() => load.server().then((m) => ({ default: m.Tower })));
const LibraryRoom = lazy(() => load.school().then((m) => ({ default: m.LibraryRoom })));
const VaultRoom = lazy(() => load.money().then((m) => ({ default: m.VaultRoom })));

const Observatory = lazy(() => load.lab().then((m) => ({ default: m.Observatory })));

const Hall = lazy(() => load.rpg().then((m) => ({ default: m.Hall })));
const Smithy = lazy(() => load.forge().then((m) => ({ default: m.Smithy })));

/** The Forge; a project or a file in hand only keeps a strip of its wall. */
const FORGE: Record<string, Spot> = {
  "/projects": { x: 0, h: "full", phone: 780 },
  "/git": { x: 860, phone: 880 },
  "/github": { x: 1700, phone: 940 },
  "/code": { x: 2560, phone: 640 },
  "/journal": { x: 3400, phone: 560 },
};
const deep: Record<string, Spot> = { "/projects": { x: 210, h: "band", phone: 470 }, "/code": { x: 2660, h: "band", phone: 540 } };
const forgeSpots = () => {
  const [, top] = /^(\/projects|\/code)\/./.exec(location.pathname) ?? [];
  if (location.pathname === "/code" && location.search.includes("repo=")) return { ...FORGE, "/code": deep["/code"]! };
  return top ? { ...FORGE, [decodeURIComponent(location.pathname)]: deep[top]! } : FORGE;
};

/** A world or a system being watched only keeps a strip of the dome. */
const LAB: Record<string, Spot> = {
  "/languages": { x: 0, h: "full", phone: 560 },
  "/typing": { x: 860, phone: 640 },
  "/simulations": { x: 1720, phone: 520 },
  "/models": { x: 2580, phone: 740 },
};
const labSpots = () => {
  const deep = /^\/simulations\/./.test(location.pathname) || /^\/languages\/./.test(location.pathname);
  return deep ? { ...LAB, [decodeURIComponent(location.pathname)]: location.pathname.startsWith("/s") ? ({ x: 1860, h: "band", phone: 500 } as Spot) : ({ x: 120, h: "low", phone: 560 } as Spot) } : LAB;
};

/** A book in hand: the eye stands before the shelf of its block, one step further for each number. */
const units = Object.fromEntries(
  ["nogroup", ...Array.from({ length: 12 }, (_, i) => `b${i}`)].flatMap((b, i) => ["general", ...Array.from({ length: 20 }, (_, n) => `u${n + 1}`)].map((u, n) => [`/courses/${b}-${u}`, { x: 330 + ((i + 11) % 12) * 24 + n * 7, phone: 360 } as Spot])),
);

export const ROOMS: Record<string, Place | undefined> = {
  today: {
    room: Balcony,
    spots: {
      "/": { x: 0, h: "full" },
      "/timeline": { x: 460, phone: 700 },
      "/contracts": { x: 920, phone: 700 },
      "/deadlines": { x: 1380, phone: 700 },
      "/habits": { x: 1840, phone: 700 },
    },
  },
  school: {
    room: LibraryRoom,
    spots: { "/courses": { x: 0, h: "full", phone: 640 }, "/exams": { x: 1120, phone: 380 }, "/revision": { x: 2060, phone: 590 }, ...units },
  },
  money: {
    room: VaultRoom,
    spots: {
      "/budget": { x: 0, h: "full", phone: 640 },
      "/budget/operations": { x: 460, phone: 640 },
      "/budget/envelopes": { x: 920, phone: 640 },
      "/budget/recurring": { x: 1380, phone: 640 },
      "/budget/sort": { x: 1840, phone: 640 },
      "/budget/savings": { x: 2300, phone: 640 },
      "/budget/reports": { x: 2760, phone: 640 },
      "/budget/year": { x: 3220, phone: 640 },
      "/budget/forecast": { x: 3680, phone: 640 },
      "/budget/shared": { x: 4140, phone: 640 },
      "/budget/accounts": { x: 4600, phone: 640 },
      "/budget/start": { x: 460, phone: 220 },
      "/budget/bank": { x: 4600, phone: 640 },
      "/budget/callback": { x: 4600, phone: 640 },
    },
  },
  forge: {
    room: Smithy,
    get spots() {
      return forgeSpots();
    },
  },
  lab: {
    room: Observatory,
    get spots() {
      return labSpots();
    },
  },
  // The sanctuary and the constellation are scenes of their own. The place of the games is kept at x 2700.
  rpg: {
    room: Hall,
    spots: { "/grimoire": { x: 0, h: "full", phone: 700 }, "/bosses": { x: 900, phone: 640 }, "/relics": { x: 1800, phone: 560 }, "/games": { x: 2700, phone: 560 } },
  },
  server: {
    room: Tower,
    spots: {
      "/server": { x: 0, h: "full", phone: 690 },
      "/server/containers": { x: 420, phone: 620 },
      "/server/services": { x: 860, phone: 620 },
      "/server/games": { x: 1300, phone: 620 },
      "/server/network": { x: 1740, phone: 620 },
      "/server/access": { x: 2180, phone: 620 },
      "/server/automations": { x: 2620, phone: 620 },
      "/lights": { x: 3060, phone: 620 },
      "/server/log": { x: 3500, phone: 620 },
    },
  },
};

/** The rooms' code is fetched once the app is at rest, so that no door opens on the dark. */
export function useRoomsReady() {
  useEffect(() => {
    const wait = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1500));
    wait(() => Object.values(load).forEach((l) => void l().catch(() => undefined)));
  }, []);
}

/** A drawing that fails leaves the dark and the words. */
class Safe extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError = () => ({ bad: true });
  render() {
    return this.state.bad ? null : this.props.children;
  }
}
export function RoomOf({ space }: { space: string }) {
  const Drawn = ROOMS[space]?.room;
  return Drawn ? (
    <Safe key={space}>
      <Suspense fallback={null}>
        <Drawn />
      </Suspense>
    </Safe>
  ) : null;
}

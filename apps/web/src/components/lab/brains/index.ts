import type { BrainData, WorldId } from "../sim/core";

/** Brains trained by lab/train-brains.ts, loaded on demand. */
const load: Record<string, () => Promise<{ default: unknown }>> = {
  circuit: () => import("./circuit.json"),
  marcheurs: () => import("./marcheurs.json"),
  bipede: () => import("./bipede.json"),
  labyrinthe: () => import("./labyrinthe.json"),
  chasse: () => import("./chasse.json"),
  equilibre: () => import("./equilibre.json"),
  double: () => import("./double.json"),
  ecosysteme: () => import("./ecosysteme.json"),
  cachecache: () => import("./cachecache.json"),
  village: () => import("./village.json"),
  football: () => import("./football.json"),
};
export const shippedBrain = async (name: string): Promise<BrainData> => (await load[name]!()).default as BrainData;
/** The one shown on the card of each world. */
export const champion = (w: WorldId) => shippedBrain(w);

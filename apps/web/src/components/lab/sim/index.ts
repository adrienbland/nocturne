import { Football, FOOT_PARAMS } from "./football";
import { Hide, HIDE_PARAMS } from "./hide";
import { Village, VILLAGE_PARAMS } from "./village";
import { Circuit, CIRCUIT_PARAMS } from "./circuit";
import { readStory, type BrainData, type Engine, type EngineOptions, type ParamDef, type PlaceId, type WorldId } from "./core";
import { Ants } from "./systems/ants";
import { Epidemic } from "./systems/epidemic";
import { Evacuation } from "./systems/evacuation";
import { Lifts } from "./systems/lifts";
import { Network } from "./systems/network";
import { Neurons } from "./systems/neurons";
import { Planning } from "./systems/planning";
import { Server } from "./systems/server";
import { Hunt, HUNT_PARAMS } from "./hunt";
import { Life, LIFE_PARAMS } from "./life";
import { Maze, MAZE_PARAMS } from "./maze";
import { Pole, POLE_PARAMS } from "./pole";
import { Walkers, WALKER_PARAMS } from "./walkers";

export const PARAMS: Record<WorldId, ParamDef[]> = {
  circuit: CIRCUIT_PARAMS,
  marcheurs: WALKER_PARAMS,
  labyrinthe: MAZE_PARAMS,
  chasse: HUNT_PARAMS,
  equilibre: POLE_PARAMS,
  ecosysteme: LIFE_PARAMS,
  cachecache: HIDE_PARAMS,
  village: VILLAGE_PARAMS,
  football: FOOT_PARAMS,
};

export function createEngine(world: PlaceId, o: EngineOptions): Engine {
  switch (world) {
    case "circuit":
      return new Circuit(o);
    case "marcheurs":
      return new Walkers(o);
    case "labyrinthe":
      return new Maze(o);
    case "chasse":
      return new Hunt(o);
    case "equilibre":
      return new Pole(o);
    case "ecosysteme":
      return new Life(o);
    case "cachecache":
      return new Hide(o);
    case "village":
      return new Village(o);
    case "football":
      return new Football(o);
    case "fourmis":
      return new Ants(o);
    case "epidemie":
      return new Epidemic(o);
    case "evacuation":
      return new Evacuation(o);
    case "serveur":
      return new Server(o);
    case "reseau":
      return new Network(o);
    case "neurones":
      return new Neurons(o);
    case "planning":
      return new Planning(o);
    case "ascenseur":
      return new Lifts(o);
  }
}

/** A saved brain comes from the network: check its outline before trusting it. */
export function readBrain(raw: unknown, world: PlaceId): BrainData | null {
  const b = raw as BrainData | null;
  if (!b || b.v !== 1 || b.world !== world || typeof b.data !== "object" || !b.data) return null;
  return { ...b, score: Number(b.score) || 0, generation: Math.max(0, Math.floor(Number(b.generation) || 0)), params: b.params && typeof b.params === "object" ? b.params : {}, story: readStory(b.story) };
}

import type { WorldId } from "../sim/core";
import type { Drawer } from "./base";
import { CircuitDrawer } from "./circuit";
import { FootballDrawer } from "./football";
import { HideDrawer } from "./hide";
import { VillageDrawer } from "./village";
import { HuntDrawer } from "./hunt";
import { LifeDrawer } from "./life";
import { MazeDrawer } from "./maze";
import { PoleDrawer } from "./pole";
import { WalkerDrawer } from "./walkers";

export type { Drawer, DrawOptions } from "./base";
export function createDrawer(world: WorldId): Drawer {
  const d = { circuit: CircuitDrawer, marcheurs: WalkerDrawer, labyrinthe: MazeDrawer, chasse: HuntDrawer, equilibre: PoleDrawer, ecosysteme: LifeDrawer, cachecache: HideDrawer, village: VillageDrawer, football: FootballDrawer }[world];
  return new d() as unknown as Drawer;
}

import type { RoomArt } from "../art";
import type { RoomId } from "../world";
import { crypt } from "./crypt";
import { dungeon } from "./dungeon";
import { forge } from "./forge";
import { garden } from "./garden";
import { hall } from "./hall";
import { laboratory } from "./laboratory";
import { library } from "./library";
import { roof } from "./roof";
import { scriptorium } from "./scriptorium";
import { tower } from "./tower";
import { treasury } from "./treasury";

/** One drawing per room: see `RoomArt`. */
export const ART: Record<RoomId, RoomArt> = { hall, library, forge, tower, treasury, garden, laboratory, scriptorium, crypt, dungeon, roof };

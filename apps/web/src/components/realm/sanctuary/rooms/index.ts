import type { RoomArt } from "../art";
import type { RoomId } from "../world";
import { forge } from "./forge";
import { hall } from "./hall";
import { library } from "./library";
import { tower } from "./tower";

const none: RoomArt = { back() {}, lights: () => [] };
export const ART: Record<RoomId, RoomArt> = { hall, library, forge, tower, treasury: none, garden: none, laboratory: none, scriptorium: none, crypt: none, dungeon: none, roof: none };

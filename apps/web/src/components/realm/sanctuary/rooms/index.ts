import type { RoomArt } from "../art";
import type { RoomId } from "../world";
const none: RoomArt = { back() {}, lights: () => [] };
export const ART: Record<RoomId, RoomArt> = { hall: none, library: none, forge: none, tower: none, treasury: none, garden: none, laboratory: none, scriptorium: none, crypt: none, dungeon: none, roof: none };

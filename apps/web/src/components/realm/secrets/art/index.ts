import { DEEDS } from "./deeds";
import { HIDDEN } from "./hidden";
import type { Piece } from "./kit";

export const ART: Record<string, Piece[]> = { ...DEEDS, ...HIDDEN };

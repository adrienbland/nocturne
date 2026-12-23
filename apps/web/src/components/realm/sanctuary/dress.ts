import type { Dress, Hold } from "./engine";
import { CLOAKS } from "./folk";

/** What one wears, kept on this device. */
const KEY = "nocturne.sanctuary";
interface Kept extends Dress {
  /** Has walked with the keys: the reminder of the keys goes away. */
  walked: boolean;
}
const FIRST: Kept = { cloak: "crimson", hold: "lantern", walked: false };
export function kept(): Kept {
  try {
    const k = { ...FIRST, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Kept>) };
    return { cloak: k.cloak in CLOAKS ? k.cloak : FIRST.cloak, hold: (["none", "lantern", "book", "staff", "raven"] as Hold[]).includes(k.hold) ? k.hold : FIRST.hold, walked: !!k.walked };
  } catch {
    return FIRST;
  }
}
export function keep(p: Partial<Kept>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...kept(), ...p }));
  } catch {
    // Private window: it will be asked again next time.
  }
}

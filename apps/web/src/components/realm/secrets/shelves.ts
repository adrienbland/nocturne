/** The order of the cabinet: one shelf for each part of a life. */
export const SHELVES = [
  ["promises", ["seal", "quill", "pact", "gauntlet", "sundial", "chain", "rosary", "chalice", "candelabra", "monstrance"]],
  ["beasts", ["broken-crown", "dragon-scale", "war-horn", "sword-guard"]],
  ["time", ["hourglass", "vanitas", "lantern", "weathercock", "astrolabe", "stopped-watch", "scales"]],
  ["study", ["raven-skull", "clasped-book", "owl", "laurel", "mask", "bell", "dagger", "metronome"]],
  ["forge", ["hammer", "anvil", "crossbow", "horseshoe", "stained-glass", "brain-jar", "clockwork-heart"]],
  ["house", ["silver-key", "honey-pot", "spider", "phoenix-feather", "urn", "ouroboros", "storm-vial", "hand-of-glory", "pierced-coin"]],
  ["ranks", ["medallion", "signet", "nightblade", "crown"]],
  ["secrets", ["moonstone", "fang", "chess-knight", "bat", "coffin", "snuffer", "hand-mirror", "dice", "planchette", "wild-compass", "midnight-clock", "calendar-leaf", "brush", "paper-lantern", "fallen-king"]],
] as const;
export type Shelf = (typeof SHELVES)[number][0];

const N: [number, string][] = [[50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
/** The number cut in the stone. */
export const roman = (n: number): string => {
  const v = N.find(([k]) => k <= n);
  return v ? v[1] + roman(n - v[0]) : "";
};

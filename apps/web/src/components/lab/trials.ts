import type { WorldId } from "./sim/core";
import type { Trial } from "./Sweep";

/** How far a try goes in each world of the lab, which curves it is judged on, and the questions that can be measured. */
export const BENCH: Record<WorldId, { until: number; seconds: number; lines: string[]; trials: (Trial | null)[] }> = {
  circuit: { until: 35, seconds: 5000, lines: ["best", "median"], trials: [{ param: "mutation", measure: "best" }, { param: "population", measure: "best" }, { param: "grip", measure: "best" }] },
  marcheurs: { until: 10, seconds: 4000, lines: ["best", "median"], trials: [{ param: "strength", measure: "best" }] },
  labyrinthe: { until: 60, seconds: 1e5, lines: ["average"], trials: [{ param: "dreams", measure: "average", from: 0, to: 25 }, { param: "epsilon", measure: "average" }] },
  chasse: { until: 10, seconds: 6000, lines: ["hunters", "prey"], trials: [{ param: "hunterSpeed", measure: "hunters" }] },
  equilibre: { until: 15, seconds: 1e5, lines: ["score"], trials: [{ param: "lr", measure: "score" }, { param: "length", measure: "score" }] },
  ecosysteme: { until: 5, seconds: 2000, lines: ["hunters", "grazers", "plants"], trials: [{ param: "bite", measure: "hunters" }] },
  cachecache: { until: 8, seconds: 4000, lines: ["seekers", "hiders"], trials: [{ param: "crates", measure: "hiders" }] },
  village: { until: 25, seconds: 1e6, lines: ["wellbeing", "faints"], trials: [{ param: "people", measure: "wellbeing" }, { param: "bounty", measure: "wellbeing" }] },
  football: { until: 10, seconds: 4000, lines: ["goals", "taken"], trials: [{ param: "ballSpeed", measure: "goals" }] },
};

import type { LabJobId, LabJobInput } from "@nocturne/shared";
import type { Hub } from "../routes/module.js";
import { CAPTURE_DEFAULT } from "./capture.js";
import { getState } from "../lib/state.js";
import { JOBS, judge, plugged, suggest } from "./lab-jobs.js";
import { LabError } from "./lab-loop.js";
import { Smalls } from "./lab-small.js";

/**
 * The trained models, for the person's other projects: what routes/v1.ts opens under the scope
 * "models". A key can ask and say what became of the answer; it never trains, plugs or deletes, and
 * it does not reach what was made from notes or logs.
 */
export function modelsDoor(hub: Pick<Hub, "db" | "agent" | "bus">) {
  const { db, agent, bus } = hub;
  const small = new Smalls(db, () => ({ db, agent, notes: { root: { ...CAPTURE_DEFAULT, ...getState<Partial<typeof CAPTURE_DEFAULT>>(db, "capture.to", {}) }.root, folder: "" } }), bus);
  return {
    /** Who answers what. */
    list() {
      return {
        jobs: JOBS.map((job) => ({ job, ready: plugged(db, job) })),
        small: small.list().filter((s) => !small.admin(s.id)).map((s) => ({ id: s.id, name: s.name, kind: s.kind, option: s.option, score: s.score, rival: s.rival, trainedAt: s.at })),
      };
    },
    /** One proposal of the model plugged on `job`; null when there is none, or when it is not sure. */
    ask: <J extends LabJobId>(job: J, input: LabJobInput[J]) => suggest(hub, job, input, { timeoutMs: 20_000 }),
    /** What became of it: a correction joins the examples. */
    judge: (id: string, verdict: "kept" | "corrected" | "dismissed", final?: string) => judge(db, id, verdict, final),
    /** The last forecast or the last odd moments, or the answer to `text` for those that read one. */
    read(id: string, text?: string) {
      const one = small.one(id);
      if (!one || small.admin(id)) throw new LabError("Introuvable.", 404);
      if (text) return small.try(id, text);
      const r = one.report;
      if (r.kind === "forecast") return { unit: r.unit, ahead: r.ahead, limit: r.limit, reach: r.reach, slope: r.slope, by: r.chosen };
      if (r.kind === "odd") return { unit: r.unit, odd: r.odd, line: r.line };
      throw new LabError("Ce modèle attend un texte.", 400);
    },
  };
}

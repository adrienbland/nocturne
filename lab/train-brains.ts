/**
 * Trains the brains shipped with Nocturne, with the very engines of the page.
 *   cd apps/server && npx tsx ../../lab/train-brains.ts [name…]
 * Writes apps/web/src/components/lab/brains/<name>.json.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createEngine } from "../apps/web/src/components/lab/sim/index";
import { BODIES } from "../apps/web/src/components/lab/sim/body";
import { storyOf, type EngineOptions, type WorldId } from "../apps/web/src/components/lab/sim/core";

const out = join(dirname(fileURLToPath(import.meta.url)), "../apps/web/src/components/lab/brains");
const JOBS: Record<string, { world: WorldId; until: number; o: EngineOptions }> = {
  circuit: { world: "circuit", until: 90, o: { seed: 12 } },
  marcheurs: { world: "marcheurs", until: 120, o: { seed: 5, scene: { body: BODIES.quadrupede } } },
  bipede: { world: "marcheurs", until: 200, o: { seed: 3, scene: { body: BODIES.bipede } } },
  labyrinthe: { world: "labyrinthe", until: 400, o: { seed: 9 } },
  chasse: { world: "chasse", until: 120, o: { seed: 4 } },
  equilibre: { world: "equilibre", until: 70, o: { seed: 1, params: { shoves: 0.5 } } },
  double: { world: "equilibre", until: 450, o: { seed: 2, params: { poles: 2, shoves: 0.1 } } },
  cachecache: { world: "cachecache", until: 220, o: { seed: 1 } },
  village: { world: "village", until: 300, o: { seed: 1 } },
  football: { world: "football", until: 240, o: { seed: 6 } },
  ecosysteme: { world: "ecosysteme", until: 12, o: { seed: 2 } },
};
const names = process.argv.slice(2);
for (const name of names.length ? names : Object.keys(JOBS)) {
  const job = JOBS[name];
  if (!job) throw new Error(`unknown brain: ${name}`);
  const e = createEngine(job.world, job.o);
  const done = () => {
    const h = e.frame().hud;
    return (h.year ?? h.generation)! >= job.until;
  };
  for (let i = 1; i % 200 || !done(); i++) e.tick();
  const b = { ...e.save(), story: storyOf(e.series) };
  writeFileSync(join(out, `${name}.json`), JSON.stringify(b) + "\n");
  console.log(name, "generation", b.generation, "score", b.score);
}

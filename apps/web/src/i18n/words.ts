import { en as baseEn } from "./en";
import { fr as baseFr } from "./fr";
import * as shell from "./modules/shell";
import * as budget from "./modules/budget";
import * as forge from "./modules/forge";
import * as smithy from "./modules/smithy";
import * as server from "./modules/server";
import * as docker from "./modules/docker";
import * as discord from "./modules/discord";
import * as watch from "./modules/watch";
import * as learn from "./modules/learn";
import * as lang from "./modules/lang";
import * as lab from "./modules/lab";
import * as models from "./modules/models";
import * as lights from "./modules/lights";
import * as games from "./modules/games";
import * as typing from "./modules/typing";
import * as realm from "./modules/realm";
import * as creatures from "./modules/creatures";
import * as spells from "./modules/spells";
import * as sanctuary from "./modules/sanctuary";
import * as relics from "./modules/relics";
import * as constellation from "./modules/constellation";
import * as logos from "./modules/logos";
import * as tree from "./modules/tree";
import * as rooms from "./modules/rooms";
import * as today from "./modules/today";
import * as tower from "./modules/tower";
import * as engine from "./modules/engine";
import * as school from "./modules/school";
import * as vault from "./modules/vault";
import * as moon from "./modules/moon";
import * as observatory from "./modules/observatory";
import * as hall from "./modules/hall";
import * as gates from "./modules/gates";

/**
 * For the types only: which keys there are, and that each one has its English. What the app reads is
 * gathered by index.ts and english.ts, one language at a time.
 */

/** Each area keeps its own words in modules/ (French first, English checked against it). */
const fr = { ...baseFr, ...shell.fr, ...budget.fr, ...forge.fr, ...server.fr, ...docker.fr, ...learn.fr, ...lang.fr, ...watch.fr, ...discord.fr, ...lab.fr, ...models.fr, ...lights.fr, ...games.fr, ...typing.fr, ...realm.fr, ...creatures.fr, ...spells.fr, ...sanctuary.fr, ...relics.fr, ...constellation.fr, ...logos.fr, ...tree.fr, ...rooms.fr, ...today.fr, ...tower.fr, ...engine.fr, ...vault.fr, ...school.fr, ...moon.fr, ...smithy.fr, ...observatory.fr, ...hall.fr, ...gates.fr };
export type MessageKey = keyof typeof fr;
export const en: Record<MessageKey, string> = { ...baseEn, ...shell.en, ...budget.en, ...forge.en, ...server.en, ...docker.en, ...learn.en, ...lang.en, ...watch.en, ...discord.en, ...lab.en, ...models.en, ...lights.en, ...games.en, ...typing.en, ...realm.en, ...creatures.en, ...spells.en, ...sanctuary.en, ...relics.en, ...constellation.en, ...logos.en, ...tree.en, ...rooms.en, ...today.en, ...tower.en, ...engine.en, ...vault.en, ...school.en, ...moon.en, ...smithy.en, ...observatory.en, ...hall.en, ...gates.en };

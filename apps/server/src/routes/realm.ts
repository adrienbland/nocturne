import type { NightStats, Relic, Reliquary, SecretTold } from "@nocturne/shared";
import { Relics } from "../services/relics.js";
import type { Hub } from "./module.js";

/** Relics, secrets and the night's page. Nothing here changes anything but the realm itself. */
export function registerRealmRoutes({ app, db, bus, every }: Hub) {
  const relics = new Relics(db, bus);
  const off = relics.listen();
  app.addHook("onClose", async () => off());
  // Contracts, habits and cards do not go through the bus: looked at from time to time, and when a page asks.
  every(10, "relics", () => void relics.pass());

  const IDS = (max: number) => ({ type: "array", maxItems: max, items: { type: "string", pattern: "^[a-z0-9-]{1,40}$" } }) as const;

  app.get("/api/realm", async (): Promise<Reliquary> => relics.view());
  app.get("/api/realm/unseen", async (): Promise<Relic[]> => relics.unseen());
  app.get("/api/realm/night", async (): Promise<NightStats> => relics.night());
  app.post<{ Body: { ids: string[] } }>(
    "/api/realm/seen",
    { schema: { body: { type: "object", required: ["ids"], additionalProperties: false, properties: { ids: IDS(100) } } } },
    async (req) => ({ seen: relics.see(req.body.ids) }),
  );
  app.put<{ Body: { ids: string[] } }>("/api/realm/worn", { schema: { body: { type: "object", required: ["ids"], additionalProperties: false, properties: { ids: IDS(3) } } } }, async (req) => {
    relics.wear(req.body.ids);
    return relics.view();
  });
  app.post<{ Body: { id: string } }>(
    "/api/realm/secrets",
    { schema: { body: { type: "object", required: ["id"], additionalProperties: false, properties: { id: { type: "string", pattern: "^[a-z0-9.-]{1,60}$" } } } } },
    async (req, reply): Promise<SecretTold> => relics.tell(req.body.id) ?? reply.code(404).send({ error: "No such secret." }),
  );
}

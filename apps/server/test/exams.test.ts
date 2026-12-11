import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { parseConvocation } from "../src/services/convocation.js";

const NOW = new Date(2026, 11, 11, 12, 0); // 11 Dec 2026

test("convocation parser: French mail with range, room and block", () => {
  const p = parseConvocation(
    "Objet : Convocation CCTL Réseaux - Bloc 2\n\nBonjour,\nVous êtes convoqué le lundi 15 décembre 2026 de 9h00 à 12h30, salle B204.\nCordialement",
    NOW
  );
  assert.equal(p.kind, "cctl");
  assert.equal(p.title, "CCTL Réseaux - Bloc 2");
  const d = new Date(p.startsAt!);
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()], [2026, 11, 15, 9, 0]);
  assert.equal(p.durationMin, 210);
  assert.equal(p.room, "B204");
  assert.equal(p.group, 2);
});

test("convocation parser: numeric date, explicit duration, no year rolls forward", () => {
  const p = parseConvocation("Épreuve écrite de probabilités\nDate : 08/01/2027 à 14h\nDurée : 2h", NOW);
  const d = new Date(p.startsAt!);
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2027, 0, 8, 14]);
  assert.equal(p.durationMin, 120);
  const q = parseConvocation("Soutenance le 3 février à 10:30", NOW);
  assert.equal(q.kind, "oral");
  assert.equal(new Date(q.startsAt!).getFullYear(), 2027);
});

test("exams: create with revision boss, link units, timeline gathers everything", async () => {
  const config = loadConfig({ NODE_ENV: "test", AUTH_DISABLED: "true", WEB_DIST: "/nonexistent" });
  const app = await buildApp(config, openDatabase(":memory:"), { logger: false });
  const e = (
    await app.inject({
      method: "POST",
      url: "/api/exams",
      payload: { title: "CCTL Réseaux", kind: "cctl", startsAt: "2026-12-15T08:00:00.000Z", durationMin: 180, room: "B204", group: 2, unitIds: ["b2-u7", "b2-u8"], bossSteps: ["Réviser Prosit 7", "Réviser Prosit 8", "Annale 2024"] },
    })
  ).json();
  assert.deepEqual(e.unitIds, ["b2-u7", "b2-u8"]);
  assert.deepEqual(e.boss, { currentHp: 90, maxHp: 90, defeated: false });

  await app.inject({ method: "POST", url: "/api/deadlines", payload: { title: "Livrable PKI", category: "academic", dueAt: "2026-12-18T22:00:00.000Z", unitId: "b2-u8" } });
  assert.equal((await app.inject({ method: "PUT", url: "/api/library/units/b2-u8/dates", payload: { startsOn: "2026-12-08", endsOn: "2026-12-12" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "PUT", url: "/api/library/units/b2-u8/dates", payload: { startsOn: "2026-12-12", endsOn: "2026-12-08" } })).statusCode, 400);

  const tl = (await app.inject({ url: "/api/timeline" })).json() as { kind: string; title: string; unitId: string | null }[];
  assert.deepEqual(tl.map((i) => i.kind).sort(), ["deadline", "exam", "unit"]); // exam boss is not duplicated
  assert.equal(tl.find((i) => i.kind === "deadline")!.unitId, "b2-u8");

  // Moving the exam moves its boss.
  await app.inject({ method: "PATCH", url: `/api/exams/${e.id}`, payload: { startsAt: "2026-12-16T08:00:00.000Z" } });
  const boss = (await app.inject({ url: "/api/bosses" })).json()[0];
  assert.equal(boss.dueAt, "2026-12-16T08:00:00.000Z");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import type { LabHostState, LabRun } from "@nocturne/shared";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { checkRows, LONG, parsePairs, splitRows } from "../src/services/lab-data.js";

async function setup(agentUrl?: string) {
  const env = { NODE_ENV: "test", AUTH_PASSWORD_HASH: hashPassword("pw-for-tests"), WEB_DIST: "/nonexistent", ...(agentUrl ? { AGENT_URL: agentUrl, AGENT_TOKEN: "agent-token-for-tests-0123456789" } : {}) };
  const db = openDatabase(":memory:");
  const app = await buildApp(loadConfig(env), db, { logger: false });
  const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { password: "pw-for-tests" } });
  const headers = { authorization: `Bearer ${login.json().token}` };
  const call = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: object) => app.inject({ method, url, headers, ...(payload ? { payload } : {}) });
  return { app, db, call };
}

test("reading what people paste", () => {
  assert.deepEqual(parsePairs('{"prompt":"a","answer":"b"}\n{"instruction":"Traduis","input":"chat","output":"cat"}\noops\n{"messages":[{"role":"system","content":"s"},{"role":"user","content":"u"},{"role":"assistant","content":"v"}]}'), {
    pairs: [
      { prompt: "a", answer: "b" },
      { prompt: "Traduis\n\nchat", answer: "cat" },
      { prompt: "u", answer: "v" },
    ],
    skipped: 1,
    format: "jsonl",
  });
  assert.deepEqual(parsePairs('Réponse;Question\n"deux; trois";"dit ""x"""\n').pairs, [{ prompt: 'dit "x"', answer: "deux; trois" }]);
  assert.deepEqual(parsePairs('un,"ligne 1\nligne 2"\ndeux,').pairs, [{ prompt: "un", answer: "ligne 1\nligne 2" }]);
  assert.deepEqual(parsePairs("Un, deux ?\toui, trois\nSeul\t").pairs, [{ prompt: "Un, deux ?", answer: "oui, trois" }]);
  assert.equal(parsePairs('[{"q":"1","r":"2"}]').format, "json");
  assert.deepEqual(parsePairs("   "), { pairs: [], skipped: 0, format: "table" });
});

test("checks and split", () => {
  const rows = [
    { id: 1, prompt: "Été ?", answer: "x" },
    { id: 2, prompt: "ete  ?", answer: "y" },
    { id: 3, prompt: "long", answer: "z".repeat(LONG) },
    { id: 4, prompt: "vide", answer: " " },
  ];
  assert.deepEqual([...checkRows(rows)], [[2, ["duplicate"]], [3, ["long"]], [4, ["empty"]]]);
  const many = Array.from({ length: 50 }, (_, i) => ({ id: i, prompt: `question ${i % 40}` }));
  const test = splitRows(many, 0.2);
  assert.ok(test.size >= 10 && test.size <= 12);
  assert.deepEqual(test, splitRows([...many].reverse(), 0.2));
  for (const r of many) assert.equal(test.has(r.id), test.has(many.find((x) => x.prompt === r.prompt)!.id), "copies stay together");
  assert.equal(splitRows(many.slice(0, 3), 0.2).size, 0);
});

test("brains: saved, listed without their data, limited, renamed, deleted", async () => {
  const { app, call } = await setup();
  assert.equal((await app.inject({ method: "GET", url: "/api/lab/brains" })).statusCode, 401);
  const b = { world: "circuit", name: "Pilote", score: 2.5, generation: 40, thumb: "data:image/webp;base64,AAAA", data: { v: 1, world: "circuit", data: { a: 1 } } };
  for (const bad of [{ world: "moon" }, { name: " " }, { generation: -1 }, { thumb: "https://x.test/a.png" }, { data: "x" }, { world: "chasse" }])
    assert.equal((await call("POST", "/api/lab/brains", { ...b, ...bad })).statusCode, 400, JSON.stringify(bad));
  assert.equal((await call("POST", "/api/lab/brains", { ...b, data: { world: "circuit", x: "a".repeat(250_000) } })).statusCode, 413);
  const made = (await call("POST", "/api/lab/brains", b)).json();
  const list = (await call("GET", "/api/lab/brains")).json();
  assert.equal(list.length, 1);
  assert.equal("data" in list[0], false);
  assert.deepEqual((await call("GET", `/api/lab/brains/${made.id}`)).json().data, b.data);
  assert.equal((await call("PATCH", `/api/lab/brains/${made.id}`, { name: "As" })).json().name, "As");
  assert.deepEqual((await call("GET", "/api/lab/summary")).json(), { brains: 1, training: null });
  assert.equal((await call("DELETE", `/api/lab/brains/${made.id}`)).statusCode, 200);
  assert.equal((await call("GET", `/api/lab/brains/${made.id}`)).statusCode, 404);
});

test("datasets: rows, checks, flashcards, export", async () => {
  const { db, call } = await setup();
  const d = (await call("POST", "/api/lab/datasets", { name: "Capitales", testShare: 0.2 })).json();
  const url = `/api/lab/datasets/${d.id}`;
  assert.equal((await call("POST", `${url}/rows`, { text: "rien" })).statusCode, 400);
  const text = Array.from({ length: 20 }, (_, i) => `Question ${i} ?\tRéponse ${i}`).join("\n") + "\nQuestion 3 ?\tencore";
  assert.deepEqual((await call("POST", `${url}/rows`, { text })).json(), { added: 21, skipped: 0, format: "table" });
  const got = (await call("GET", url)).json();
  assert.equal(got.checks.duplicates, 1);
  assert.equal(got.checks.few, true);
  assert.equal(got.train + got.test, 21);
  assert.ok(got.test >= 4 && got.test <= 5);
  const issues = (await call("GET", `${url}/rows?only=issues`)).json();
  assert.equal(issues.total, 1);
  assert.equal((await call("PATCH", `${url}/rows/${issues.rows[0].id}`, { prompt: "Une autre ?" })).statusCode, 200);
  assert.equal((await call("GET", url)).json().checks.duplicates, 0);
  assert.equal((await call("GET", `${url}/rows?q=autre`)).json().total, 1);
  assert.deepEqual((await call("POST", `${url}/rows/delete`, { ids: [issues.rows[0].id, 9999] })).json(), { removed: 1 });
  db.prepare("INSERT INTO flashcards (id, front, back, source_note) VALUES ('c1', 'Recto', 'Verso', 'unite-1')").run();
  assert.deepEqual((await call("GET", "/api/lab/cards")).json(), [{ unit: "unite-1", n: 1 }]);
  assert.equal((await call("POST", `${url}/cards`, { units: ["unite-1"] })).json().added, 1);
  const file = await call("GET", `${url}/export`);
  assert.equal(file.body.trim().split("\n").length, 21);
  assert.match(String(file.headers["content-disposition"]), /Capitales\.jsonl/);
  assert.equal((await call("DELETE", url)).statusCode, 200);
  assert.equal((db.prepare("SELECT COUNT(*) n FROM lab_rows").get() as { n: number }).n, 0);
});

test("trainings: admin only, validated, followed to their end", async () => {
  const asked: { path: string; body: Record<string, unknown> }[] = [];
  const run: LabRun = { id: "", name: "essai", base: "qwen2.5-0.5b", status: "running", phase: "training", step: 5, steps: 20, lr: 2e-4, rank: 8, rows: { train: 9, test: 1 }, loss: [{ step: 5, loss: 2 }], evalLoss: [], eta: 10, gpuTemp: 60, error: null, answers: [], startedAt: "", endedAt: null, installed: null, installing: null, installError: null, size: 0, heat: [], paused: null, exam: false, examDone: 0, examTotal: 0, seen: 0, speed: null, arch: null, change: null, reading: null, kept: null, system: "" };
  let runs: LabRun[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string, o?: { method?: string; body?: string }) => {
    const path = new URL(url).pathname;
    if (o?.method === "POST") {
      const body = JSON.parse(o.body ?? "{}");
      asked.push({ path, body });
      if (path === "/lab/train") runs = [{ ...run, id: body.id }];
      return new Response("{}", { status: 200 });
    }
    return new Response(JSON.stringify({ runs } as LabHostState), { status: 200 });
  }) as typeof fetch;
  try {
    const { db, call } = await setup("http://127.0.0.1:9");
    const d = (await call("POST", "/api/lab/datasets", { name: "x", system: "Réponds court.", testShare: 0.1 })).json();
    await call("POST", `/api/lab/datasets/${d.id}/rows`, { text: Array.from({ length: 10 }, (_, i) => `q${i}\tr${i}`).join("\n") + "\nq1\tcopie" });
    const go = { datasetId: d.id, base: "qwen2.5-0.5b", name: "essai", steps: 20, lr: 2e-4, rank: 8 };
    assert.equal((await call("POST", "/api/lab/runs", go)).statusCode, 403);
    assert.equal(asked.length, 0);
    db.prepare("UPDATE sessions SET elevated_until = ?").run(new Date(Date.now() + 60_000).toISOString());
    for (const bad of [{ steps: 0 }, { lr: 1 }, { rank: 7 }, { name: "../x" }, { base: "a b" }]) assert.equal((await call("POST", "/api/lab/runs", { ...go, ...bad })).statusCode, 400, JSON.stringify(bad));
    const made = await call("POST", "/api/lab/runs", go);
    assert.equal(made.statusCode, 201, made.body);
    const sent = asked[0]!.body as { train: unknown[]; test: unknown[]; system: string };
    assert.equal(sent.train.length + sent.test.length, 10, "duplicates are left out");
    assert.equal(sent.system, "Réponds court.");
    await call("GET", "/api/lab/models");
    assert.deepEqual((await call("GET", "/api/lab/summary")).json().training, { name: "essai-v1", progress: 0.25 });
    runs = [{ ...runs[0]!, status: "done", evalLoss: [{ step: 20, loss: 0.5 }] }];
    await call("GET", "/api/lab/models");
    await call("GET", "/api/lab/models");
    const ev = db.prepare("SELECT type, title FROM hub_events WHERE type LIKE 'lab.%'").all() as { type: string; title: string }[];
    assert.deepEqual(ev, [{ type: "lab.training_done", title: "L'entraînement « essai-v1 » est terminé : 0 % à l'examen." }]);
    assert.equal((await call("GET", "/api/lab/summary")).json().training, null);
    assert.equal((await call("POST", `/api/lab/runs/${made.json().id}`, { action: "rm -rf" })).statusCode, 400);
    assert.equal((await call("POST", `/api/lab/runs/${made.json().id}`, { action: "delete" })).statusCode, 200);
    assert.equal(asked.at(-1)!.path, `/lab/runs/${made.json().id}/delete`);
  } finally {
    globalThis.fetch = real;
  }
});

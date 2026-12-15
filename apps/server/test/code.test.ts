import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, writeFileSync, createWriteStream } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import yazl from "yazl";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db/database.js";
import { hashPassword } from "../src/lib/password.js";
import { cleanPath, guessEntry, withNotebooks } from "../src/services/code.js";
import { fromBase32, totp } from "../src/services/totp.js";

test("code: paths and entry guessing", () => {
  assert.equal(cleanPath("../x.py"), null);
  assert.equal(cleanPath("a/./b.py"), null);
  assert.equal(cleanPath("src\\\\main.py"), null);
  assert.equal(cleanPath("src/main.py"), "src/main.py");
  assert.deepEqual(guessEntry(["lib/util.py", "app/main.py", "README.md"]), { lang: "python", entry: "app/main.py" });
  assert.deepEqual(guessEntry(["deploy.ps1", "users.csv"]), { lang: "powershell", entry: "deploy.ps1" });
  const nb = JSON.stringify({
    cells: [
      { cell_type: "markdown", source: ["# Titre"] },
      { cell_type: "code", source: ["!pip install x\n", "print(1)"] },
    ],
  });
  assert.equal(withNotebooks({ "tp.ipynb": nb })["tp.py"], "# %% [markdown]\n# # Titre\n\n# %%\nprint(1)\n", "shell magics dropped");
});

test("code: import a zip, edit, refuse escapes; running needs the two-step login, then goes to the runner", async () => {
  const courses = mkdtempSync(join(tmpdir(), "nct-c-"));
  mkdirSync(join(courses, "Bloc 2"), { recursive: true });
  const z = new yazl.ZipFile();
  z.addBuffer(Buffer.from("from util import f\nprint(f())\n"), "retour/main.py");
  z.addBuffer(Buffer.from("def f(): return 42\n"), "retour/util.py");
  z.addBuffer(Buffer.from([0, 1, 2]), "retour/image.png");
  z.end();
  await new Promise((r) => z.outputStream.pipe(createWriteStream(join(courses, "Bloc 2", "retour.zip"))).on("close", r));
  writeFileSync(join(courses, "Bloc 2", "notes.pdf"), "%PDF");

  let got: { lang: string; entry: string; files: Record<string, string> } | null = null;
  const runner = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      assert.equal(req.headers.authorization, "Bearer tok-for-tests");
      got = JSON.parse(b);
      res.end(JSON.stringify({ exitCode: 0, stdout: "42\n", stderr: "", timedOut: false, ms: 5 }));
    });
  }).listen(0);
  const port = (runner.address() as { port: number }).port;

  const config = loadConfig({
    NODE_ENV: "test",
    AUTH_PASSWORD_HASH: hashPassword("pw"),
    WEB_DIST: "/nonexistent",
    DATA_DIR: mkdtempSync(join(tmpdir(), "nct-d-")),
    COURSES_PATH: courses,
    RUNNER_URL: `http://127.0.0.1:${port}`,
    RUNNER_TOKEN: "tok-for-tests",
  });
  const app = await buildApp(config, openDatabase(":memory:"), { logger: false });
  const token = (await app.inject({ method: "POST", url: "/api/auth/login", body: { password: "pw" } })).json().token;
  const h = { authorization: `Bearer ${token}` };
  const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, body?: object) => app.inject({ method, url, headers: h, body });

  assert.equal((await call("POST", "/api/code/projects", { name: "x", from: { root: "courses", path: "Bloc 2/notes.pdf" } })).statusCode, 400);
  assert.equal((await call("POST", "/api/code/projects", { name: "x", from: { root: "courses", path: "../etc/passwd" } })).statusCode, 404);
  const made = (await call("POST", "/api/code/projects", { name: "Retour", from: { root: "courses", path: "Bloc 2/retour.zip" } })).json();
  assert.equal(made.project.entry, "main.py", "the single top folder is dropped");
  assert.equal(made.skipped, 1, "the image is left out");
  const id = made.project.id;
  assert.equal((await call("PUT", `/api/code/projects/${id}/file`, { path: "../../evil.py", content: "x" })).statusCode, 400);
  assert.equal((await call("PUT", `/api/code/projects/${id}/file`, { path: "tests/t.py", content: "assert True\n" })).statusCode, 200);
  const files = (await call("GET", `/api/code/projects/${id}`)).json().files;
  assert.deepEqual(Object.keys(files).sort(), ["main.py", "tests/t.py", "util.py"]);

  const body = { lang: "python", entry: "main.py", files };
  const denied = await call("POST", "/api/code/run", body);
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.json().needs2fa, true);

  const setup = (await call("POST", "/api/auth/2fa/setup")).json();
  await call("POST", "/api/auth/2fa/enable", { code: totp(fromBase32(setup.secret), Math.floor(Date.now() / 30_000)) });
  const ran = await call("POST", "/api/code/run", body);
  assert.equal(ran.json().stdout, "42\n");
  assert.equal(got!.entry, "main.py");
  assert.equal(Object.keys(got!.files).length, 3);
  assert.equal((await call("DELETE", `/api/code/projects/${id}`)).statusCode, 200);
  runner.close();
});

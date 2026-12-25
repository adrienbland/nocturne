import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (f: string): Promise<any> => import(new URL(`../../../agent/${f}`, import.meta.url).href);
const docker = await load("docker.mjs");
const storage = await load("storage.mjs");

/** A `docker` that writes down what it is asked, in a folder of its own. */
const dir = mkdtempSync(join(tmpdir(), "nocturne-backup-"));
const calls = join(dir, "calls");
const mirror = join(dir, "second", "copy");
writeFileSync(join(dir, "docker"), `#!/bin/sh\ncase "$1 $2" in run*) echo "$@" >> ${calls};; "inspect garage") echo '[{"NetworkSettings":{"Networks":{"net":{}}}}]';; esac\n`);
chmodSync(join(dir, "docker"), 0o755);
writeFileSync(join(dir, "backup.env"), "RESTIC_PASSWORD=hunter2\n");
const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, AGENT_BACKUP_ENV: join(dir, "backup.env"), AGENT_BACKUP_DIRS: "/srv/games/worlds;/srv/a,b;nope;/srv/../etc", AGENT_BACKUP_MIRROR: mirror, AGENT_STACKS_ROOT: join(dir, "none") };
class Bad extends Error {}
const ctx = {
  env,
  ROOTS: [{ path: join(dir, "second") }],
  Bad,
  run: (cmd: string, args: string[]) => new Promise((res) => execFile(cmd, args, { env }, (e, stdout, stderr) => res({ ok: !e, stdout, stderr }))),
};
docker.init(ctx);
storage.init(ctx);

const body = (v: unknown) => async () => v;
const run = async () => {
  writeFileSync(calls, "");
  const j = await storage.handle("POST", "/backup/run", {}, body({ items: [{ id: "dir:/srv/games/worlds" }] }));
  for (;;) {
    const s = await docker.handle("GET", "/docker/job", { id: j.id });
    if (s.endedAt) return { ...s, calls: readFileSync(calls, "utf8").trim().split("\n") };
    await new Promise((r) => setTimeout(r, 20));
  }
};

test("backup: folders named by hand are offered, the second copy never saves itself", async () => {
  const { items, mirror: m } = await storage.handle("GET", "/backup", {});
  assert.equal(m, mirror);
  assert.deepEqual(items.map((i: { id: string }) => i.id), ["dir:/srv/games/worlds"]);
});

test("backup: without the second disk, the first copy is made and the lack is said", async () => {
  const r = await run();
  assert.equal(r.state, "failed");
  assert.match(r.log, /deuxième copie/);
  assert.equal(r.calls.length, 2);
  assert.match(r.calls[0], /--mount type=bind,src=\/srv\/games\/worlds,dst=\S+,readonly/);
});

test("backup: the second copy is prepared once, then filled and thinned like the first", async () => {
  mkdirSync(mirror, { recursive: true });
  const verbs = (c: string[]) => c.map((l) => / (backup|forget|init|copy)( |$)/.exec(l)?.[1]);
  const first = await run();
  assert.equal(first.state, "done", first.log);
  assert.deepEqual(verbs(first.calls), ["backup", "forget", "init", "copy", "forget"]);
  writeFileSync(join(mirror, "config"), "");
  const next = await run();
  assert.deepEqual(verbs(next.calls), ["backup", "forget", "copy", "forget"]);
  assert.equal(next.calls[1].split("restic/restic:0.18.1 ")[1], next.calls[3].split(" sh forget").map((x: string, i: number) => (i ? `forget${x}` : "")).join(""));
  assert.ok(!next.log.includes("hunter2"));
});

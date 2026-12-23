import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../src/db/database.js";
import { bulkOrder } from "../src/services/docker-order.js";
import { TEMPLATES } from "../src/services/docker-templates.js";
import { DockerUsage, KEEP_MINUTES } from "../src/services/docker-usage.js";

/** The pure parts of agent/docker*.mjs and of the server: nothing here talks to Docker. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (f: string): Promise<any> => import(new URL(`../../../agent/${f}`, import.meta.url).href);
const docker = await load("docker.mjs");
const store = await load("docker-store.mjs");
const containers = await load("containers.mjs");
const services = await load("docker-services.mjs");

test("secrets never leave: variables and arguments are masked", () => {
  const env = docker.maskEnv(["TZ=Europe/Paris", "DB_PASSWORD=hunter2", "API_KEY=", "URL=postgres://ada:hunter2@db/app", "GH=ghp_abcdef", "EMPTY"]);
  assert.deepEqual(env, [
    { key: "TZ", value: "Europe/Paris" },
    { key: "DB_PASSWORD", value: null },
    { key: "API_KEY", value: "" },
    { key: "URL", value: null },
    { key: "GH", value: null },
    { key: "EMPTY", value: "" },
  ]);
  const args = docker.maskArgs(["serve", "--password", "hunter2", "--token=hunter2", "--port", "80", "redis://:hunter2@db", "sh -c 'PASS=hunter2 run'"]);
  assert.ok(!args.join(" ").includes("hunter2"), args.join(" "));
  assert.deepEqual(args.slice(0, 6), ["serve", "--password", "•••", "--token=•••", "--port", "80"]);
});

test("limits become docker update arguments, or are refused", () => {
  const machine = { memory: 32 * 2 ** 30, cpus: 16 };
  const now = { Memory: 0, MemorySwap: 0 };
  const M = 2 ** 20;
  assert.deepEqual(docker.limitArgs({ memory: 256 * M }, now, machine), ["--memory", String(256 * M), "--memory-swap", String(512 * M)]);
  assert.deepEqual(docker.limitArgs({ memory: 256 * M }, { Memory: 64 * M, MemorySwap: 64 * M }, machine), ["--memory", String(256 * M), "--memory-swap", String(256 * M)], "no swap stays no swap");
  assert.deepEqual(docker.limitArgs({ memory: 0, cpus: 0 }, now, machine), ["--memory", String(machine.memory), "--memory-swap", String(machine.memory * 2), "--cpus", "16"], "no limit is the whole machine");
  assert.deepEqual(docker.limitArgs({ cpus: 1.236, policy: "always" }, now, machine), ["--cpus", "1.24", "--restart", "always"]);
  assert.equal(docker.limitArgs({ memory: 1000 }, now, machine), "memory");
  assert.equal(docker.limitArgs({ memory: "1g" }, now, machine), "memory");
  assert.equal(docker.limitArgs({ cpus: Number.NaN }, now, machine), "cpus");
  assert.equal(docker.limitArgs({ policy: "--privileged" }, now, machine), "policy");
  assert.equal(docker.limitArgs({}, now, machine), "nothing");
});

const box = (name: string, o: { env?: string[]; net?: string; mode?: string; labels?: Record<string, string> } = {}) => ({
  Id: name.padEnd(64, "0"),
  Name: `/${name}`,
  Config: { Env: o.env ?? [], Labels: Object.fromEntries(Object.entries(o.labels ?? {}).map(([k, v]) => [`com.docker.compose.${k}`, v])) },
  HostConfig: { NetworkMode: o.mode ?? o.net ?? "bridge" },
  NetworkSettings: { Networks: o.net ? { [o.net]: { Aliases: [name] } } : {} },
});

test("what needs what: shared network, compose order, addresses in the settings", () => {
  const own = (service: string, more = {}) => ({ project: "p", "project.working_dir": "/srv/p", service, ...more });
  const list = [
    box("vpn"),
    box("torrent", { mode: `container:${"vpn".padEnd(64, "0")}` }),
    box("app", { net: "n", labels: own("app", { depends_on: "cache:service_started:false" }), env: ["DB_HOST=db", "HOME=/db", "MODE=cache"] }),
    box("cache", { net: "n", labels: own("cache") }),
    box("db", { net: "n", env: ["MYSQL_DATABASE=app"] }),
    box("far", { net: "other", env: ["URL=http://db:80"] }),
  ];
  const l = docker.links(list);
  assert.deepEqual(l.torrent, [{ name: "vpn", how: "tied" }]);
  assert.deepEqual(l.app, [{ name: "cache", how: "compose" }, { name: "db", how: "settings" }]);
  assert.equal(l.db, undefined, "a database named after its app does not need the app");
  assert.equal(l.far, undefined, "a name on another network is not reachable");

  assert.deepEqual(bulkOrder(["app", "db", "cache"], l, "start"), ["cache", "db", "app"]);
  assert.deepEqual(bulkOrder(["app", "db", "cache"], l, "stop"), ["app", "db", "cache"]);
  const circle = { a: [{ name: "b", how: "settings" as const }], b: [{ name: "a", how: "settings" as const }] };
  assert.deepEqual(bulkOrder(["a", "b"], circle, "start").sort(), ["a", "b"]);
  assert.deepEqual(bulkOrder(["a"], circle, "start"), ["a"], "never more than what was chosen");
});

test("image names, newer versions, images built here", () => {
  assert.deepEqual(store.parseRef("redis"), { registry: "registry-1.docker.io", path: "library/redis", tag: "latest", digest: null });
  assert.deepEqual(store.parseRef("ghcr.io/a/b:1.2"), { registry: "ghcr.io", path: "a/b", tag: "1.2", digest: null });
  assert.deepEqual(store.parseRef("localhost:5000/x"), { registry: "localhost:5000", path: "x", tag: "latest", digest: null });
  assert.equal(store.parseRef("a/b@sha256:00").tag, null);
  assert.equal(store.parseRef("0123456789ab"), null);
  assert.equal(store.parseRef("evil.example/a?b"), null);

  assert.equal(store.newerTag("1.9.0", ["1.10.0", "1.9.1", "2.0.0", "latest"]), "1.10.0", "the same major first, compared as numbers");
  assert.equal(store.newerTag("1.10.0", ["1.9.0", "2.0.0"]), "2.0.0");
  assert.equal(store.newerTag("18.7-alpine", ["18.8", "18.8-alpine", "18.9-bookworm"]), "18.8-alpine");
  assert.equal(store.newerTag("3.1", ["2024.1", "3.1.4"]), null);
  assert.equal(store.newerTag("latest", ["1.0"]), null);

  assert.equal(store.builtHere({ RepoDigests: [], Created: "2026-01-01T00:00:00Z" }), true);
  assert.equal(store.builtHere({ RepoDigests: ["a@sha256:0"], Created: "2026-01-01T00:00:00Z", Metadata: { LastTagTime: "2026-01-01T00:00:30Z" } }), true);
  assert.equal(store.builtHere({ RepoDigests: ["a@sha256:0"], Created: "2026-01-01T00:00:00Z", Metadata: { LastTagTime: "2026-03-01T00:00:00Z" } }), false);
  assert.equal(store.builtHere({ RepoDigests: ["a@sha256:0"], Created: "2026-01-01T00:00:00+00:00", Metadata: { LastTagTime: "2026-03-01T00:00:00Z" } }), false, "UTC written as an offset");
});

test(".env: secrets are made once, never copied to the example nor told apart by value", () => {
  const text = "# note\nPORT=4410\nDB_PASSWORD=generate:32\nexport A = b=c \nEMPTY=\n";
  assert.deepEqual(services.parseEnv(text), [
    { key: "PORT", value: "4410" },
    { key: "DB_PASSWORD", value: "generate:32" },
    { key: "A", value: "b=c" },
    { key: "EMPTY", value: "" },
  ]);
  const made = services.fillSecrets(text);
  assert.match(made, /^DB_PASSWORD=[0-9a-f]{32}$/m);
  assert.notEqual(made, services.fillSecrets(text));
  assert.equal(services.exampleOf(text), "PORT=\nDB_PASSWORD=generate:32\nA=\nEMPTY=\n");
  assert.ok(!services.exampleOf(made).match(/[0-9a-f]{32}/));
  assert.deepEqual(services.envChanges("A=1\nB=2\nC=3\n", "A=1\nB=9\nD=4\n"), { added: ["D"], changed: ["B"], removed: ["C"] });
});

test("a free range of addresses avoids every network that overlaps", () => {
  assert.deepEqual(services.range("0.0.1.7/24"), [256, 511]);
  assert.equal(services.range("fd00::/64"), null);
  const first = services.freeSubnet([]);
  const second = services.freeSubnet([first]);
  assert.notEqual(first, second);
  const [a, b] = services.range(first);
  assert.equal(b - a, 15);
  assert.equal(services.freeSubnet(["0.0.0.0/0"]), null);
});

test("a Compose file is read for what it would do", () => {
  const codes = (cfg: object, o: object = {}) => {
    const r = services.review({ name: "blog", ...cfg }, { name: "blog", all: [], dir: "/s/blog", taken: [], create: true, ...o });
    return [r.problems.map((p: { code: string }) => p.code), r.warnings.map((p: { code: string }) => p.code)];
  };
  const calm = { image: "a:1", restart: "always", ports: [{ published: "8000", host_ip: "127.0.0.1", protocol: "tcp" }] };
  const with_ = (x: object) => ({ services: { web: { ...calm, ...x } } });
  assert.deepEqual(codes(with_({})), [[], []]);
  assert.deepEqual(codes({ services: {} }), [["empty"], []]);
  assert.deepEqual(codes({ name: "other", ...with_({}) }), [["project"], []]);
  const taken = [{ port: 8000, proto: "tcp", address: "0.0.0.0", who: "web2" }];
  assert.deepEqual(codes(with_({}), { taken }), [["port"], []]);
  assert.deepEqual(codes(with_({}), { taken, create: false }), [[], ["port"]]);
  assert.deepEqual(codes(with_({}), { taken: [{ ...taken[0], proto: "udp" }] }), [[], []]);
  assert.deepEqual(codes(with_({ ports: [{ published: "7990-8010", host_ip: "127.0.0.1" }] }), { taken: [{ ...taken[0], who: null }] }), [["portHost"], []]);
  assert.deepEqual(codes(with_({ ports: [{ published: "8000" }] })), [[], ["open"]]);
  const other = [box("shop", { labels: { project: "blog", "project.working_dir": "/elsewhere" } })];
  assert.deepEqual(codes(with_({}), { all: other })[0], ["clash"]);
  assert.deepEqual(codes(with_({ container_name: "shop" }), { all: [box("shop")] })[0], ["container"]);
  assert.deepEqual(codes(with_({ image: "a", restart: undefined, privileged: true, network_mode: "host", volumes: [{ type: "bind", source: "/var/run/docker.sock" }, { type: "bind", source: "/etc" }, { type: "volume", source: "x" }] }))[1], ["latest", "privileged", "hostnet", "socket", "bigmount", "norestart"]);
});

test("the catalogue: fixed versions, a health check, a memory limit, its own addresses, no written secret", () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
  assert.equal(new Set(TEMPLATES.map((t) => t.port)).size, TEMPLATES.length);
  for (const x of TEMPLATES) {
    const images = [...x.compose.matchAll(/^\s+image: (\S+)$/gm)].map((m) => m[1]!);
    assert.ok(images.length, x.id);
    for (const i of images) assert.match(i, /:v?\d/, `${x.id}: ${i}`);
    for (const k of ["healthcheck:", "mem_limit:", "restart:"]) assert.equal(x.compose.split(k).length - 1, images.length, `${x.id} ${k}`);
    assert.match(x.compose, /subnet: \$\{SUBNET\}/, x.id);
    assert.match(x.env, /^BIND=\{bind\}$/m, x.id);
    for (const { key, value } of services.parseEnv(x.env)) if (/PASSWORD|SECRET|TOKEN/.test(key)) assert.match(value, /^generate:\d+$/, `${x.id} ${key}`);
  }
});

test("usage: shares from counters, a new container starts again, a week is kept", () => {
  const db = openDatabase(":memory:");
  const u = new DockerUsage(db);
  const t0 = Date.UTC(2026, 0, 1);
  const at = (min: number, cpuUsec: number, id = "a") => u.record({ at: t0 + min * 60_000, containers: { web: { id, cpuUsec, mem: 1024 * 1000 } } });
  at(0, 0);
  at(1, 30e6);
  at(2, 1e6, "b");
  at(3, 61e6, "b");
  const r = u.read("web", 1, t0 + 3 * 60_000);
  assert.deepEqual(r.points.map((p) => p.cpu), [null, 0.5, null, 1]);
  assert.equal(r.points[0]!.mem, 1024 * 1000);
  assert.deepEqual(u.read("nobody", 1, t0).points, []);
  at(KEEP_MINUTES + 120, 62e6, "b");
  assert.equal(db.prepare("SELECT COUNT(*) FROM docker_samples").pluck().get(), 1, "older than a week is gone");
  assert.ok(u.read("web", 168, t0 + (KEEP_MINUTES + 120) * 60_000).points.length <= 241);
});

test("the state of a container is told in the words of docker ps", () => {
  const now = Date.parse("2031-05-20T12:00:00Z");
  const say = (st: object) => containers.statusOf({ Running: false, ExitCode: 0, StartedAt: "2031-05-20T11:54:00Z", FinishedAt: "2031-05-17T12:00:00Z", ...st }, now);
  assert.equal(say({ Status: "running", Running: true }), "Up 6 minutes");
  assert.equal(say({ Status: "running", Running: true, Health: { Status: "unhealthy" } }), "Up 6 minutes (unhealthy)");
  assert.equal(say({ Status: "running", Running: true, Health: { Status: "starting" } }), "Up 6 minutes (health: starting)");
  assert.equal(say({ Status: "paused", Running: true }), "Up 6 minutes (Paused)");
  assert.equal(say({ Status: "exited", ExitCode: 137 }), "Exited (137) 3 days ago");
  assert.equal(say({ Status: "created" }), "Created");
});

import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";

/**
 * A small Pterodactyl panel, for the tests and to look at the page: no real server is ever touched.
 *   npx tsx test/fake-panel.ts 4259      then http://127.0.0.1:4259 and any key in Settings
 */

export const PROPERTIES = "#Minecraft server properties\nmax-players=10\nmotd=Bonsoir\\u00a7r\ndifficulty=normal\nwhite-list=true\npvp=true\nview-distance=10\nrcon.password=hunter2\nlevel-seed=\n";
export const PALWORLD = '[/Script/Pal.PalGameWorldSettings]\nOptionSettings=(Difficulty=None,DayTimeSpeedRate=1.000000,ServerName="Chez nous, le soir",AdminPassword="secret",ServerPassword="",ServerPlayerMaxNum=32,CrossplayPlatforms=(Steam,Xbox),RESTAPIEnabled=False,RESTAPIPort=8212)\n';
export const ARK = "[ServerSettings]\r\nDifficultyOffset=1.0\r\nXPMultiplier=2.0\r\nServerAdminPassword=secret\r\n\r\n[SessionSettings]\r\nSessionName=Notre ile\r\n";

interface Fake {
  id: string;
  name: string;
  start: string;
  memory: number;
  port: number;
  state: string;
  since: number;
  files: Record<string, string>;
  backups: { uuid: string; name: string; bytes: number; is_locked: boolean; is_successful: boolean; created_at: string; completed_at: string | null }[];
  schedules: { id: number; name: string; cron: Record<string, string>; is_active: boolean; only_when_online: boolean; next_run_at: string | null; tasks: Record<string, unknown>[] }[];
}
const server = (id: string, name: string, start: string, memory: number, port: number, files: Record<string, string>, state = "offline"): Fake => ({ id, name, start, memory, port, state, since: Date.now(), files, backups: [], schedules: [] });

export async function fakePanel(port = 0, slow = 20) {
  const people = JSON.stringify([{ uuid: "x", name: "Ann" }]);
  const list = [
    server("aaaaaaaa", "Survie moddée", "java -Xmx8G -jar server.jar", 10240, 25565, { "/server.properties": PROPERTIES, "/ops.json": people, "/whitelist.json": people, "/banned-players.json": "[]" }, "running"),
    server("bbbbbbbb", "Palworld", "./PalServer.sh", 14336, 8211, { "/Pal/Saved/Config/LinuxServer/PalWorldSettings.ini": PALWORLD }),
    server("cccccccc", "ARK The Island", "./ShooterGameServer TheIsland", 0, 7777, { "/ShooterGame/Saved/Config/LinuxServer/GameUserSettings.ini": ARK }),
  ];
  const calls: string[] = [];
  let next = 1;
  const wss = new WebSocketServer({ noServer: true });
  const tellAll = (id: string, event: string, ...args: string[]) => wss.clients.forEach((c) => (c as unknown as { game: string }).game === id && c.send(JSON.stringify({ event, args })));
  const go = (s: Fake, state: string) => ((s.state = state), (s.since = Date.now()), tellAll(s.id, "status", state));
  const usage = (s: Fake) => {
    const on = s.state !== "offline";
    const wave = Math.sin(Date.now() / 9000) + Math.sin(Date.now() / 2300) / 2;
    return { memory_bytes: on ? Math.round((5.6 + wave / 5) * 2 ** 30) : 0, cpu_absolute: on ? Math.max(3, 85 + wave * 40) : 0, disk_bytes: 9 * 2 ** 30, network_rx_bytes: 0, network_tx_bytes: 0, uptime: on ? Date.now() - s.since : 0 };
  };
  const body = async (req: IncomingMessage) => {
    const parts: Buffer[] = [];
    for await (const c of req) parts.push(c as Buffer);
    return Buffer.concat(parts).toString("utf8");
  };
  const http = createServer(async (req, res) => {
    const u = new URL(req.url!, "http://x");
    const text = await body(req);
    const send = (o: unknown, code = 200) => (res.writeHead(o === null ? 204 : code, { "content-type": "application/json" }), res.end(o === null ? "" : JSON.stringify(o)));
    const no = (detail: string, code: number) => send({ errors: [{ detail }] }, code);
    if (req.headers.authorization !== "Bearer key") return no("Unauthenticated.", 401);
    if (req.method !== "GET") calls.push(`${req.method} ${u.pathname.replace("/api/client/servers/", "")}${u.search} ${text.slice(0, 200)}`.trim());
    const shape = (s: Fake) => ({
      attributes: {
        identifier: s.id, name: s.name, description: "", limits: { memory: s.memory, disk: 30720, cpu: 400 }, invocation: s.start, docker_image: "", feature_limits: { backups: 3 },
        relationships: { allocations: { data: [{ attributes: { ip: "127.0.0.1", ip_alias: null, port: s.port, is_default: true } }] }, variables: { data: [] } },
      },
    });
    if (u.pathname === "/api/client") return send({ data: list.map(shape) });
    const [, id, what = "", a, b, c] = /^\/api\/client\/servers\/(\w+)(?:\/(\w+))?(?:\/([\w-]+))?(?:\/(\w+))?(?:\/(\w+))?$/.exec(u.pathname) ?? [];
    const s = list.find((x) => x.id === id);
    if (!s) return no("Not found", 404);
    const json = () => JSON.parse(text || "{}") as Record<string, string & boolean>;
    if (!what) return send(shape(s));
    if (what === "resources") return send({ attributes: { current_state: s.state, resources: usage(s) } });
    if (what === "websocket") return send({ data: { token: "t", socket: `ws://127.0.0.1:${(http.address() as AddressInfo).port}/ws/${s.id}` } });
    if (what === "command") {
      if (s.state !== "running") return no("Server is not online", 502);
      tellAll(s.id, "console output", `> ${json().command}`);
      return send(null);
    }
    if (what === "power") {
      const g = json().signal;
      if (g === "start" || g === "restart") (go(s, "starting"), setTimeout(() => go(s, "running"), slow * 100));
      else if (g === "stop") (go(s, "stopping"), setTimeout(() => go(s, "offline"), slow * 50));
      else go(s, "offline");
      return send(null);
    }
    if (what === "files") {
      const file = u.searchParams.get("file")!;
      if (a === "write") return (s.files[file] = text), send(null);
      return s.files[file] === undefined ? no("Not found", 404) : (res.writeHead(200, { "content-type": "text/plain" }), res.end(s.files[file]));
    }
    if (what === "backups") {
      const k = s.backups.find((x) => x.uuid === a);
      if (!a && req.method === "GET") return send({ data: s.backups.map((attributes) => ({ attributes })) });
      if (!a) {
        const n = { uuid: randomUUID(), name: json().name || `Backup at ${new Date().toISOString()}`, bytes: 0, is_locked: false, is_successful: false, created_at: new Date().toISOString(), completed_at: null as string | null };
        s.backups.push(n);
        setTimeout(() => Object.assign(n, { bytes: 1.4 * 2 ** 30, is_successful: true, completed_at: new Date().toISOString() }), slow * 100);
        return send({ attributes: n });
      }
      if (!k) return no("Not found", 404);
      if (req.method === "DELETE") return s.backups.splice(s.backups.indexOf(k), 1), send(null);
      if (b === "lock") return (k.is_locked = !k.is_locked), send({ attributes: k });
      if (b === "download") return send({ attributes: { url: "https://panel.example.com/copy.tar.gz" } });
      return send(null);
    }
    if (what === "schedules") {
      const k = s.schedules.find((x) => String(x.id) === a);
      const out = (x: Fake["schedules"][number]) => ({ attributes: { ...x, relationships: { tasks: { data: x.tasks.map((attributes) => ({ attributes })) } } } });
      if (!a && req.method === "GET") return send({ data: s.schedules.map(out) });
      const { name, minute, hour, day_of_month, month, day_of_week, is_active, only_when_online } = json();
      const fields = { name: name!, cron: { minute, hour, day_of_month, month, day_of_week } as Record<string, string>, is_active: !!is_active, only_when_online: !!only_when_online, next_run_at: new Date(Date.now() + 7_200_000).toISOString() };
      if (!a) return s.schedules.push({ id: next++, tasks: [], ...fields }), send(out(s.schedules.at(-1)!));
      if (!k) return no("Not found", 404);
      if (b === "tasks" && !c) return k.tasks.push({ ...json(), sequence_id: k.tasks.length + 1 }), send({ attributes: {} });
      if (req.method === "DELETE") return s.schedules.splice(s.schedules.indexOf(k), 1), send(null);
      if (req.method === "POST") Object.assign(k, fields);
      return send(out(k));
    }
    return no("Not found", 404);
  });
  http.on("upgrade", (req, sock, head) =>
    wss.handleUpgrade(req, sock, head, (ws) => {
      const s = list.find((x) => req.url!.endsWith(x.id))!;
      (ws as unknown as { game: string }).game = s.id;
      const say = (event: string, ...args: string[]) => ws.readyState === ws.OPEN && ws.send(JSON.stringify({ event, args }));
      const stats = () => {
        const x = usage(s);
        say("stats", JSON.stringify({ ...x, memory_limit_bytes: s.memory * 2 ** 20, state: s.state, network: { rx_bytes: 0, tx_bytes: 0 } }));
      };
      const t = setInterval(stats, 1000);
      const chat = setInterval(() => s.state === "running" && say("console output", `\u001b[32m[${new Date().toTimeString().slice(0, 8)}] [Server thread/INFO]\u001b[0m: Saving chunks for level 'ServerLevel[world]'`), 4000);
      ws.on("close", () => (clearInterval(t), clearInterval(chat)));
      ws.on("message", (raw) => {
        const m = JSON.parse(String(raw)) as { event: string };
        if (m.event === "auth") (say("auth success"), say("status", s.state));
        if (m.event === "send logs" && s.state === "running") for (const l of ["\u001b[33m[12:00:01] [Server thread/WARN]\u001b[0m: Can't keep up! Is the server overloaded?", "[12:00:02] [Server thread/INFO]: Ann joined the game", "\u001b[31m[12:00:03] [Server thread/ERROR]\u001b[0m: Failed to load recipe example:thing", "[12:00:04] [Server thread/INFO]: <Ann> salut"]) say("console output", l);
        if (m.event === "send stats") stats();
      });
    }),
  );
  await new Promise<void>((r) => http.listen(port, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(http.address() as AddressInfo).port}`, list, calls, close: () => (wss.clients.forEach((c) => c.terminate()), http.closeAllConnections(), http.close()) };
}

if (process.argv[1]?.endsWith("fake-panel.ts")) void fakePanel(Number(process.argv[2] ?? 4259), 60).then((p) => console.log(p.url));

import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { WebSocketServer, type WebSocket } from "ws";
import { openDatabase } from "../src/db/database.js";
import { type BotTools, DiscordBot, plain } from "../src/services/discord-bot.js";
import { CHANNELS, channelFor } from "../src/services/discord-layout.js";
import { Discord } from "../src/services/discord.js";
import { EventBus } from "../src/services/events.js";

const until = async (ok: () => unknown, what: string) => {
  for (let i = 0; i < 300; i++) {
    if (ok()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`never: ${what}`);
};

/** A small Discord: channels, messages, commands, and the line that brings the commands. */
async function fakeDiscord() {
  const calls: { method: string; path: string; body: any; form: string }[] = [];
  const channels: { id: string; name: string; type: number; parent_id: string | null }[] = [{ id: "900", name: "commits", type: 0, parent_id: null }];
  let n = 1000;
  let limited = false;
  let socket: WebSocket | null = null;
  const srv = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("latin1");
      const isJson = (req.headers["content-type"] ?? "").includes("json");
      const path = req.url!;
      calls.push({ method: req.method!, path, body: isJson && raw ? JSON.parse(Buffer.concat(chunks).toString()) : null, form: isJson ? "" : raw });
      const send = (code: number, j: unknown) => (res.writeHead(code, { "content-type": "application/json" }), res.end(j === null ? undefined : JSON.stringify(j)));
      if (req.headers.authorization !== "Bot good") return send(401, { message: "401: Unauthorized", code: 0 });
      if (path === "/applications/@me") return send(200, { id: "42", name: "Nocturne" });
      if (path === "/users/@me/guilds") return send(200, [{ id: "777", name: "Chez moi" }]);
      if (path === "/gateway/bot") return send(200, { url: `ws://127.0.0.1:${(srv.address() as AddressInfo).port}` });
      if (path === "/guilds/777") return send(200, { id: "777", owner_id: "5" });
      if (path === "/guilds/777/channels") {
        if (req.method === "GET") return send(200, channels);
        // The limit is met once: waited for, then done.
        if (!limited) return (limited = true), send(429, { retry_after: 0.01 });
        const c = { id: String(n++), parent_id: null, ...calls.at(-1)!.body };
        channels.push(c);
        return send(201, c);
      }
      if (path.endsWith("/messages") && req.method === "POST") return send(200, { id: String(n++) });
      if (path.startsWith("/interactions/")) return send(204, null);
      return send(200, {});
    });
  });
  const wss = new WebSocketServer({ server: srv });
  wss.on("connection", (ws) => {
    socket = ws;
    ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 20 }, s: null, t: null }));
    ws.on("message", (m) => {
      const j = JSON.parse(String(m));
      if (j.op === 1) ws.send(JSON.stringify({ op: 11, s: null, t: null, d: null }));
      if (j.op === 2) ws.send(JSON.stringify({ op: 0, t: "READY", s: 1, d: {} }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, r));
  return {
    calls,
    channels,
    base: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`,
    say: (d: object) => socket!.send(JSON.stringify({ op: 0, t: "INTERACTION_CREATE", s: 2, d })),
    drop: () => socket!.terminate(),
    connected: () => wss.clients.size,
    close: () => (wss.clients.forEach((c) => c.terminate()), wss.close(), srv.close()),
  };
}

test("each event has its channel, the longest family wins, the rest is not lost", () => {
  assert.equal(channelFor("git.commit"), "commits");
  assert.equal(channelFor("preview.ready"), "previews");
  assert.equal(channelFor("container.stopped"), "containers");
  assert.equal(channelFor("strange.thing"), "misc");
  assert.equal(new Set(CHANNELS.map((c) => c.name)).size, CHANNELS.length);
  assert.equal(plain("@everyone **x** [a](b)"), "\\@everyone \\*\\*x\\*\\* \\[a\\]\\(b\\)");
});

test("the bot makes its server, sorts the events, keeps the board, and obeys only its owner", async () => {
  const d = await fakeDiscord();
  const db = openDatabase(":memory:");
  const bus = new EventBus(db);
  const hub = new Discord({ get: () => ({ discord: {}, pterodactyl: {} }) } as never);
  const did: string[] = [];
  const tools: BotTools = {
    summary: async () => ({ next: null, deadline: null, contracts: ["Ranger"], cards: 2, streak: 3, budget: { remaining: 12_345, daysLeft: 4, today: 1000 }, server: { cpu: 0.5, mem: 0.4, temp: 60, containers: { running: 9, stopped: 0, unhealthy: 0 }, disks: [{ label: "Main", use: 0.7 }], alerts: 0 } }),
    containers: async () => [{ name: "web", state: "running", health: null }, { name: "base", state: "exited", health: null }],
    act: async (name, action) => (did.push(`${action} ${name}`), { name, state: action === "stop" ? "exited" : "running" }),
    logs: async () => "ligne `un`",
    quick: () => [{ id: "r1", name: "Tout éteindre" }],
    press: async (id) => `fait ${id}`,
    capture: async (t) => t.slice(0, 10),
    spend: async (b) => `${b.amount} ${b.label}`,
    accounts: async () => [{ name: "Courant", balance: 5000 }],
    find: async () => [],
    games: async () => [],
    power: async () => undefined,
    eco: async (w) => w,
    ecoOn: () => false,
    backup: async () => "La sauvegarde a commencé.",
    portals: () => [{ id: "p1", name: "Films", url: "http://x" }],
    shot: async (w) => ({ url: `http://192.0.2.2:${w}`, png: Buffer.from("PNGDATA") }),
    share: async () => "lien",
    audit: (a, x) => void did.push(`audit ${a} ${x}`),
  };
  let token: string | undefined = "bad";
  const bot = new DiscordBot(db, bus, hub, () => token, tools, () => undefined, true, d.base);

  assert.match((await bot.state()).error!, /refuse ce jeton/);
  token = "good";
  const st = await bot.state();
  assert.match(st.invite!, /client_id=42&scope=bot\+applications\.commands&permissions=\d+$/);
  assert.deepEqual(st.guilds, [{ id: "777", name: "Chez moi" }]);
  assert.equal(hub.bot, null, "silent until the channels exist");

  await bot.setup("777");
  const made = d.channels.length;
  assert.equal(d.channels.filter((c) => c.name === "commits").length, 1, "a channel already there is taken over");
  assert.ok((await bot.state()).channels.every((c) => c.ready));
  await until(() => d.connected() === 1, "gateway open");
  await bot.setup("777");
  assert.equal(d.channels.length, made, "a second time makes nothing");

  await until(() => d.calls.some((c) => /tableau|embeds/.test(JSON.stringify(c.body)) && c.body?.components?.[0]?.components?.length >= 3), "board");
  const id = (key: string) => (db.prepare("SELECT value FROM app_state WHERE key = 'discord.bot'").pluck().get() as string).match(new RegExp(`"${key}":"(\\d+)"`))![1];
  const sentTo = (key: string) => d.calls.filter((c) => c.method === "POST" && c.path === `/channels/${id(key)}/messages`);

  bus.publish({ type: "git.commit", title: "Un commit", data: { repo: "app", commit: "abcdef123456" } });
  await until(() => sentTo("commits").length === 1, "commit");
  assert.equal(sentTo("commits")[0]!.body.flags, 4096, "news arrives without ringing");
  assert.deepEqual(sentTo("commits")[0]!.body.allowed_mentions, { parse: [] });

  bus.publish({ type: "container.stopped", level: "error", title: "web s'est arrêté.", data: { name: "web" } });
  await until(() => sentTo("alerts").length === 1, "alert");
  assert.equal(sentTo("alerts")[0]!.body.flags, undefined, "an error rings, once");
  assert.equal(sentTo("containers")[0]!.body.flags, 4096);
  assert.equal(sentTo("alerts")[0]!.body.components[0].components[0].custom_id, "restart:web");

  bus.publish({ type: "preview.ready", level: "success", title: "Aperçu en ligne.", data: { port: 4301 } });
  await until(() => sentTo("previews").length === 1, "preview");
  assert.match(sentTo("previews")[0]!.form, /PNGDATA/);
  assert.match(sentTo("previews")[0]!.form, /http:\/\/192\.0\.2\.2:4301/);

  bot.modes({ commits: "off", nothing: "off" } as never);
  bus.publish({ type: "git.commit", title: "Tu" });
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(sentTo("commits").length, 1);

  // Someone else on the server, or the owner somewhere else, gets nothing done.
  const ask = (o: object) => d.say({ id: "i", token: "t", type: 3, guild_id: "777", member: { user: { id: "5" } }, data: { custom_id: "restart:web" }, ...o });
  const answers = () => d.calls.filter((c) => c.path.startsWith("/interactions/"));
  ask({ member: { user: { id: "6" } } });
  ask({ guild_id: "778" });
  await until(() => answers().length === 2, "refusals");
  assert.ok(answers().every((c) => /propriétaire/.test(c.body.data.content)));
  assert.deepEqual(did, []);

  const edits = () => d.calls.filter((c) => c.path.startsWith("/webhooks/42/t/"));
  ask({});
  await until(() => edits().length === 1, "button");
  assert.deepEqual(did, ["audit container.restart web", "restart web"]);
  assert.equal(edits()[0]!.body.content, "**web** est en marche.");
  const command = (name: string, o: Record<string, string>) => ask({ type: 2, data: { name, options: Object.entries(o).map(([k, value]) => ({ name: k, value })) } });
  command("conteneur", { nom: "web", faire: "logs" });
  await until(() => edits().length === 2, "logs");
  assert.equal(edits()[1]!.body.content, "```\nligne ʼunʼ\n```");
  command("photo", { app: "p1" });
  await until(() => edits().length === 3, "photo");
  assert.match(edits()[2]!.form, /PNGDATA/);
  ask({ type: 4, data: { name: "conteneur", options: [{ name: "nom", value: "ba", focused: true }] } });
  await until(() => answers().some((c) => c.body.type === 8), "suggestions");
  assert.deepEqual(answers().find((c) => c.body.type === 8)!.body.data.choices, [{ name: "base (arrêté)", value: "base" }]);

  bot.stop();
  d.close();
});

import type Database from "better-sqlite3";
import type { DiscordBotState, SearchHit, ServerSummary } from "@nocturne/shared";
import { getState, setState } from "../lib/state.js";
import { DiscordApi, DiscordError, Gateway, type Interaction } from "./discord-api.js";
import { CHANNELS, LAYOUT, OLD, channelFor } from "./discord-layout.js";
import { COLORS, type Discord, type Embed } from "./discord.js";
import type { EventBus, HubEvent } from "./events.js";

/**
 * Nocturne's own Discord server: the bot makes the channels, puts each event in its place, keeps a
 * live board, and answers commands. Only the owner of the server is obeyed, and only there.
 */

export interface BotTools {
  summary(): Promise<{
    next: { title: string; at: string; room: string | null } | null;
    deadline: { title: string; at: string } | null;
    contracts: string[];
    cards: number;
    streak: number;
    budget: { remaining: number; daysLeft: number; today: number } | null;
    server: ServerSummary | null;
  }>;
  containers(): Promise<{ name: string; state: string; health: string | null }[]>;
  act(name: string, action: string): Promise<{ name: string; state: string }>;
  logs(name: string): Promise<string>;
  quick(): { id: string; name: string }[];
  press(id: string): Promise<string>;
  capture(text: string): Promise<string>;
  spend(b: { amount: string; label: string; account?: string }): Promise<string>;
  accounts(): Promise<{ name: string; balance: number }[]>;
  find(q: string): Promise<SearchHit[]>;
  games(): Promise<{ id: string; name: string }[]>;
  power(id: string, signal: string): Promise<void>;
  eco(what: "sleep" | "wake"): Promise<string>;
  ecoOn(): boolean;
  /** What the trained model says of a warning: worth a ring or not; null when nobody can tell. */
  matters?(type: string, title: string): Promise<boolean | null>;
  backup(): Promise<string>;
  portals(): { id: string; name: string; url: string }[];
  /** An address, or the port of a preview; says which address it was. */
  shot(what: string | number): Promise<{ png: Buffer; url: string }>;
  share(text: string, hours: number): Promise<string>;
  audit(action: string, detail: string): void;
}
export type Mode = "on" | "silent" | "off";
interface Saved {
  guild: string | null;
  owner: string | null;
  app: string | null;
  /** key → id of the channel. */
  channels: Record<string, string>;
  modes: Record<string, Mode>;
  board: string | null;
}
const EMPTY: Saved = { guild: null, owner: null, app: null, channels: {}, modes: {}, board: null };
/** See, send, embed, attach, history, reactions, tidy its messages, make channels, commands. Not administrator. */
const RIGHTS = 1024 + 2048 + 16_384 + 32_768 + 65_536 + 64 + 8192 + 16;
const SILENT = 4096;
const PRIVATE = 64;

const bar = (x: number) => "▰".repeat(Math.max(0, Math.min(10, Math.round(x * 10)))) + "▱".repeat(10 - Math.max(0, Math.min(10, Math.round(x * 10))));
const pc = (x: number) => `${Math.round(x * 100)} %`;
const euros = (c: number) => `${(c / 100).toFixed(2).replace(".", ",")} €`;
const stamp = (iso: string, f = "R") => `<t:${Math.floor(Date.parse(iso) / 1000)}:${f}>`;
/** What others wrote never becomes Discord formatting or a mention. */
export const plain = (s: string) => s.replace(/([\\*_~`|>[\]()#@<])/g, "\\$1");
const button = (id: string, label: string, style = 2, disabled = false) => ({ type: 2, style, label: label.slice(0, 80), custom_id: id.slice(0, 100), disabled });
const rows = (b: object[]) => Array.from({ length: Math.ceil(b.length / 5) }, (_, i) => ({ type: 1, components: b.slice(i * 5, i * 5 + 5) })).slice(0, 5);

const text = (name: string, description: string, required = true, autocomplete = false) => ({ type: 3, name, description, required, ...(autocomplete ? { autocomplete: true } : {}) });
const choice = (name: string, description: string, c: Record<string, string>) => ({ type: 3, name, description, required: true, choices: Object.entries(c).map(([label, value]) => ({ name: label, value })) });
export const COMMANDS = [
  { name: "etat", description: "Le serveur et ta journée en un coup d'œil" },
  { name: "conteneur", description: "Démarrer, arrêter, redémarrer ou lire un conteneur", options: [text("nom", "Le conteneur", true, true), choice("faire", "Que faire", { Redémarrer: "restart", Démarrer: "start", Arrêter: "stop", "Lire le journal": "logs" })] },
  { name: "action", description: "Lancer une de tes actions rapides", options: [text("nom", "L'action", true, true)] },
  { name: "jeu", description: "Allumer ou éteindre un serveur de jeu", options: [text("nom", "Le serveur", true, true), choice("faire", "Que faire", { Démarrer: "start", Arrêter: "stop", Redémarrer: "restart" })] },
  { name: "eco", description: "Mettre au repos ou réveiller les conteneurs du mode éco", options: [choice("faire", "Que faire", { "Mettre au repos": "sleep", Réveiller: "wake" })] },
  { name: "sauvegarde", description: "Lancer la sauvegarde maintenant" },
  { name: "photo", description: "Voir une de tes apps, là, maintenant", options: [text("app", "L'app", true, true)] },
  { name: "note", description: "Garder une note dans Obsidian", options: [text("texte", "La note")] },
  { name: "depense", description: "Noter une dépense d'aujourd'hui", options: [text("montant", "4,50"), text("quoi", "Où, ou quoi"), text("compte", "Le compte ; le premier sinon", false, true)] },
  { name: "budget", description: "Ce qu'il te reste" },
  { name: "chercher", description: "Chercher partout : notes, projets, cours, conteneurs", options: [text("mots", "Quoi")] },
  { name: "partager", description: "Un texte chiffré, par lien secret, 24 heures", options: [text("texte", "Le texte")] },
];

type Msg = { content?: string; embeds?: object[]; components?: object[]; flags?: number; attachments?: object[] };

export class DiscordBot {
  private api: DiscordApi | null = null;
  private gate: Gateway | null = null;
  private error: string | null = null;
  private pending = 0;
  private boardText = "";

  constructor(
    private db: Database.Database,
    private bus: EventBus,
    private hub: Discord,
    private token: () => string | undefined,
    private tools: BotTools,
    private log: (msg: string, e?: unknown) => void,
    /** Only the live app answers on Discord: a copy of its data must not do it too. */
    private live: boolean,
    private base = "https://discord.com/api/v10",
  ) {
    bus.subscribe((e) => void this.event(e));
  }

  private saved = (): Saved => ({ ...EMPTY, ...getState<Partial<Saved>>(this.db, "discord.bot", {}) });
  private set(p: Partial<Saved>) {
    setState(this.db, "discord.bot", { ...this.saved(), ...p });
  }

  /** At start, and each time the key changes. */
  start() {
    this.stop();
    const token = this.token();
    if (!token || !this.live) return;
    this.api = new DiscordApi(token, this.base);
    const s = this.saved();
    if (!s.guild || !Object.keys(s.channels).length) return;
    this.hub.bot = (ch, embed) => this.post(ch === "git" && /aperçu/i.test(embed.title) ? "previews" : OLD[ch], embed, embed.color === COLORS.crimson || embed.color === COLORS.ember);
    void this.listen(token);
  }
  stop() {
    this.hub.bot = null;
    this.gate?.close();
    this.gate = null;
    this.api = null;
  }
  private async listen(token: string) {
    const api = this.api!;
    try {
      const { url } = await api.call<{ url: string }>("GET", "/gateway/bot");
      if (this.api !== api) return;
      this.gate = new Gateway(token, url, (i) => void this.answer(i), (m) => this.log(m));
      this.gate.open();
      this.error = null;
      await this.board();
    } catch (e) {
      this.error = (e as Error).message;
      this.log("discord bot", e);
      // Discord or the network is away: tried again at the next minute.
    }
  }
  /** Every five minutes. */
  async tick() {
    const token = this.token();
    if (!token || !this.live) return;
    if (!this.api) return this.start();
    if (!this.gate && this.saved().guild && this.hub.bot) return void (await this.listen(token));
    await this.board().catch((e) => this.log("discord board", e));
  }

  /* ── Setting up ── */

  async state(): Promise<DiscordBotState> {
    const s = this.saved();
    const token = this.token();
    const out: DiscordBotState = {
      token: !!token,
      live: this.live,
      invite: null,
      name: null,
      guilds: [],
      guild: s.guild,
      line: this.gate?.state ?? "off",
      error: this.error,
      channels: CHANNELS.map((c) => ({ key: c.key, name: c.name, topic: c.topic, group: LAYOUT.find((g) => g.channels.includes(c))!.name, mode: s.modes[c.key] ?? "on", ready: !!s.channels[c.key] })),
      commands: COMMANDS.map((c) => ({ name: c.name, description: c.description })),
    };
    if (!token) return out;
    const api = this.api ?? new DiscordApi(token, this.base);
    try {
      const me = await api.call<{ id: string; name: string }>("GET", "/applications/@me");
      out.name = me.name;
      out.invite = `https://discord.com/oauth2/authorize?client_id=${me.id}&scope=bot+applications.commands&permissions=${RIGHTS}`;
      out.guilds = (await api.call<{ id: string; name: string }[]>("GET", "/users/@me/guilds")).map((g) => ({ id: g.id, name: g.name }));
      if (s.app !== me.id) this.set({ app: me.id });
    } catch (e) {
      out.error = e instanceof DiscordError && e.status === 401 ? "Discord refuse ce jeton : copie-le à nouveau depuis l'onglet Bot." : (e as Error).message;
    }
    return out;
  }

  /** Makes what is missing, changes nothing that exists: channels renamed or moved by hand stay so. */
  async setup(guild: string) {
    const token = this.token();
    if (!token) throw Object.assign(new Error("Colle d'abord le jeton du bot."), { status: 409 });
    if (!this.live) throw Object.assign(new Error("Seule l'app en ligne peut parler à Discord."), { status: 409 });
    const api = (this.api ??= new DiscordApi(token, this.base));
    const [g, there, me] = await Promise.all([
      api.call<{ id: string; owner_id: string }>("GET", `/guilds/${guild}`),
      api.call<{ id: string; name: string; type: number; parent_id: string | null }[]>("GET", `/guilds/${guild}/channels`),
      api.call<{ id: string }>("GET", "/applications/@me"),
    ]);
    const had = this.saved();
    const known = had.guild === guild ? had.channels : {};
    const channels: Record<string, string> = {};
    for (const group of LAYOUT) {
      // Same name and same kind: taken over rather than doubled.
      let parent = there.find((c) => c.type === 4 && c.name.toLowerCase() === group.name.toLowerCase())?.id;
      for (const c of group.channels) {
        const mine = there.find((x) => x.id === known[c.key]) ?? there.find((x) => x.type === 0 && x.name === c.name && (!parent || x.parent_id === parent));
        if (mine) {
          channels[c.key] = mine.id;
          continue;
        }
        parent ??= (await api.call<{ id: string }>("POST", `/guilds/${guild}/channels`, { name: group.name, type: 4 })).id;
        channels[c.key] = (await api.call<{ id: string }>("POST", `/guilds/${guild}/channels`, { name: c.name, type: 0, topic: c.topic, parent_id: parent })).id;
        // Kept as it goes: stopped halfway, the next try finishes the work.
        this.set({ guild, owner: g.owner_id, app: me.id, channels, board: had.guild === guild ? had.board : null });
      }
    }
    this.set({ guild, owner: g.owner_id, app: me.id, channels, board: had.guild === guild ? had.board : null });
    await api.call("PUT", `/applications/${me.id}/guilds/${guild}/commands`, COMMANDS);
    this.start();
  }
  modes(m: Record<string, Mode>) {
    this.set({ modes: { ...this.saved().modes, ...Object.fromEntries(Object.entries(m).filter(([k]) => CHANNELS.some((c) => c.key === k))) } });
  }
  /** Forgets the server; its channels stay there, with their history. */
  forget() {
    this.stop();
    setState(this.db, "discord.bot", EMPTY);
  }

  /* ── Sending ── */

  async post(key: string, embed: Embed & { image?: Buffer }, loud = false, components: object[] = []) {
    const s = this.saved();
    const to = s.channels[key] ?? s.channels.misc;
    const mode = s.modes[key] ?? "on";
    if (!this.api || !to || mode === "off") return false;
    // A storm of events never becomes a storm of messages, nor a queue without end.
    if (this.pending > 60) return false;
    this.pending++;
    const { image, ...e } = embed;
    try {
      await this.api.call(
        "POST",
        `/channels/${to}/messages`,
        {
          embeds: [{ ...e, title: e.title.slice(0, 256), description: e.description?.slice(0, 4000), color: e.color ?? COLORS.ivory, timestamp: new Date().toISOString(), ...(image ? { image: { url: "attachment://photo.png" } } : {}) }],
          components: components.length ? rows(components) : [],
          allowed_mentions: { parse: [] },
          // Only what matters makes the phone ring.
          ...(loud && mode === "on" ? {} : { flags: SILENT }),
        },
        image ? { name: "photo.png", data: image } : undefined,
      );
      return true;
    } catch (err) {
      // Channel deleted by hand: it will be made again by "set up", not on its own.
      this.log(`discord ${key}`, err);
      return false;
    } finally {
      this.pending--;
    }
  }

  private async event(e: HubEvent) {
    if (!this.hub.bot) return;
    const key = channelFor(e.type);
    const bad = e.level === "error" || e.level === "warn";
    const d = e.data as Record<string, unknown>;
    const name = typeof d.name === "string" ? d.name : "";
    const fields = [
      ...(typeof d.repo === "string" ? [{ name: "Dépôt", value: plain(d.repo), inline: true }] : []),
      ...(typeof d.branch === "string" ? [{ name: "Branche", value: plain(d.branch), inline: true }] : []),
      ...(typeof d.commit === "string" ? [{ name: "Commit", value: `\`${d.commit.replace(/`/g, "").slice(0, 8)}\``, inline: true }] : []),
    ];
    const b: object[] = [];
    if (/^container\.(stopped|looping|unhealthy)$/.test(e.type) && name) b.push(button(`restart:${name}`, "Redémarrer", 1), button(`logs:${name}`, "Lire le journal"));
    if (e.type === "backup.failed") b.push(button("backup", "Relancer", 1));
    if (e.type === "eco.sleep") b.push(button("eco:wake", "Réveiller"));
    const url = typeof d.url === "string" && /^https?:\/\//.test(d.url) ? d.url.slice(0, 500) : null;
    // The picture of what was just built; the message leaves without it when it cannot be taken.
    const photo = e.type === "preview.ready" && typeof d.port === "number" ? await this.tools.shot(d.port).catch(() => null) : null;
    const open = url ?? photo?.url ?? null;
    if (open) b.push({ type: 2, style: 5, label: "Ouvrir", url: open });
    const embed: Embed & { image?: Buffer } = {
      title: e.title,
      description: typeof d.error === "string" ? `\`\`\`\n${d.error.replace(/`/g, "ʼ").slice(0, 1500)}\n\`\`\`` : undefined,
      color: e.level === "error" ? COLORS.crimson : e.level === "warn" ? COLORS.ember : e.level === "success" ? COLORS.sage : COLORS.ivory,
      ...(fields.length ? { fields } : {}),
      ...(open ? { url: open } : {}),
      ...(photo ? { image: photo.png } : {}),
    };
    // An error rings once: in "alertes", unless that channel was turned down.
    const twice = e.level === "error" && key !== "alerts" && (this.saved().modes.alerts ?? "on") === "on";
    // An error always rings. A warning does too, unless the model learned that it does not matter.
    const loud = bad && !twice && !(e.level === "warn" && (await this.tools.matters?.(e.type, e.title).catch(() => null)) === false);
    await this.post(key, embed, loud, b);
    if (twice) await this.post("alerts", { title: embed.title, description: embed.description, color: COLORS.crimson }, true, b);
  }

  /* ── The board ── */

  async boardMessage(): Promise<Msg> {
    const d = await this.tools.summary();
    const s = d.server;
    const t = this.tools;
    const life = [
      d.next ? `**Prochain cours** ${plain(d.next.title)}${d.next.room ? `, ${plain(d.next.room)}` : ""}, ${stamp(d.next.at)}` : null,
      d.deadline ? `**À rendre** ${plain(d.deadline.title)}, ${stamp(d.deadline.at)}` : null,
      d.contracts.length ? `**À faire** ${d.contracts.map(plain).join(", ")}` : null,
      d.cards ? `**Révision** ${d.cards} carte${d.cards > 1 ? "s" : ""}, série de ${d.streak} j` : null,
      d.budget ? `**Argent** ${euros(d.budget.remaining)} pour ${d.budget.daysLeft} j` : null,
    ].filter(Boolean);
    const bad = s ? s.containers.unhealthy + s.containers.stopped : 0;
    const machine = s
      ? [
          `\`Processeur ${bar(s.cpu ?? 0)}\` ${s.cpu === null ? "?" : pc(s.cpu)}${s.temp === null ? "" : `, ${Math.round(s.temp)} °C`}`,
          `\`Mémoire    ${bar(s.mem)}\` ${pc(s.mem)}`,
          ...s.disks.map((x) => `\`${x.label.replace(/`/g, "").padEnd(10).slice(0, 10)} ${bar(x.use)}\` ${pc(x.use)}`),
          "",
          bad ? `**${bad} conteneur${bad > 1 ? "s" : ""} en panne** sur ${s.containers.running + bad}` : `${s.containers.running} conteneurs en marche, rien en panne`,
        ].join("\n")
      : "Le serveur ne répond pas.";
    return {
      embeds: [
        { title: "Serveur", description: machine, color: !s || bad ? COLORS.crimson : COLORS.sage },
        ...(life.length ? [{ title: "Aujourd'hui", description: life.join("\n"), color: COLORS.ivory }] : []),
      ],
      components: rows([button("board", "Actualiser"), t.ecoOn() ? button("eco:wake", "Réveiller", 1) : button("eco:sleep", "Mode éco"), button("backup", "Sauvegarder"), ...t.quick().slice(0, 12).map((q) => button(`rule:${q.id}`, q.name, 1))]),
    };
  }
  async board() {
    const s = this.saved();
    if (!this.api || !this.hub.bot || !s.channels.board || (s.modes.board ?? "on") === "off") return;
    const m = await this.boardMessage();
    const now = JSON.stringify(m);
    if (now === this.boardText && s.board) return;
    if (s.board) {
      try {
        await this.api.call("PATCH", `/channels/${s.channels.board}/messages/${s.board}`, m);
        return void (this.boardText = now);
      } catch (e) {
        if (!(e instanceof DiscordError) || e.status !== 404) throw e;
      }
    }
    const made = await this.api.call<{ id: string }>("POST", `/channels/${s.channels.board}/messages`, { ...m, flags: SILENT });
    this.set({ board: made.id });
    this.boardText = now;
  }

  /* ── Answering ── */

  private async answer(i: Interaction) {
    const s = this.saved();
    const api = this.api;
    if (!api) return;
    const back = (type: number, data?: object) => api.now("POST", `/interactions/${i.id}/${i.token}/callback`, { type, ...(data ? { data } : {}) });
    try {
      if (i.guild_id !== s.guild || !s.owner || i.member?.user.id !== s.owner) {
        if (i.type !== 4) await back(4, { content: "Nocturne n'obéit qu'au propriétaire de ce serveur.", flags: PRIVATE });
        return;
      }
      if (i.type === 4) return void (await back(8, { choices: await this.suggest(i) }));
      if (i.type !== 2 && i.type !== 3) return;
      const refresh = i.type === 3 && i.data?.custom_id === "board";
      await back(refresh ? 6 : 5, refresh ? undefined : { flags: PRIVATE });
      if (refresh) return void (await this.board());
      let out: { content: string; file?: Buffer };
      try {
        out = i.type === 2 ? await this.command(i) : await this.press(i.data?.custom_id ?? "");
      } catch (e) {
        out = { content: `Ça n'a pas marché : ${plain((e as Error).message.slice(0, 500))}` };
      }
      await api.now("PATCH", `/webhooks/${s.app}/${i.token}/messages/@original`, { content: out.content.slice(0, 1990) || "Fait.", allowed_mentions: { parse: [] } }, out.file ? { name: "photo.png", data: out.file } : undefined);
      if (i.type === 3) void this.board().catch(() => undefined);
    } catch (e) {
      this.log("discord answer", e);
    }
  }
  private async suggest(i: Interaction) {
    const o = i.data?.options?.find((x) => x.focused);
    const typed = String(o?.value ?? "").toLowerCase();
    const cmd = i.data?.name;
    const list: { name: string; value: string }[] =
      cmd === "conteneur"
        ? (await this.tools.containers()).map((c) => ({ name: `${c.name} (${c.state === "running" ? "en marche" : c.state === "paused" ? "en pause" : "arrêté"})`, value: c.name }))
        : cmd === "action"
          ? this.tools.quick().map((q) => ({ name: q.name, value: q.id }))
          : cmd === "jeu"
            ? (await this.tools.games()).map((g) => ({ name: g.name, value: g.id }))
            : cmd === "photo"
              ? this.tools.portals().map((p) => ({ name: p.name, value: p.id }))
              : cmd === "depense"
                ? (await this.tools.accounts()).map((a) => ({ name: a.name, value: a.name }))
                : [];
    return list.filter((x) => x.name.toLowerCase().includes(typed)).slice(0, 25).map((x) => ({ name: x.name.slice(0, 100), value: x.value.slice(0, 100) }));
  }

  private async container(name: string, what: string) {
    if (what === "logs") {
      this.tools.audit("container.logs", name);
      const log = (await this.tools.logs(name)).replace(/\x1b\[[0-9;]*m/g, "").replace(/`/g, "ʼ").trimEnd();
      return { content: log ? `\`\`\`\n${log.slice(-1900)}\n\`\`\`` : "Rien dans son journal." };
    }
    this.tools.audit(`container.${what}`, name);
    const c = await this.tools.act(name, what);
    return { content: `**${plain(c.name)}** est ${c.state === "running" ? "en marche" : c.state === "paused" ? "en pause" : "arrêté"}.` };
  }
  private async press(id: string) {
    const at = id.indexOf(":");
    const [what, arg] = at < 0 ? [id, ""] : [id.slice(0, at), id.slice(at + 1)];
    if (what === "restart") return this.container(arg, "restart");
    if (what === "logs") return this.container(arg, "logs");
    if (what === "backup") return (this.tools.audit("backup.run", ""), { content: await this.tools.backup() });
    if (what === "eco") return (this.tools.audit(`eco.${arg}`, ""), { content: await this.tools.eco(arg === "wake" ? "wake" : "sleep") });
    if (what === "rule") return (this.tools.audit("rule.run", arg), { content: plain(await this.tools.press(arg)) });
    return { content: "Ce bouton ne sert plus." };
  }
  private async command(i: Interaction): Promise<{ content: string; file?: Buffer }> {
    const o = Object.fromEntries((i.data?.options ?? []).map((x) => [x.name, String(x.value ?? "")]));
    const t = this.tools;
    switch (i.data?.name) {
      case "etat": {
        const m = await this.boardMessage();
        return { content: (m.embeds as { title: string; description: string }[]).map((e) => `**${e.title}**\n${e.description}`).join("\n\n") };
      }
      case "conteneur":
        return this.container(o.nom!, ["start", "stop", "restart", "logs"].includes(o.faire!) ? o.faire! : "logs");
      case "action": {
        const r = t.quick().find((q) => q.id === o.nom || q.name.toLowerCase() === o.nom!.toLowerCase());
        if (!r) throw new Error("cette action n'existe pas");
        return this.press(`rule:${r.id}`);
      }
      case "jeu": {
        const g = (await t.games()).find((x) => x.id === o.nom || x.name.toLowerCase() === o.nom!.toLowerCase());
        if (!g) throw new Error("ce serveur n'existe pas");
        t.audit(`ptero.${o.faire}`, g.name);
        await t.power(g.id, o.faire!);
        return { content: `**${plain(g.name)}** : demande envoyée.` };
      }
      case "eco":
        return this.press(`eco:${o.faire}`);
      case "sauvegarde":
        return this.press("backup");
      case "photo": {
        const p = t.portals().find((x) => x.id === o.app || x.name.toLowerCase() === o.app!.toLowerCase());
        if (!p) throw new Error("cette app n'est pas dans tes raccourcis");
        return { content: `**${plain(p.name)}**`, file: (await t.shot(p.url)).png };
      }
      case "note":
        return { content: `Gardée : ${plain(await t.capture(o.texte!))}` };
      case "depense":
        return { content: plain(await t.spend({ amount: o.montant!, label: o.quoi!, account: o.compte || undefined })) };
      case "budget": {
        const [d, a] = [(await t.summary()).budget, await t.accounts()];
        if (!a.length) return { content: "Aucun compte pour l'instant : commence dans Argent." };
        return { content: [d ? `Il te reste **${euros(d.remaining)}** pour ${d.daysLeft} j, dont ${euros(Math.max(0, d.today))} aujourd'hui.` : null, ...a.map((x) => `${plain(x.name)} : ${euros(x.balance)}`)].filter(Boolean).join("\n") };
      }
      case "chercher": {
        const hits = (await t.find(o.mots!)).slice(0, 10);
        return { content: hits.length ? hits.map((h) => `**${plain(h.title.slice(0, 90))}** ${plain(h.detail.replace(/\s+/g, " ").slice(0, 80))}`).join("\n") : "Rien trouvé." };
      }
      case "partager":
        return { content: `Ce lien marche 24 h : ${await t.share(o.texte!, 24)}` };
    }
    return { content: "Commande inconnue." };
  }
}

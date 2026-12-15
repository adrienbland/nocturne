import type Database from "better-sqlite3";
import type { Agent } from "./agent.js";
import { COLORS, type Discord } from "./discord.js";
import { localDate } from "../lib/time.js";
import { studyStats } from "./study.js";

/**
 * The Discord hub's schedule, checked every minute in local time; each message is sent once
 * (its key kept in app_state). Morning briefing, deadlines at D-7/D-3/D-1, uncommitted work in
 * the evening, the streak in danger at 21:00, rank-ups and defeated bosses as they happen.
 */

const sentKey = "discord.sent";
const hhmm = (d: Date) => d.getHours() * 60 + d.getMinutes();
const fmt = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

export function startNotifier(
  db: Database.Database,
  discord: Discord,
  agent: Agent | null,
  log: (msg: string, err?: unknown) => void,
  nightly?: () => Promise<string>,
) {
  const sent = (): Record<string, string> => {
    const r = db.prepare("SELECT value FROM app_state WHERE key = ?").get(sentKey) as { value: string } | undefined;
    return r ? JSON.parse(r.value) : {};
  };
  const mark = (k: string) => {
    const s = sent();
    s[k] = new Date().toISOString();
    // Older than 60 days: forgotten.
    const cutoff = new Date(Date.now() - 60 * 86_400_000).toISOString();
    for (const [key, at] of Object.entries(s)) if (at < cutoff) delete s[key];
    db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES (?, ?)").run(sentKey, JSON.stringify(s));
  };
  const once = async (k: string, run: () => Promise<boolean | void>) => {
    if (sent()[k]) return;
    try {
      if ((await run()) !== false) mark(k);
    } catch (e) {
      log(`discord ${k}`, e);
    }
  };

  const tick = async (now = new Date()) => {
    const day = localDate(now);
    const m = hhmm(now);

    // The nightly backup, 03:30; Discord says how it went.
    if (nightly && m >= 3 * 60 + 30)
      await once(`backup:${day}`, async () => {
        try {
          const what = await nightly();
          await discord.send("homelab", { title: "Sauvegarde de Nocturne faite", description: what, color: COLORS.sage }).catch(() => undefined);
        } catch (e) {
          await discord
            .send("homelab", { title: "Sauvegarde de Nocturne ratée", description: String(e).slice(0, 500), color: COLORS.crimson })
            .catch(() => undefined);
          throw e;
        }
      });

    // Morning briefing, 08:00.
    if (m >= 8 * 60 && discord.configured("rpg"))
      await once(`brief:${day}`, async () => {
        const contracts = (db.prepare("SELECT COUNT(*) n FROM daily_contracts WHERE completed = 0").get() as { n: number }).n;
        const soon = db
          .prepare("SELECT title, due_at FROM deadlines WHERE completed = 0 AND due_at >= ? AND due_at < ? ORDER BY due_at LIMIT 5")
          .all(now.toISOString(), new Date(now.getTime() + 3 * 86_400_000).toISOString()) as { title: string; due_at: string }[];
        const due = (db.prepare("SELECT COUNT(*) n FROM flashcards WHERE next_review_at <= ?").get(now.toISOString()) as { n: number }).n;
        const s = studyStats(db, now);
        await discord.send("rpg", {
          title: "Briefing du matin",
          color: COLORS.ivory,
          fields: [
            { name: "Contrats ouverts", value: String(contracts), inline: true },
            { name: "Cartes à revoir", value: String(due), inline: true },
            { name: "Série", value: `${s.streak} j (record ${s.best})`, inline: true },
            ...(soon.length
              ? [
                  {
                    name: "Dans les 3 jours",
                    value: soon
                      .map((d) => `• ${d.title} — ${fmt(d.due_at)}`)
                      .join("\n")
                      .slice(0, 1000),
                  },
                ]
              : []),
          ],
        });
      });

    // Deadlines and exams at D-7, D-3, D-1 (from 08:05).
    if (m >= 8 * 60 + 5 && discord.configured("deadlines")) {
      const items = [
        ...(db.prepare("SELECT id, title, due_at AS at FROM deadlines WHERE completed = 0 AND due_at > ?").all(now.toISOString()) as {
          id: string;
          title: string;
          at: string;
        }[]),
        ...(db.prepare("SELECT id, title, starts_at AS at FROM exams WHERE starts_at > ?").all(now.toISOString()) as {
          id: string;
          title: string;
          at: string;
        }[]),
      ];
      for (const it of items) {
        const days = Math.round((Date.parse(`${localDate(new Date(it.at))}T12:00:00`) - Date.parse(`${day}T12:00:00`)) / 86_400_000);
        if (![7, 3, 1].includes(days)) continue;
        await once(`due:${it.id}:${days}`, () =>
          discord.send("deadlines", {
            title: days === 1 ? `Demain : ${it.title}` : `J-${days} : ${it.title}`,
            description: fmt(it.at),
            color: days === 1 ? COLORS.crimson : days === 3 ? COLORS.ember : COLORS.ivory,
          }),
        );
      }
    }

    // Uncommitted work, 19:00.
    if (m >= 19 * 60 && agent && discord.configured("git"))
      await once(`dirty:${day}`, async () => {
        const repos = await agent.get<{ name: string; dirty: number; ahead: number }[]>("/git/repos");
        const list = repos.filter((r) => r.dirty || r.ahead);
        if (!list.length) return true;
        await discord.send("git", {
          title: "Du travail pas encore rangé",
          color: COLORS.ember,
          description: list
            .map(
              (r) =>
                `• **${r.name}** : ${r.dirty ? `${r.dirty} fichier(s) modifié(s)` : ""}${r.dirty && r.ahead ? ", " : ""}${r.ahead ? `${r.ahead} commit(s) à pousser` : ""}`,
            )
            .join("\n"),
        });
      });

    // The streak in danger, 21:00.
    if (m >= 21 * 60 && discord.configured("rpg"))
      await once(`streak:${day}`, async () => {
        const s = studyStats(db, now);
        if (s.today.met || !s.streak) return true;
        await discord.send("rpg", {
          title: "Série en danger",
          color: COLORS.crimson,
          description: `${s.streak} jours d'affilée : encore ${Math.max(0, s.goal.cards - s.today.cards)} cartes et ${Math.max(0, s.goal.quizzes - s.today.quizzes)} quiz avant minuit.`,
        });
      });

    // Rank-ups and bosses, as they happen (checked each minute).
    if (discord.configured("rpg")) {
      const p = db.prepare("SELECT level, rank FROM rpg_profile WHERE id = 1").get() as { level: number; rank: string } | undefined;
      if (p) {
        const seen = Number((db.prepare("SELECT value FROM app_state WHERE key = 'discord.level'").get() as { value: string } | undefined)?.value ?? p.level);
        if (p.level > seen)
          await once(`level:${p.level}`, () =>
            discord.send("rpg", { title: "Rang ascendant", description: `Niveau ${p.level} — ${p.rank}.`, color: COLORS.crimson }),
          );
        db.prepare("INSERT OR REPLACE INTO app_state (key, value) VALUES ('discord.level', ?)").run(String(p.level));
      }
      for (const b of db.prepare("SELECT id, title FROM boss_fights WHERE defeated = 1").all() as { id: string; title: string }[])
        await once(`boss:${b.id}`, () => discord.send("rpg", { title: "Boss vaincu", description: b.title, color: COLORS.sage }));
    }
  };

  // Bosses already beaten before the hub existed are not announced.
  if (!sent()["boss:init"]) {
    for (const b of db.prepare("SELECT id FROM boss_fights WHERE defeated = 1").all() as { id: string }[]) mark(`boss:${b.id}`);
    mark("boss:init");
  }
  // One pass at a time: a slow one (the agent, Discord) never overlaps the next.
  let chain: Promise<void> = Promise.resolve();
  const serial = (now?: Date) => (chain = chain.then(() => tick(now)).catch((e) => log("discord tick", e)));
  const t = setInterval(() => void serial(), 60_000);
  t.unref();
  void serial();
  return { tick: serial, stop: () => clearInterval(t) };
}

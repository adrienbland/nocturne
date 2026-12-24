import type { DiscordChannel } from "./connections.js";

/** The channels of the user's own server, by category, and which events go where. */
export interface ChannelSpec {
  key: string;
  name: string;
  topic: string;
  /** Families of events, "area." or a whole type; the longest match wins. */
  events: string[];
}
export const LAYOUT: { name: string; channels: ChannelSpec[] }[] = [
  {
    name: "Nocturne",
    channels: [
      { key: "board", name: "tableau-de-bord", topic: "L'état du serveur et de ta journée, mis à jour tout seul. Les boutons agissent.", events: [] },
      { key: "commands", name: "commandes", topic: "Tape / pour tout piloter : /etat, /conteneur, /action, /note, /depense, /chercher…", events: [] },
      { key: "alerts", name: "alertes", topic: "Ce qui demande ton attention, et rien d'autre.", events: [] },
    ],
  },
  {
    name: "Dev",
    channels: [
      { key: "commits", name: "commits", topic: "Commits et envois, dépôt par dépôt.", events: ["git."] },
      { key: "builds", name: "builds", topic: "Constructions, tests, déploiements et versions publiées.", events: ["build.", "project.", "ci.", "deploy.", "release."] },
      { key: "previews", name: "apercus", topic: "Chaque aperçu d'app construit, avec sa photo et son lien.", events: ["preview."] },
      { key: "journal", name: "journal", topic: "Le journal de dev écrit chaque soir.", events: ["journal."] },
    ],
  },
  {
    name: "Serveur",
    channels: [
      { key: "containers", name: "conteneurs", topic: "Démarrages, arrêts, mises à jour et services.", events: ["container.", "docker.", "stack.", "service.", "chaos.", "app."] },
      { key: "security", name: "securite", topic: "Pot de miel et alertes du réseau.", events: ["network.", "honeypot."] },
      { key: "backups", name: "sauvegardes", topic: "Les copies de la nuit.", events: ["backup."] },
      { key: "energy", name: "energie", topic: "Mode éco, veille et réveil.", events: ["eco.", "power."] },
      { key: "games", name: "jeux", topic: "Qui joue, quels serveurs s'arrêtent.", events: ["game."] },
      { key: "rules", name: "automatisations", topic: "Ce que tes règles ont fait.", events: ["rule."] },
    ],
  },
  {
    name: "Vie",
    channels: [
      { key: "school", name: "ecole", topic: "Échéances, examens et rattrapages.", events: ["school.", "exam."] },
      { key: "budget", name: "budget", topic: "Opérations reçues, enveloppes, abonnements.", events: ["budget."] },
      { key: "learning", name: "progression", topic: "Rangs, boss, reliques, langues et clavier.", events: ["learn.", "rpg.", "relic."] },
      { key: "reading", name: "lectures", topic: "Les nouveaux chapitres de ce que tu suis.", events: ["reading."] },
      { key: "lab", name: "labo", topic: "Entraînements de modèles et simulations.", events: ["lab."] },
      { key: "notes", name: "notes", topic: "Les notes capturées.", events: ["note."] },
      { key: "misc", name: "divers", topic: "Tout ce qui vient d'ailleurs, par une clé de l'API.", events: [] },
    ],
  },
];
export const CHANNELS = LAYOUT.flatMap((c) => c.channels);

export function channelFor(type: string): string {
  let best = "misc";
  let len = 0;
  for (const c of CHANNELS) for (const e of c.events) if (type.startsWith(e) && e.length > len) [best, len] = [c.key, e.length];
  return best;
}
/** Where the older messages, sent by theme, now go. */
export const OLD: Record<DiscordChannel, string> = { default: "misc", deadlines: "school", git: "commits", homelab: "alerts", rpg: "learning" };

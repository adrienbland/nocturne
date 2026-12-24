import type { GameKind } from "@nocturne/shared";

/**
 * The settings worth explaining, game by game: [key, section, name, what it does] in French then in
 * English, and how it is entered. The other lines of the file are shown under their own name.
 */
export interface Explained {
  key: string;
  section?: string;
  fr: [string, string?];
  en: [string, string?];
  options?: [value: string, fr: string, en: string][];
  min?: number;
  max?: number;
  step?: number;
  /** Shown even when the file does not have it yet, with what the game does then. */
  usual?: string;
}
const SS = "ServerSettings";
const rate = (key: string, fr: [string, string?], en: [string, string?], section?: string): Explained => ({ key, section, fr, en, min: 0, max: 100, step: 0.1, ...(section ? { usual: "1.0" } : {}) });

export const EXPLAINED: Partial<Record<GameKind, Explained[]>> = {
  minecraft: [
    { key: "motd", fr: ["Message d'accueil", "Sous le nom du serveur, dans la liste du jeu."], en: ["Welcome line", "Under the server's name, in the game's list."] },
    { key: "max-players", fr: ["Joueurs au plus"], en: ["Players at most"], min: 1, max: 200 },
    { key: "difficulty", fr: ["Difficulté"], en: ["Difficulty"], options: [["peaceful", "Paisible", "Peaceful"], ["easy", "Facile", "Easy"], ["normal", "Normale", "Normal"], ["hard", "Difficile", "Hard"]] },
    { key: "gamemode", fr: ["Mode de jeu", "Celui des nouveaux venus."], en: ["Game mode", "For newcomers."], options: [["survival", "Survie", "Survival"], ["creative", "Créatif", "Creative"], ["adventure", "Aventure", "Adventure"], ["spectator", "Spectateur", "Spectator"]] },
    { key: "hardcore", fr: ["Une seule vie", "Mourir, c'est ne plus pouvoir que regarder."], en: ["One life", "Once dead, one can only watch."] },
    { key: "pvp", fr: ["Les joueurs peuvent se battre"], en: ["Players can fight each other"] },
    { key: "white-list", fr: ["Liste blanche", "Seuls les joueurs invités entrent. À remplir dans l'onglet Joueurs."], en: ["Whitelist", "Only invited players come in. Fill it in the Players tab."] },
    { key: "enforce-whitelist", fr: ["Faire sortir ceux qui n'y sont plus", "Dès que la liste blanche change."], en: ["Put out those no longer on it", "As soon as the whitelist changes."] },
    { key: "online-mode", fr: ["Vérifier les comptes", "Éteint, n'importe qui peut prendre le nom d'un autre. À laisser allumé."], en: ["Check the accounts", "Off, anyone can take someone else's name. Leave it on."] },
    { key: "view-distance", fr: ["Distance de vue", "En morceaux de 16 blocs. C'est ce qui pèse le plus : 8 à 10 suffisent."], en: ["View distance", "In chunks of 16 blocks. The heaviest setting: 8 to 10 is enough."], min: 3, max: 32 },
    { key: "simulation-distance", fr: ["Distance vivante", "Au-delà, ni bêtes ni plantes ne bougent. Moins, c'est plus fluide."], en: ["Living distance", "Beyond it, no animal or plant moves. Less runs smoother."], min: 3, max: 32 },
    { key: "spawn-protection", fr: ["Protection du point de départ", "Rayon en blocs où seuls les opérateurs construisent. 0 : aucune."], en: ["Spawn protection", "Radius in blocks where only operators build. 0: none."], min: 0, max: 100 },
    { key: "player-idle-timeout", fr: ["Faire sortir les absents", "Minutes sans bouger. 0 : jamais. Utile avec l'arrêt automatique."], en: ["Put out the absent", "Minutes without moving. 0: never. Useful with the automatic stop."], min: 0, max: 600 },
    { key: "allow-flight", fr: ["Autoriser le vol", "À allumer quand un mod fait voler, sinon le serveur fait sortir le joueur."], en: ["Allow flying", "Turn it on when a mod lets players fly, or the server puts them out."] },
    { key: "enable-command-block", fr: ["Blocs de commande"], en: ["Command blocks"] },
    { key: "spawn-monsters", fr: ["Monstres"], en: ["Monsters"] },
    { key: "allow-nether", fr: ["Nether ouvert"], en: ["Nether open"] },
    { key: "level-seed", fr: ["Graine du monde", "Ne compte que pour un monde neuf."], en: ["World seed", "Only counts for a new world."] },
    { key: "level-name", fr: ["Dossier du monde", "Un autre nom, c'est un autre monde. L'ancien reste sur le disque."], en: ["World folder", "Another name is another world. The old one stays on the disk."] },
  ],
  palworld: [
    { key: "ServerName", fr: ["Nom du serveur"], en: ["Server name"] },
    { key: "ServerDescription", fr: ["Description"], en: ["Description"] },
    { key: "ServerPassword", fr: ["Mot de passe pour entrer", "Vide : tout le monde entre."], en: ["Password to come in", "Empty: everyone comes in."] },
    { key: "AdminPassword", fr: ["Mot de passe d'administration", "Nécessaire pour compter les joueurs."], en: ["Admin password", "Needed to count the players."] },
    { key: "ServerPlayerMaxNum", fr: ["Joueurs au plus"], en: ["Players at most"], min: 1, max: 32 },
    { key: "RESTAPIEnabled", fr: ["Laisser Nocturne compter les joueurs", "Ouvre l'adresse d'administration du jeu. Son port doit être attribué au serveur dans Pterodactyl."], en: ["Let Nocturne count the players", "Opens the game's admin address. Its port must be given to the server in Pterodactyl."] },
    { key: "RESTAPIPort", fr: ["Port de cette adresse"], en: ["Port of that address"], min: 1024, max: 65535 },
    { key: "DeathPenalty", fr: ["Perdu en mourant"], en: ["Lost when dying"], options: [["None", "Rien", "Nothing"], ["Item", "Les objets", "Items"], ["ItemAndEquipment", "Objets et équipement", "Items and equipment"], ["All", "Tout, même l'équipe", "Everything, the team too"]] },
    rate("ExpRate", ["Expérience gagnée", "2 : deux fois plus vite."], ["Experience gained", "2: twice as fast."]),
    rate("PalCaptureRate", ["Chance de capture"], ["Capture chance"]),
    rate("PalSpawnNumRate", ["Nombre de Pals", "Au-delà de 1, le serveur peine vite."], ["Number of Pals", "Above 1, the server soon struggles."]),
    rate("CollectionDropRate", ["Ressources ramassées"], ["Gathered resources"]),
    rate("EnemyDropItemRate", ["Objets des ennemis"], ["Items from enemies"]),
    rate("DayTimeSpeedRate", ["Vitesse du jour", "Plus petit, le jour dure plus longtemps."], ["Speed of the day", "Smaller, the day lasts longer."]),
    rate("NightTimeSpeedRate", ["Vitesse de la nuit"], ["Speed of the night"]),
    rate("PalEggDefaultHatchingTime", ["Heures pour un œuf géant", "0 : tout éclot aussitôt."], ["Hours for a giant egg", "0: everything hatches at once."]),
    { key: "BaseCampWorkerMaxNum", fr: ["Pals au travail par base", "Plus il y en a, plus le serveur peine."], en: ["Working Pals per base", "The more there are, the more the server struggles."], min: 1, max: 50 },
    { key: "bEnableInvaderEnemy", fr: ["Attaques de bases"], en: ["Raids on bases"] },
    { key: "bIsPvP", fr: ["Les joueurs peuvent se battre"], en: ["Players can fight each other"] },
  ],
  ark: [
    { key: "SessionName", section: "SessionSettings", fr: ["Nom du serveur"], en: ["Server name"], usual: "" },
    { key: "ServerPassword", section: SS, fr: ["Mot de passe pour entrer", "Vide : tout le monde entre."], en: ["Password to come in", "Empty: everyone comes in."] },
    { key: "ServerAdminPassword", section: SS, fr: ["Mot de passe d'administration"], en: ["Admin password"] },
    { key: "DifficultyOffset", section: SS, fr: ["Difficulté", "De 0 à 1 : plus haut, les créatures ont de plus hauts niveaux."], en: ["Difficulty", "From 0 to 1: higher, creatures have higher levels."], min: 0, max: 1, step: 0.05, usual: "0.2" },
    rate("XPMultiplier", ["Expérience gagnée", "2 : deux fois plus vite."], ["Experience gained", "2: twice as fast."], SS),
    rate("TamingSpeedMultiplier", ["Vitesse d'apprivoisement"], ["Taming speed"], SS),
    rate("HarvestAmountMultiplier", ["Ressources récoltées"], ["Harvested resources"], SS),
    rate("DayCycleSpeedScale", ["Vitesse des journées"], ["Speed of the days"], SS),
    rate("NightTimeSpeedScale", ["Vitesse de la nuit"], ["Speed of the night"], SS),
    rate("DinoCountMultiplier", ["Nombre de créatures"], ["Number of creatures"], SS),
    { key: "ServerPVE", section: SS, fr: ["Entre amis", "Les joueurs ne peuvent pas se battre."], en: ["Among friends", "Players cannot fight each other."], usual: "False" },
    { key: "ServerCrosshair", section: SS, fr: ["Viseur"], en: ["Crosshair"], usual: "True" },
    { key: "ShowMapPlayerLocation", section: SS, fr: ["Se voir sur la carte"], en: ["See oneself on the map"], usual: "True" },
    { key: "AllowThirdPersonPlayer", section: SS, fr: ["Vue à la troisième personne"], en: ["Third person view"], usual: "True" },
    { key: "AutoSavePeriodMinutes", section: SS, fr: ["Minutes entre deux sauvegardes"], en: ["Minutes between two saves"], min: 1, max: 120, usual: "15" },
  ],
};

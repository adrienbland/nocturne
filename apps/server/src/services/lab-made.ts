import type { LabJobId, LabSourcePair } from "@nocturne/shared";
import { dice } from "./lab-math.js";

/**
 * Examples written by a program, for the jobs nobody ever wrote down: a sentence and its command,
 * a till receipt and its total. They are marked as such everywhere, because a model that does well
 * on them has only proved that it knows our sentences. The simple rules are here too: they sit the
 * same exam, and often win.
 */

const pick = <T>(l: readonly T[], roll: () => number) => l[Math.floor(roll() * l.length)]!;
const pair = (prompt: string, answer: string): LabSourcePair => ({ key: prompt, prompt, answer });

/* ── A sentence, a command ── */

const ON_ONE: [string, string[]][] = [
  ["docker restart {c}", ["redémarre {c}", "relance {c}", "{c} est bloqué, relance-le", "tu peux redémarrer {c} ?", "fais repartir {c}"]],
  ["docker stop {c}", ["arrête {c}", "coupe {c}", "éteins {c} pour ce soir", "stoppe le conteneur {c}"]],
  ["docker start {c}", ["démarre {c}", "lance {c}", "remets {c} en marche", "allume {c}"]],
  ["docker logs --tail 100 {c}", ["montre les logs de {c}", "que dit {c} ?", "les dernières lignes du journal de {c}", "pourquoi {c} plante ?"]],
  ["docker logs --tail 50 --follow {c}", ["suis les logs de {c} en direct", "regarde {c} en temps réel"]],
  ["docker stats --no-stream {c}", ["combien de mémoire prend {c} ?", "{c} consomme combien ?", "est-ce que {c} fait travailler le processeur ?"]],
  ["docker ps --filter name={c}", ["est-ce que {c} tourne ?", "{c} est en marche ?", "depuis quand tourne {c} ?"]],
  ["docker inspect {c}", ["tous les détails du conteneur {c}", "quelle est la configuration de {c} ?"]],
  ["docker port {c}", ["sur quel port est {c} ?", "les ports ouverts par {c}"]],
  ["docker exec -it {c} sh", ["ouvre un terminal dans {c}", "entre dans {c}"]],
];
const ALONE: [string, string[]][] = [
  ["df -h", ["quelle place reste sur les disques ?", "le disque est plein ?", "espace libre", "combien de place il me reste ?"]],
  ["free -h", ["combien de mémoire libre ?", "la mémoire est pleine ?", "état de la RAM"]],
  ["uptime", ["depuis quand le serveur tourne ?", "charge du serveur", "ça fait combien de temps qu'il est allumé ?"]],
  ["docker ps", ["liste les conteneurs", "qu'est-ce qui tourne ?", "les conteneurs en marche"]],
  ["docker ps -a --filter status=exited", ["quels conteneurs sont arrêtés ?", "les conteneurs éteints"]],
  ["docker system df", ["quelle place prend docker ?", "docker occupe combien sur le disque ?"]],
  ["docker stats --no-stream", ["quel conteneur consomme le plus de mémoire ?", "consommation de tous les conteneurs"]],
  ["ps aux --sort=-%cpu | head -15", ["quels programmes font travailler le processeur ?", "qu'est-ce qui fait chauffer la machine ?"]],
  ["ps aux --sort=-%mem | head -15", ["quels programmes prennent la mémoire ?", "le plus gourmand en RAM"]],
  ["du -sh * | sort -h", ["quel dossier est le plus gros ici ?", "taille des dossiers", "qu'est-ce qui prend de la place ici ?"]],
  ["ss -tlnp", ["quels ports sont ouverts ?", "qui écoute sur le réseau ?", "liste les ports utilisés"]],
  ["journalctl -p err -b --no-pager | tail -50", ["les dernières erreurs du système", "quelles erreurs depuis le démarrage ?"]],
  ["journalctl -u ssh --since today", ["qui s'est connecté en ssh aujourd'hui ?", "les connexions ssh du jour"]],
  ["last -n 20", ["les dernières connexions", "qui est venu sur le serveur ?"]],
  ["nvidia-smi", ["température de la carte graphique", "qui utilise la carte graphique ?", "état du GPU"]],
  ["sensors", ["température du processeur", "la machine est chaude ?", "les capteurs"]],
  ["ip -brief address", ["quelle est mon adresse IP ?", "les adresses du serveur"]],
  ["ping -c 4 1.1.1.1", ["est-ce qu'internet marche ?", "teste la connexion"]],
  ["systemctl --failed", ["quels services ont échoué ?", "les services en panne"]],
  ["systemctl list-timers --no-pager", ["les tâches planifiées", "qu'est-ce qui est prévu cette nuit ?"]],
  ["git status --short", ["qu'est-ce que j'ai modifié ici ?", "les fichiers changés du dépôt"]],
  ["git log --oneline -15", ["les derniers commits", "ce que j'ai fait récemment sur ce projet"]],
  ["git diff --stat", ["résume mes changements", "quels fichiers ont bougé et de combien ?"]],
  ["find . -type f -mtime -1", ["les fichiers modifiés aujourd'hui", "ce qui a changé depuis hier"]],
  ["find . -type f -size +500M", ["les fichiers de plus de 500 Mo", "trouve les gros fichiers"]],
  ["ls -lat | head", ["les fichiers les plus récents ici", "le dernier fichier créé"]],
  ["apt list --upgradable", ["quelles mises à jour sont prêtes ?", "les paquets à mettre à jour"]],
];
const POLITE = [(s: string) => s, (s: string) => s, (s: string) => `${s[0]!.toUpperCase()}${s.slice(1)}`, (s: string) => `dis-moi : ${s}`, (s: string) => `s'il te plaît, ${s}`];
export function commands(containers: string[], most = 420): LabSourcePair[] {
  const roll = dice(41);
  const out: LabSourcePair[] = [];
  for (const [cmd, says] of ALONE) for (const s of says) for (const p of POLITE.slice(1)) out.push(pair(p(s), cmd));
  const names = containers.length ? containers : ["web", "base", "photos", "musique", "sauvegarde"];
  for (const c of names) for (const [cmd, says] of ON_ONE) out.push(pair(pick(POLITE, roll)(pick(says, roll).replaceAll("{c}", c)), cmd.replaceAll("{c}", c)));
  return out.map((p) => [roll(), p] as const).sort((a, b) => a[0] - b[0]).slice(0, most).map(([, p]) => p);
}
/** Never proposed, whatever the model says: what destroys, what downloads and runs, what hides another command. */
const DANGER = /(^|[\s;|&(])(rm|dd|mkfs\S*|shred|wipefs|fdisk|parted|chown|chmod|kill|killall|pkill|reboot|shutdown|poweroff|halt|passwd|userdel|iptables|nft|crontab|eval|curl|wget|nc|bash|python\d?|perl|node)([\s;|&)]|$)|sudo|>|<|`|\$\(|&&|;|\|\s*(sh|xargs|tee)|--force|--hard|\bprune\b|docker\s+(rm|rmi|volume|run|cp|kill)\b/i;
const FIRST = new Set("docker df free uptime ps du ss journalctl last nvidia-smi sensors ip ping systemctl git find ls apt cat head tail grep top id date hostname lsblk".split(" "));
export function safeCommand(text: string): string | null {
  const line = text.trim().split("\n")[0]!.replace(/^```\w*|^\$\s*|`/g, "").trim();
  if (!line || line.length > 200 || DANGER.test(line) || /-(delete|exec|execdir|ok|fprint\S*)\b/.test(line)) return null;
  if (!line.split("|").every((part) => FIRST.has(part.trim().split(/\s+/)[0]!) || /^\s*(sort|head|tail|grep|wc|uniq)\b/.test(part))) return null;
  if (/^systemctl/.test(line) && !/^systemctl\s+(--failed|status|list-\w+|is-\w+|show)\b/.test(line)) return null;
  if (/^git/.test(line) && !/^git\s+(status|log|diff|show|branch|remote|blame)\b/.test(line)) return null;
  if (/^apt/.test(line) && !/^apt\s+(list|show|search|policy)\b/.test(line)) return null;
  if (/^docker/.test(line) && !/^docker\s+(ps|logs|stats|inspect|port|top|images|system df|restart|start|stop|exec -it [\w.-]+ sh$)/.test(line)) return null;
  return line;
}

/* ── A sentence, an automation ── */

const WHEN: [string, string, string[]][] = [
  ["container.stopped", "c", ["quand {c} s'arrête", "si {c} tombe", "dès que {c} s'éteint"]],
  ["container.unhealthy", "c", ["quand {c} va mal", "si {c} ne répond plus", "si {c} est malade"]],
  ["container.looping", "c", ["si {c} redémarre en boucle"]],
  ["app.down", "", ["quand un site ne répond plus", "si une application est injoignable"]],
  ["backup.failed", "", ["si la sauvegarde échoue", "quand une sauvegarde rate"]],
  ["network.alert", "", ["quand il y a une attaque", "si quelqu'un tente d'entrer", "à chaque alerte réseau"]],
  ["lab.training_done", "", ["quand un entraînement est fini", "dès qu'un modèle a fini d'apprendre"]],
  ["git.push", "", ["à chaque envoi de code", "quand je pousse du code"]],
  ["docker.updates", "", ["quand des mises à jour sont prêtes"]],
  ["game.joined", "", ["quand quelqu'un rejoint le jeu", "si un ami se connecte au serveur de jeu"]],
];
const DAYS: [string, string[]][] = [["1234567", ["tous les jours", "chaque jour"]], ["12345", ["en semaine", "du lundi au vendredi"]], ["67", ["le week-end"]], ["7", ["le dimanche", "chaque dimanche"]], ["1", ["le lundi"]]];
const WHAT: [string, string, string[]][] = [
  ["notify", "", ["préviens-moi", "envoie-moi un message", "avertis-moi"]],
  ["container", "do=restart, name={c}", ["relance {c}", "redémarre {c}"]],
  ["container", "do=stop, name={c}", ["arrête {c}", "coupe {c}"]],
  ["eco", "do=sleep", ["passe en mode économe", "mets le serveur au repos"]],
  ["backup", "", ["lance une sauvegarde", "sauvegarde tout"]],
  ["capture", "text={title}", ["note-le dans mon coffre", "garde une trace dans mes notes"]],
];
export function rules(containers: string[], most = 360): LabSourcePair[] {
  const roll = dice(43);
  const names = containers.length ? containers : ["web", "base", "photos", "musique"];
  const seen = new Map<string, LabSourcePair>();
  for (let i = 0; i < most * 3 && seen.size < most; i++) {
    const c = pick(names, roll);
    const [action, params, does] = pick(WHAT, roll);
    let when: string;
    let head: string[];
    if (roll() < 0.35) {
      const [days, said] = pick(DAYS, roll);
      const [h, m] = [Math.floor(roll() * 24), pick([0, 0, 0, 15, 30, 45], roll)];
      when = `${pick(said, roll)} à ${h} h${m ? ` ${m}` : ""}`;
      head = ["Quand : schedule", `Heure : ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`, `Jours : ${days}`];
    } else {
      const [type, one, said] = pick(WHEN, roll);
      when = pick(said, roll).replaceAll("{c}", c);
      head = [`Quand : ${type}`, ...(one ? [`Contient : ${c}`] : [])];
    }
    const other = pick(names, roll);
    const target = params.includes("{c}") && !when.includes(c) ? other : c;
    const act = pick(does, roll).replaceAll("{c}", target);
    const prompt = roll() < 0.6 ? `${when}, ${act}` : `${act} ${when}`;
    const answer = [...head, `Action : ${action}`, ...(params ? [`Avec : ${params.replaceAll("{c}", target)}`] : [])].join("\n");
    seen.set(prompt, pair(prompt, answer));
  }
  return [...seen.values()];
}

/* ── A till receipt, its date, its total ── */

const SHOPS = ["BOULANGERIE DU PONT", "SUPER DU COIN", "PHARMACIE CENTRALE", "GARAGE DES LILAS", "LIBRAIRIE L'ENCRIER", "PIZZERIA NAPOLI", "STATION DU PORT", "MARCHE FRAIS", "BRICO MAISON", "CAFE DE LA GARE", "OPTIQUE CLAIRE", "FLEURS ET JARDIN", "CINEMA LE STAR", "TABAC PRESSE", "CORDONNERIE EXPRESS", "ELECTRO SERVICE"];
const GOODS = ["BAGUETTE", "CAFE", "LAIT 1L", "PATES 500G", "POMMES", "LIVRE POCHE", "PILES AA", "SAVON", "MENU MIDI", "SANS PLOMB", "VIS 4X40", "THE VERT", "FROMAGE", "PLACE ADULTE", "TIMBRES", "CHARGEUR"];
export function receipts(most = 320): LabSourcePair[] {
  const roll = dice(47);
  const money = (c: number, comma: boolean) => `${Math.floor(c / 100)}${comma ? "," : "."}${String(c % 100).padStart(2, "0")}`;
  return Array.from({ length: most }, () => {
    const shop = pick(SHOPS, roll);
    const comma = roll() < 0.7;
    const [d, m, y] = [1 + Math.floor(roll() * 28), 1 + Math.floor(roll() * 12), 2024 + Math.floor(roll() * 4)];
    const two = (n: number) => String(n).padStart(2, "0");
    const date = pick([`${two(d)}/${two(m)}/${y}`, `${two(d)}-${two(m)}-${y % 100}`, `${two(d)}.${two(m)}.${y}`, `LE ${two(d)}/${two(m)}/${y % 100}`], roll);
    const lines = Array.from({ length: 1 + Math.floor(roll() * 5) }, () => [pick(GOODS, roll), 80 + Math.floor(roll() * 2600)] as const);
    const total = lines.reduce((s, l) => s + l[1], 0);
    const given = Math.ceil(total / 500) * 500;
    const body = [
      shop,
      ...(roll() < 0.6 ? [`${1 + Math.floor(roll() * 90)} RUE ${pick(["DES ACACIAS", "DU MOULIN", "VICTOR HUGO", "DE LA PAIX"], roll)}`] : []),
      `${roll() < 0.5 ? "TICKET " + Math.floor(roll() * 9000) + "  " : ""}${date} ${two(8 + Math.floor(roll() * 12))}:${two(Math.floor(roll() * 60))}`,
      ...lines.map(([n, c]) => `${n}  ${money(c, comma)}`),
      ...(roll() < 0.4 ? [`SOUS-TOTAL HT ${money(Math.round(total / 1.1), comma)}`, `TVA 10% ${money(total - Math.round(total / 1.1), comma)}`] : []),
      `${pick(["TOTAL", "TOTAL TTC", "A PAYER", "NET A PAYER", "MONTANT DU"], roll)} ${money(total, comma)}${roll() < 0.5 ? " EUR" : ""}`,
      ...(roll() < 0.35 ? [`ESPECES ${money(given, comma)}`, `RENDU ${money(given - total, comma)}`] : ["CB ************"]),
      ...(roll() < 0.5 ? ["MERCI DE VOTRE VISITE"] : []),
    ].join("\n");
    return pair(body, `Magasin : ${shop}\nDate : ${y}-${two(m)}-${two(d)}\nMontant : ${money(total, true)} €`);
  });
}
export function readReceipt(text: string): string {
  const d = /(\d{2})[/.-](\d{2})[/.-](\d{4}|\d{2})\b/.exec(text);
  const t = [...text.matchAll(/^(?!.*(?:SOUS|HT\b)).*(?:TOTAL|PAYER|MONTANT|NET)\D*(\d+)[.,](\d{2})/gim)].at(-1);
  const shop = text.trim().split("\n")[0]!.trim();
  return `Magasin : ${shop}\nDate : ${d ? `${d[3]!.length === 2 ? `20${d[3]}` : d[3]}-${d[2]}-${d[1]}` : "?"}\nMontant : ${t ? `${t[1]},${t[2]} €` : "?"}`;
}

/* ── English with the mistakes a French speaker makes ── */

const SLIPS: [RegExp, string | ((...m: string[]) => string)][] = [
  [/\b([Hh]e|[Ss]he|[Ii]t) (\w{3,}[^s\W])s\b/, "$1 $2"],
  [/\b(is|are|was|were) (\w+)ing\b/, (_m, _b, v) => `${v}`],
  [/\ban? (\w+)/, "$1"],
  [/\bsince\b/, "for"],
  [/\bfor (\d+|two|three|four|five|ten|many) (years|months|days|hours|weeks)\b/, "since $1 $2"],
  [/\bmany\b/, "much"],
  [/\bmuch\b/, "many"],
  [/\bdoesn't\b/, "don't"],
  [/\bdidn't (\w+)\b/, (_m, v) => `didn't ${v}ed`],
  [/\b(agree|agreed) with\b/, "am $1 with"],
  [/\binterested in\b/, "interested by"],
  [/\bdepends on\b/, "depends of"],
  [/\bto (\w+) to\b/, "to $1 at"],
  [/\bthe (\w+)'s (\w+)\b/, "the $2 of the $1"],
  [/\b(old|new|small|big|good|bad|long|difficult) (\w{4,})\b/, "$2 $1"],
  [/\bhas (\w+ed)\b/, "have $1"],
  [/\binformation\b/, "informations"],
  [/\badvice\b/, "advices"],
  [/\bthere are\b/i, "there is"],
  [/\bhave to\b/, "must to"],
];
export function english(sentences: string[], most = 500): LabSourcePair[] {
  const roll = dice(53);
  const out = new Map<string, LabSourcePair>();
  for (const s of sentences) {
    if (s.length < 15 || s.length > 160 || !/^[A-Z“"']/.test(s)) continue;
    const able = SLIPS.filter(([re]) => re.test(s));
    // One in six is already right: it must also learn to leave a sentence alone.
    if (!able.length || roll() < 0.16) {
      if (roll() < 0.25) out.set(s, pair(s, s));
      continue;
    }
    let bad = s;
    for (let i = 0; i < (roll() < 0.3 ? 2 : 1); i++) {
      const [re, to] = pick(able, roll);
      bad = bad.replace(re, to as string);
    }
    if (bad !== s) out.set(bad, pair(bad, s));
    if (out.size >= most) break;
  }
  return [...out.values()];
}

/* ── Simple rules, on the same exam ── */

const WORRY = /échec|échou|erreur|error|fail|plein|full|down|ne répond|injoignable|attaque|alerte|critical|denied|refus|unhealthy|malade|boucle|perdu/i;
export const RULE: Partial<Record<LabJobId, (prompt: string) => string>> = {
  alert: (p) => (WORRY.test(p) ? "important" : "normal"),
  receipt: readReceipt,
  // A text left as it is: what a corrector must beat.
  english: (p) => p,
  mail: (p) => (/examen|convocation|cctl|rattrapage|soutenance/i.test(p) ? "important" : /rendre|remise|dépôt|deadline|avant le|à faire/i.test(p) ? "à faire" : /ajouté|correction|prosit|cours|document/i.test(p) ? "à lire" : "pour information"),
  name: (p) => (p.split("\n").find((l) => l.trim()) ?? "").replace(/^[#>*\-\s]+/, "").slice(0, 80),
  command: (p) => {
    const words = p.toLowerCase();
    const c = /(?:redémarre|relance|repartir)\D*?\b([a-z0-9][\w.-]{2,})$/.exec(words)?.[1];
    if (c) return `docker restart ${c}`;
    return /disque|place|espace/.test(words) ? "df -h" : /mémoire|ram/.test(words) ? "free -h" : /conteneur|tourne/.test(words) ? "docker ps" : /port/.test(words) ? "ss -tlnp" : "uptime";
  },
};

import type { Held, Pose } from "../people";

/**
 * The words of each ready-made idea: its name, what it does in one sentence, what it is given, what
 * comes out before and after, and what is worth knowing first, including when something simpler wins.
 */
type Told = readonly [name: string, what: string, give: string, before: string, after: string, truth: string];
export interface Idea {
  pose: Pose;
  hold: Held | null;
  fr: Told;
  en: Told;
}

export const IDEAS: Record<string, Idea> = {
  commit: {
    pose: "write",
    hold: "quill",
    fr: ["Messages de commit à ta façon", "Lit ce qui a changé et propose un message dans ton style.", "src/panier.ts +18 -4\n+ if (!stock) return 0\n+ test : panier vide", "This commit updates the file src/panier.ts and adds new functionality.", "corrige le total quand le stock est vide", "Les commits signés par un assistant sont laissés de côté : il apprend de toi. Avec moins de cent messages, il prend ton style, pas ta précision."],
    en: ["Commit messages your way", "Reads what changed and suggests a message in your style.", "src/panier.ts +18 -4\n+ if (!stock) return 0\n+ test : panier vide", "This commit updates the file src/panier.ts and adds new functionality.", "corrige le total quand le stock est vide", "Commits signed by an assistant are left out: it learns from you. With under a hundred messages it picks up your style, not your precision."],
  },
  capture: {
    pose: "walk",
    hold: "paper",
    fr: ["Ranger les notes prises à la volée", "Donne un titre, un dossier et des tags à une capture.", "penser à regarder les index de la base, la page des notes met deux secondes", "Bien sûr, voici quelques conseils pour optimiser votre base de données.", "Titre : Lenteur de la page des notes\nDossier : Dev\nTags : base, performance", "Pour le dossier seul, le petit modèle « Quel dossier » répond en un instant et se trompe moins souvent. Celui-ci vaut pour le titre et les tags."],
    en: ["File notes taken on the fly", "Gives a title, a folder and tags to a capture.", "penser à regarder les index de la base, la page des notes met deux secondes", "Of course, here is some advice to optimise your database.", "Titre : Lenteur de la page des notes\nDossier : Dev\nTags : base, performance", "For the folder alone, the small model “Which folder” answers at once and is wrong less often. This one is for the title and the tags."],
  },
  command: {
    pose: "teach",
    hold: "lantern",
    fr: ["Parler au serveur en français", "Une demande devient la commande à copier, avec les vrais noms de tes conteneurs.", "montre ce que dit nocturne en direct", "Pour afficher ce que dit nocturne, vous pouvez utiliser la commande suivante", "docker logs --tail 50 --follow nocturne", "Un bon premier entraînement : court, et la différence se voit tout de suite. Il ne connaît que les demandes de ce genre ; relis toujours avant de lancer."],
    en: ["Speak to the server in French", "A request becomes the command to copy, with the real names of your containers.", "montre ce que dit nocturne en direct", "To display what nocturne says, you can use the following command", "docker logs --tail 50 --follow nocturne", "A good first training: short, and the difference shows at once. It only knows requests of this kind; always read before running."],
  },
  rule: {
    pose: "teach",
    hold: "tablet",
    fr: ["Une phrase, une automatisation", "Transforme une phrase en cases à remplir pour les Automatisations.", "quand photos s'arrête, préviens-moi", "Vous pouvez configurer une alerte dans votre outil de surveillance.", "Quand : container.stopped\nContient : photos\nAction : notify", "Appris sur des phrases fabriquées : une tournure très différente peut le perdre. Tu relis les cases avant d'enregistrer."],
    en: ["One sentence, one automation", "Turns a sentence into the boxes to fill in for Automations.", "quand photos s'arrête, préviens-moi", "You can set up an alert in your monitoring tool.", "Quand : container.stopped\nContient : photos\nAction : notify", "Learned on made-up sentences: a very different wording may lose it. You read the boxes over before saving."],
  },
  cards: {
    pose: "teach",
    hold: "book",
    fr: ["Répondre court, comme tes fiches", "Prend ta façon de répondre : quelques mots, sans introduction.", "Complexité d'une recherche dans un arbre équilibré ?", "La complexité d'une recherche dépend de plusieurs facteurs. Tout d'abord, il convient de", "O(log n)", "Il apprend une manière de répondre, pas ton cours. Pour retrouver un fait, la recherche dans tes notes est plus sûre : elle montre où c'est écrit."],
    en: ["Answer short, like your cards", "Takes your way of answering: a few words, no introduction.", "Complexité d'une recherche dans un arbre équilibré ?", "The complexity of a search depends on several factors. First of all, it should be", "O(log n)", "It learns a way of answering, not your course. To find a fact, searching your notes is safer: it shows where it is written."],
  },
  sheet: {
    pose: "write",
    hold: "paper",
    fr: ["Des fiches à partir d'un passage", "Lit un passage de cours et en tire une à trois fiches.", "Une clé étrangère relie une ligne à la clé primaire d'une autre table. Elle interdit de pointer vers une ligne absente.", "Voici un résumé du passage : le texte parle des bases de données.", "Q : À quoi sert une clé étrangère ?\nR : À relier une ligne à la clé primaire d'une autre table", "C'est l'un des plus difficiles : il faut comprendre, pas seulement copier un style. Un grand modèle fait mieux ; celui-ci a pour lui de rester chez toi."],
    en: ["Cards from a passage", "Reads a passage of a course and draws one to three cards from it.", "Une clé étrangère relie une ligne à la clé primaire d'une autre table. Elle interdit de pointer vers une ligne absente.", "Here is a summary of the passage: the text is about databases.", "Q : À quoi sert une clé étrangère ?\nR : À relier une ligne à la clé primaire d'une autre table", "One of the hardest: it must understand, not only copy a style. A large model does better; this one has the merit of staying at home."],
  },
  quiz: {
    pose: "teach",
    hold: "tablet",
    fr: ["Des questions de quiz", "Écrit une question sur un passage, avec la bonne réponse et pourquoi.", "Le tri fusion coupe le tableau en deux, trie chaque moitié, puis les réunit.", "Le tri fusion est un algorithme de tri très connu et très utilisé.", "Que fait le tri fusion après avoir trié les moitiés ?\nBonne réponse : il les réunit\nPourquoi : deux listes triées se fusionnent en un seul passage", "Vérifie la réponse avant de réviser avec : un petit modèle peut écrire une question juste et une réponse fausse."],
    en: ["Quiz questions", "Writes a question on a passage, with the right answer and why.", "Le tri fusion coupe le tableau en deux, trie chaque moitié, puis les réunit.", "Merge sort is a very well-known and widely used sorting algorithm.", "Que fait le tri fusion après avoir trié les moitiés ?\nBonne réponse : il les réunit\nPourquoi : deux listes triées se fusionnent en un seul passage", "Check the answer before studying with it: a small model can write a right question and a wrong answer."],
  },
  english: {
    pose: "write",
    hold: "quill",
    fr: ["Corriger ton anglais", "Rend la phrase corrigée, et rien d'autre.", "I am agree with this change since two weeks", "Your sentence has several issues. Let me explain them one by one.", "I have agreed with this change for two weeks", "Il connaît les fautes classiques des francophones. Pour un texte long ou nuancé, un grand modèle reste meilleur."],
    en: ["Correct your English", "Gives back the corrected sentence, and nothing else.", "I am agree with this change since two weeks", "Your sentence has several issues. Let me explain them one by one.", "I have agreed with this change for two weeks", "It knows the classic mistakes of French speakers. For a long or subtle text, a large model remains better."],
  },
  receipt: {
    pose: "walk",
    hold: "sack",
    fr: ["Lire un ticket de caisse", "Sort le magasin, la date et le montant du texte d'un ticket.", "SUPERETTE DU P0NT\n14/03/2026 18:22\nPAIN 1,10\nTOTAL TTC 23,45 EUR", "Il s'agit d'un ticket de caisse d'un magasin.", "Magasin : Supérette du Pont\nDate : 14/03/2026\nMontant : 23,45 €", "Le plus petit modèle suffit. Une règle écrite à la main lit déjà bien les tickets propres : il ne vaut le coup que pour les tickets mal lus."],
    en: ["Read a receipt", "Takes the shop, the date and the amount out of the text of a receipt.", "SUPERETTE DU P0NT\n14/03/2026 18:22\nPAIN 1,10\nTOTAL TTC 23,45 EUR", "This is a receipt from a shop.", "Magasin : Supérette du Pont\nDate : 14/03/2026\nMontant : 23,45 €", "The smallest model is enough. A handwritten rule already reads clean receipts well: it is only worth it for badly read ones."],
  },
  name: {
    pose: "write",
    hold: "paper",
    fr: ["Donner un titre", "Trouve un titre court et clair, à ta façon.", "On a revu la répartition des tâches et décidé de garder la base actuelle jusqu'à la démo.", "Titre : Réunion importante sur la répartition des tâches et la base de données actuelle", "Répartition et choix de la base", "Le goût se juge mal par un examen : la note sera basse même quand les titres te plaisent. Regarde le duel plutôt que le chiffre."],
    en: ["Give a title", "Finds a short and clear title, your way.", "On a revu la répartition des tâches et décidé de garder la base actuelle jusqu'à la démo.", "Title: Important meeting about the sharing of tasks and the current database", "Répartition et choix de la base", "Taste is hard to mark: the score will be low even when you like the titles. Look at the duel rather than the figure."],
  },
  review: {
    pose: "seek",
    hold: "lantern",
    fr: ["Expliquer une correction de code", "Dit en une phrase ce qu'un changement C++ ou C# répare.", "joueur.cpp +2 -1\n- delete arme;\n+ if (arme) { delete arme; arme = nullptr; }", "Ce code supprime l'objet arme.", "évite de libérer deux fois l'arme du joueur", "Il décrit, il ne trouve pas les bugs. Il faut une quarantaine de corrections signées de ta main pour commencer."],
    en: ["Explain a code fix", "Says in one sentence what a C++ or C# change repairs.", "joueur.cpp +2 -1\n- delete arme;\n+ if (arme) { delete arme; arme = nullptr; }", "This code deletes the weapon object.", "évite de libérer deux fois l'arme du joueur", "It describes, it does not find bugs. It takes about forty fixes signed by you to begin."],
  },
  reply: {
    pose: "sit",
    hold: "quill",
    fr: ["Des brouillons dans ton style", "Prépare une réponse comme tu l'aurais écrite.", "Es-tu disponible jeudi pour revoir le planning ?", "Cher Monsieur, Je vous remercie pour votre message et je reviens vers vous", "Oui, jeudi matin me va. Je t'apporte le planning à jour.", "Personne n'a noté tes réponses : il faut en écrire une soixantaine. Le cahier d'exemples et un plus grand modèle peuvent t'aider à démarrer."],
    en: ["Drafts in your style", "Prepares a reply the way you would have written it.", "Es-tu disponible jeudi pour revoir le planning ?", "Dear Sir, Thank you for your message, I will get back to you", "Oui, jeudi matin me va. Je t'apporte le planning à jour.", "Nobody wrote your replies down: about sixty are needed. The example book and a larger model can help you start."],
  },
  "spending-sort": {
    pose: "walk",
    hold: "sack",
    fr: ["Ranger les dépenses", "Propose la catégorie d'une dépense que tes règles ne connaissent pas.", "CB BOULANGERIE DU PONT | -4,20 €", "à ranger à la main", "Alimentation, sûr à 91 %", "Tes règles passent toujours avant lui. Il ne sert que pour les libellés nouveaux."],
    en: ["Sort expenses", "Suggests the category of an expense your rules do not know.", "CB BOULANGERIE DU PONT | -4,20 €", "to be sorted by hand", "Alimentation, 91 % sure", "Your rules always come first. It only serves for new labels."],
  },
  "mail-sort": {
    pose: "walk",
    hold: "basket",
    fr: ["Trier les messages", "Dit si un message est important, à faire, à lire ou pour information.", "Rendu du projet repoussé à vendredi", "tout arrive au même niveau", "à faire, sûr à 88 %", "Il apprend de ce que chaque message est devenu dans Nocturne. Corrige-le quelques jours et il prendra tes priorités."],
    en: ["Sort messages", "Says whether a message is important, to do, to read or for information.", "Rendu du projet repoussé à vendredi", "everything arrives at the same level", "à faire, 88 % sure", "It learns from what each message became in Nocturne. Correct it for a few days and it will take on your priorities."],
  },
  "alert-sort": {
    pose: "seek",
    hold: "lantern",
    fr: ["Trier les alertes", "Dit si un message du serveur mérite de te déranger.", "Certificat renouvelé pour un domaine", "une notification de plus", "normal, sûr à 97 %", "Au départ, la règle « avertissement ou erreur » fait aussi bien, et l'examen le dira. Il devient utile quand tu as corrigé ce qui compte pour toi."],
    en: ["Sort alerts", "Says whether a message of the server deserves to disturb you.", "Certificat renouvelé pour un domaine", "one more notification", "normal, 97 % sure", "At first the rule “warning or error” does as well, and the exam will say so. It becomes useful once you have corrected what matters to you."],
  },
  "file-sort": {
    pose: "push",
    hold: "crate",
    fr: ["Ranger les fichiers de cours", "Devine le module d'un fichier à partir de son nom.", "TD3 lois discrètes corrigé", "dans Divers", "Probabilités, sûr à 74 %", "Un nom comme « Annexe 2 » ne dit rien à personne : attends-toi à une réponse sur deux ou trois, avec le doute affiché."],
    en: ["File course documents", "Guesses the module of a file from its name.", "TD3 lois discrètes corrigé", "in Divers", "Probabilités, 74 % sure", "A name like “Annexe 2” tells nobody anything: expect one right answer in two or three, with the doubt shown."],
  },
  "folder-sort": {
    pose: "push",
    hold: "basket",
    fr: ["Quel dossier pour cette note", "Lit le début d'une note et propose le dossier du coffre.", "Journal de la migration de la base, étapes et retours", "à la racine", "Logs_Dev, sûr à 93 %", "Il ne propose que des dossiers qui existent déjà et contiennent au moins trois notes."],
    en: ["Which folder for this note", "Reads the start of a note and suggests the folder of the vault.", "Journal de la migration de la base, étapes et retours", "at the root", "Logs_Dev, 93 % sure", "It only suggests folders that already exist and hold at least three notes."],
  },
  "notes-search": {
    pose: "seek",
    hold: "lantern",
    fr: ["Chercher dans tes notes par le sens", "Retrouve une note même quand tu n'as plus les bons mots, et montre d'où vient la réponse.", "comment j'avais réglé le problème de port déjà pris ?", "rien, si le mot exact n'est pas dans la note", "Trois notes, la phrase utile, et une réponse qui cite sa source", "Il apprend le vocabulaire de tes notes à toi, en quelques secondes. Il ne connaît rien d'autre, et le dit."],
    en: ["Search your notes by meaning", "Finds a note even when you lost the right words, and shows where the answer comes from.", "comment j'avais réglé le problème de port déjà pris ?", "nothing, if the exact word is not in the note", "Three notes, the useful sentence, and an answer that quotes its source", "It learns the vocabulary of your own notes, in seconds. It knows nothing else, and says so."],
  },
  "log-odd": {
    pose: "seek",
    hold: "book",
    fr: ["Repérer la ligne jamais vue", "Lit les journaux d'un conteneur, retient ses habitudes et signale ce qui n'y ressemble pas.", "Quatre mille lignes de journal", "personne ne les lit", "03 h 12, une ligne d'un genre nouveau : database disk image is malformed", "Chercher « error » en rate beaucoup et crie pour rien. Après une mise à jour du programme, réapprends : ses phrases changent."],
    en: ["Spot the line never seen", "Reads the logs of a container, remembers its habits and points at what is unlike them.", "Four thousand log lines", "nobody reads them", "3:12, a line of a new kind: database disk image is malformed", "Searching for “error” misses many and cries for nothing. After the program is updated, learn again: its sentences change."],
  },
  "machine-odd": {
    pose: "seek",
    hold: "tablet",
    fr: ["Sentir que la machine va mal", "Connaît les accords habituels entre processeur, mémoire, carte et températures, et repère les faux.", "Processeur au repos, température qui monte", "aucune alerte : 75 °C reste sous la limite", "Étrange : 75 °C, 52 °C d'habitude quand il travaille aussi peu", "Il faut au moins une journée de relevés, mieux une semaine : sans nuit ni week-end, il s'étonne de tout."],
    en: ["Feel that the machine is unwell", "Knows the usual harmony between processor, memory, card and temperatures, and spots the false notes.", "Processor idle, temperature rising", "no alert: 75 °C is still under the limit", "Strange: 75 °C, usually 52 °C when it works so little", "It needs at least a day of readings, better a week: without nights or weekends everything surprises it."],
  },
  "portal-odd": {
    pose: "run",
    hold: "lantern",
    fr: ["Voir un service ralentir avant la panne", "Apprend le temps de réponse habituel de chaque service et prévient quand il s'en éloigne.", "Un service répond en 240 ms", "en ligne, tout va bien", "Étrange : 240 ms, 18 ms d'habitude pour celui-là", "Un seuil unique ne marche pas : 240 ms est normal pour l'un, inquiétant pour l'autre. C'est tout l'intérêt."],
    en: ["See a service slow down before it fails", "Learns the usual answer time of each service and tells you when it drifts.", "A service answers in 240 ms", "online, all is well", "Strange: 240 ms, usually 18 ms for this one", "One single threshold does not work: 240 ms is normal for one, worrying for another. That is the whole point."],
  },
  "disk-full": {
    pose: "push",
    hold: "crate",
    fr: ["Le jour où le disque sera plein", "Prolonge le remplissage d'un disque et donne une date.", "Six semaines de relevés d'un disque", "une alerte à 90 %, trop tard", "Limite atteinte vers le 12 mars, entre le 4 et le 25", "Une ligne droite fait souvent aussi bien, et sera choisie d'elle-même dans ce cas. Un gros téléchargement change tout."],
    en: ["The day the disk will be full", "Extends the filling of a disk and gives a date.", "Six weeks of readings of a disk", "an alert at 90 %, too late", "Limit reached around 12 March, between the 4th and the 25th", "A straight line often does as well, and will then be chosen by itself. One big download changes everything."],
  },
  "container-memory": {
    pose: "hot",
    hold: null,
    fr: ["Un conteneur qui grossit", "Suit la mémoire d'un conteneur et annonce où elle va.", "Deux jours de mémoire d'un conteneur", "le conteneur est tué une nuit", "+38 Mo par jour, 1,2 Go dans une semaine", "Il voit une fuite lente, pas une explosion soudaine. Pour elle, c'est la surveillance de la machine."],
    en: ["A container that grows", "Follows the memory of a container and says where it is going.", "Two days of memory of a container", "the container is killed one night", "+38 MB a day, 1.2 GB in a week", "It sees a slow leak, not a sudden burst. For that, take the watch over the machine."],
  },
  "memory-ahead": {
    pose: "think",
    hold: "tablet",
    fr: ["La mémoire de demain", "Prévoit la mémoire du serveur heure par heure.", "Trois jours de mémoire", "on regarde quand ça coince", "Pic à 82 % demain vers 21 h", "Utile avant de lancer un gros travail. Les jours exceptionnels ne se prévoient pas."],
    en: ["Tomorrow's memory", "Forecasts the memory of the server hour by hour.", "Three days of memory", "you look once it is stuck", "Peak at 82 % tomorrow around 9 pm", "Useful before starting a big job. Exceptional days cannot be forecast."],
  },
  "heat-ahead": {
    pose: "hot",
    hold: null,
    fr: ["La chaleur de demain", "Prévoit la température du processeur ou de la carte.", "Trois jours de température", "le ventilateur te réveille", "71 °C au plus cette nuit : un entraînement passe", "Il connaît les habitudes de la machine, pas la météo. Une pièce plus chaude décale tout."],
    en: ["Tomorrow's heat", "Forecasts the temperature of the processor or the card.", "Three days of temperature", "the fan wakes you up", "71 °C at most tonight: a training fits", "It knows the habits of the machine, not the weather. A warmer room shifts everything."],
  },
  "spending-ahead": {
    pose: "think",
    hold: "sack",
    fr: ["Les dépenses des semaines à venir", "Prolonge tes semaines de dépenses, avec une fourchette.", "Trois mois de dépenses", "on découvre le total à la fin", "Entre 85 et 140 € la semaine prochaine", "Il faut une douzaine de semaines. La moyenne fait souvent aussi bien : si c'est le cas, c'est elle qui sera montrée."],
    en: ["Spending in the weeks to come", "Extends your weeks of spending, with a range.", "Three months of spending", "you find the total at the end", "Between 85 and 140 € next week", "It takes a dozen weeks. The average often does as well: if so, it is the one shown."],
  },
  "spending-odd": {
    pose: "seek",
    hold: "sack",
    fr: ["La dépense qui étonne", "Connaît tes montants habituels par catégorie et signale celui qui en sort.", "Abonnement | -89,00 €", "vu à la fin du mois, ou jamais", "Étrange : 89 €, 12 € d'habitude dans cette catégorie", "Un gros achat voulu sera signalé aussi. Il ne juge pas, il montre."],
    en: ["The surprising expense", "Knows your usual amounts by category and points at the one that stands out.", "Abonnement | -89,00 €", "seen at the end of the month, or never", "Strange: 89 €, usually 12 € in this category", "A big purchase you wanted will be shown too. It does not judge, it shows."],
  },
  "task-time": {
    pose: "run",
    hold: "book",
    fr: ["Combien de temps ça prendra", "Estime la durée d'une tâche d'après celles que tu as déjà finies.", "Réviser le chapitre 4", "une heure, comme toujours", "95 minutes, entre 60 et 140", "Il apprend de tes séances de concentration terminées. Sans une trentaine de tâches finies, la durée du milieu fait aussi bien."],
    en: ["How long it will take", "Estimates the time of a task from those you already finished.", "Réviser le chapitre 4", "one hour, as always", "95 minutes, between 60 and 140", "It learns from your finished focus sessions. Without about thirty finished tasks, the middle duration does as well."],
  },
};
/** Good beginnings, best first: short, enough to learn from, and a result that shows. */
export const FIRST = ["notes-search", "command", "portal-odd", "folder-sort", "machine-odd", "mail-sort", "rule", "alert-sort", "receipt"];

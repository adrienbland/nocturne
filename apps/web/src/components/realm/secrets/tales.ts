/**
 * What is told of each relic: its name, the riddle engraved under an empty outline, its legend once
 * it is found. Kept out of the language files so that it only loads with the reliquary.
 */
export interface Tale {
  name: string;
  /** Empty for a secret relic: nobody says anything of it before. */
  riddle: string;
  legend: string;
}
type Row = [name: string, riddle: string, legend: string];

const TALES: Record<string, { fr: Row; en: Row }> = {
  /* Promises kept */
  seal: {
    fr: ["La Matrice de sceau", "Une parole donnée ne vaut rien tant que la cire est froide.", "Elle a servi une fois, et cette fois compte double. Le premier contrat scellé n'est pas le plus beau, seulement celui sans lequel les autres n'existent pas."],
    en: ["The Seal Matrix", "A word given is worth nothing while the wax is cold.", "It was used once, and that once counts double. The first contract sealed is never the finest, only the one the others could not do without."],
  },
  quill: {
    fr: ["La Plume de corbeau", "Cent signatures, et la main ne tremble plus.", "Le corbeau l'a laissée sur le rebord de la fenêtre au centième contrat. Il l'a reprise deux fois, pour vérifier l'orthographe."],
    en: ["The Raven's Quill", "A hundred signatures, and the hand no longer shakes.", "The raven left it on the windowsill at the hundredth contract. It took it back twice, to check the spelling."],
  },
  pact: {
    fr: ["Le Pacte", "Cinq cents fois oui. Lisez quand même les petites lignes.", "Cinq cents contrats tenus. À ce stade, le parchemin ne vous engage plus : c'est vous qui l'engagez."],
    en: ["The Pact", "Five hundred times yes. Do read the small print.", "Five hundred contracts kept. By now the parchment no longer binds you. You bind it."],
  },
  gauntlet: {
    fr: ["Le Gantelet", "Dix promesses entre un lever et un coucher de lune.", "Forgé pour un seul jour de bataille, il porte dix entailles nettes. Son propriétaire précédent s'est couché tôt, le lendemain."],
    en: ["The Gauntlet", "Ten promises between one moonrise and the next.", "Forged for a single day of battle, it bears ten clean notches. Its last owner went to bed early the day after."],
  },
  sundial: {
    fr: ["Le Cadran solaire", "Dix échéances ont trouvé la porte déjà fermée.", "Il avance d'un jour. Personne n'a jamais su le régler, et ceux qui l'ont possédé ont cessé d'essayer."],
    en: ["The Sundial", "Ten deadlines came and found the door already shut.", "It runs a day ahead. Nobody ever managed to set it right, and those who owned it stopped trying."],
  },
  chain: {
    fr: ["Les Sept Maillons", "La même chose, sept jours de suite. Le septième tient les six autres.", "Une habitude n'est d'abord qu'un maillon qu'on porte à la main. Au septième, c'est elle qui vous tient."],
    en: ["The Seven Links", "The same thing, seven days in a row. The seventh holds the other six.", "A habit begins as a single link carried in the hand. By the seventh, it is the habit that carries you."],
  },
  rosary: {
    fr: ["Le Chapelet d'os", "Trente grains, trente soirs, une seule habitude.", "On ne demande pas de quel os. On demande seulement si l'on a compté le grain du jour, et la réponse est oui, trente fois."],
    en: ["The Bone Rosary", "Thirty beads, thirty evenings, a single habit.", "One does not ask which bone. One asks whether today's bead was told, and the answer was yes, thirty times."],
  },
  chalice: {
    fr: ["Le Calice", "Il se remplit d'une goutte par jour, et se vide en une nuit sans rien.", "Sept jours d'affilée l'ont rempli. Ce n'est pas du vin. Ce n'est pas ce que vous croyez non plus : c'est du temps bien tenu."],
    en: ["The Chalice", "It fills by a drop a day, and empties in one idle night.", "Seven days in a row filled it. It is not wine. It is not what you think either. It is time, properly held."],
  },
  candelabra: {
    fr: ["Le Chandelier", "Trente jours sans laisser mourir la flamme.", "Trois bougies, dix jours chacune. La cire a coulé sur trente pages de calendrier et personne n'a songé à souffler."],
    en: ["The Candelabra", "Thirty days without letting the flame die.", "Three candles, ten days each. The wax ran over thirty pages of the calendar and nobody thought to blow."],
  },
  monstrance: {
    fr: ["L'Ostensoir noir", "Cent jours. L'éclipse elle-même ne dure que quelques minutes.", "On l'expose aux sceptiques. Il ne prouve rien, sauf qu'on peut se lever cent matins de suite et recommencer, ce qui est plus rare qu'un miracle."],
    en: ["The Black Monstrance", "A hundred days. The eclipse itself lasts but minutes.", "It is shown to sceptics. It proves nothing, except that one can rise a hundred mornings running and begin again, which is rarer than a miracle."],
  },
  /* Bosses */
  "broken-crown": {
    fr: ["La Couronne brisée", "Quelque chose de grand doit tomber pour la première fois.", "Elle appartenait à votre premier boss. La pointe manquante est restée dans le mur. On ne l'a pas réclamée."],
    en: ["The Broken Crown", "Something large must fall for the first time.", "It belonged to your first boss. The missing point is still in the wall. No one has come to claim it."],
  },
  "dragon-scale": {
    fr: ["L'Écaille de dragon", "Cinq fois le sol a tremblé, cinq fois il s'est tu.", "Encore tiède. Les savants disent qu'une écaille se détache quand le dragon mue ; celle-ci s'est détachée quand il a perdu."],
    en: ["The Dragon's Scale", "Five times the ground shook, five times it fell silent.", "Still warm. Scholars say a scale drops when the dragon moults. This one dropped when it lost."],
  },
  "war-horn": {
    fr: ["L'Olifant", "Quinze bêtes à terre. La seizième l'entendra venir de loin.", "On n'y souffle qu'une fois. Il n'a jamais servi à appeler à l'aide, ce qui explique le bon état de l'embouchure."],
    en: ["The War Horn", "Fifteen beasts down. The sixteenth will hear it from afar.", "It is only ever blown once. It was never used to call for help, which explains the fine state of the mouthpiece."],
  },
  /* Time */
  hourglass: {
    fr: ["Le Sablier", "Dix heures d'attention, versées grain à grain.", "Son sable est rouge parce qu'il a été compté. Retourné, il ne rend pas le temps ; il montre seulement qu'il a été bien dépensé."],
    en: ["The Hourglass", "Ten hours of attention, poured grain by grain.", "Its sand is red because it was counted. Turned over, it does not give time back. It only shows that it was well spent."],
  },
  vanitas: {
    fr: ["La Vanité", "Cinquante heures de silence, une bougie posée sur ce qui reste.", "Les peintres mettaient un crâne près des livres pour rappeler que tout finit. Celui-ci tient la chandelle, et demande où vous en étiez."],
    en: ["The Vanitas", "Fifty hours of silence, and a candle set on what remains.", "Painters set a skull beside the books to recall that all things end. This one holds the candle, and asks which page you were on."],
  },
  lantern: {
    fr: ["La Lanterne sourde", "Elle n'éclaire que ceux qui veillent entre minuit et quatre heures.", "Dix fois, à une heure où les gens raisonnables dorment, quelque chose a été fait. La lanterne n'a rien dit. C'est tout son métier."],
    en: ["The Dark Lantern", "It lights only those awake between midnight and four.", "Ten times, at an hour when sensible people sleep, something was done. The lantern said nothing. That is its whole trade."],
  },
  weathercock: {
    fr: ["Le Coq de girouette", "Cinq fois debout avant lui, et il l'a mal pris.", "Cinq aubes l'ont trouvé déjà réveillé par quelqu'un d'autre. Depuis, il montre l'est avec une certaine raideur."],
    en: ["The Weathercock", "Five times up before him, and he took it badly.", "Five dawns found him already woken by someone else. He has pointed east rather stiffly ever since."],
  },
  astrolabe: {
    fr: ["L'Astrolabe", "Travaillez sous ses huit visages : elle finira par retenir le vôtre.", "Huit phases, et sous chacune un peu d'essence gagnée. L'instrument est juste à une nuit près, ce qui suffit pour rentrer chez soi."],
    en: ["The Astrolabe", "Work beneath all eight of her faces and she will learn yours.", "Eight phases, and a little essence earned under each. The instrument is true to within a night, which is enough to find the way home."],
  },
  "stopped-watch": {
    fr: ["La Montre arrêtée", "Une année entière depuis la première nuit.", "Elle s'est arrêtée à minuit moins une, un an après votre arrivée. L'horloger assure qu'elle n'est pas cassée. Elle attend la suite."],
    en: ["The Stopped Watch", "A whole year since the first night.", "It stopped at one minute to midnight, a year after you came. The watchmaker swears it is not broken. It is waiting to see what happens next."],
  },
  scales: {
    fr: ["La Balance", "Quatre forces, et aucune qui pèse trop peu.", "D'un côté un cœur, de l'autre une plume. Vos quatre forces se valent presque : le juge a rangé sa balance et demandé un café."],
    en: ["The Scales", "Four strengths, and not one of them too light.", "A heart on one side, a feather on the other. Your four strengths all but match. The judge put the scales away and asked for coffee."],
  },
  /* Study */
  "raven-skull": {
    fr: ["Le Crâne de corbeau", "Cent questions posées à la mémoire. Elle a répondu à presque toutes.", "Il a retenu cent réponses de son vivant et en réclame toujours une de plus. Posé sur un livre, il tourne la page quand personne ne regarde."],
    en: ["The Raven's Skull", "A hundred questions put to memory. It answered nearly all.", "It learnt a hundred answers in its lifetime and still asks for one more. Set on a book, it turns the page when nobody is looking."],
  },
  "clasped-book": {
    fr: ["Le Livre au fermoir", "Mille cartes retournées avant que le fermoir ne cède.", "Mille révisions, et il s'est ouvert tout seul, à la page que vous connaissiez déjà. Les livres fermés à clé ont ce genre d'humour."],
    en: ["The Clasped Book", "A thousand cards turned before the clasp gives way.", "A thousand reviews, and it opened by itself, on the page you already knew. Locked books have that sort of humour."],
  },
  owl: {
    fr: ["La Chouette", "Une semaine d'étude sans manquer un soir.", "Sept soirs de suite elle s'est posée au-dessus du bureau. Elle ne donne pas la réponse. Elle regarde seulement jusqu'à ce que vous la trouviez."],
    en: ["The Owl", "A week of study without missing a night.", "Seven evenings running it settled above the desk. It does not give the answer. It merely stares until you find it."],
  },
  laurel: {
    fr: ["Le Laurier séché", "Dix questions, aucune erreur.", "Un sans-faute, cueilli frais. Une feuille est tombée pendant la cérémonie ; elle prétend que c'était voulu."],
    en: ["The Dried Laurel", "Ten questions, not one mistake.", "A faultless paper, picked fresh. One leaf fell during the ceremony and maintains that it meant to."],
  },
  mask: {
    fr: ["Le Masque", "Dix leçons pour parler avec une autre bouche.", "On change de visage en changeant de langue. Celui-ci a deux moitiés : celle qui comprend, et celle qui fait semblant avec beaucoup d'aplomb."],
    en: ["The Mask", "Ten lessons to speak with another mouth.", "To change language is to change faces. This one has two halves: the one that understands, and the one that nods with great confidence."],
  },
  bell: {
    fr: ["La Cloche fêlée", "Cinquante leçons. Elle sonne faux, mais dans la bonne langue.", "Le fondeur voulait la refondre. On l'a gardée pour son accent."],
    en: ["The Cracked Bell", "Fifty lessons. It rings false, but in the right language.", "The founder wished to melt it down. It was kept for its accent."],
  },
  dagger: {
    fr: ["La Dague", "Soixante-dix mots par minute, et la main sûre.", "Plus rapide que l'œil, et presque aussi précise que la mauvaise foi. Les touches gardent la marque de son passage."],
    en: ["The Dagger", "Seventy words a minute, with a steady hand.", "Quicker than the eye, and almost as accurate as spite. The keys still bear the mark of its passing."],
  },
  metronome: {
    fr: ["Le Métronome", "Une demi-minute sans une seule fausse note.", "Il bat une mesure que rien ne trouble. Un essai presque parfait l'a mis en marche ; on cherche encore comment l'arrêter."],
    en: ["The Metronome", "Half a minute without a single wrong note.", "It keeps a time that nothing disturbs. One all but perfect run set it going. How to stop it is still being looked into."],
  },
  /* The forge */
  hammer: {
    fr: ["Le Marteau", "Tout ce qui dure commence par un premier coup.", "Le premier commit. Le message disait sans doute « test ». Les fondations de bien des cathédrales n'ont pas eu plus de poésie."],
    en: ["The Hammer", "Everything that lasts begins with a first blow.", "The first commit. Its message probably read \"test\". Many a cathedral had foundations no more poetic."],
  },
  anvil: {
    fr: ["L'Enclume", "Cent coups au même endroit.", "Cent commits l'ont creusée au milieu. C'est à ce creux qu'on reconnaît une enclume, et un métier."],
    en: ["The Anvil", "A hundred blows in the same place.", "A hundred commits have worn a hollow in it. That hollow is how one tells an anvil, and a trade."],
  },
  crossbow: {
    fr: ["L'Arbalète", "Cinquante carreaux envoyés au loin. Un carreau ne revient pas.", "Cinquante envois. L'arbalète ne connaît pas le doute : elle connaît la branche principale, et c'est parfois pire."],
    en: ["The Crossbow", "Fifty bolts sent into the distance. A bolt does not come back.", "Fifty pushes. The crossbow knows no doubt. It knows the main branch, which is sometimes worse."],
  },
  horseshoe: {
    fr: ["Le Fer à cheval", "Casser, puis réparer la même chose, dans cet ordre.", "Un clou manquait, la construction est tombée. Le clou est revenu, elle est repassée au vert. Il porte chance à ceux qui lisent les journaux d'erreurs."],
    en: ["The Horseshoe", "Break a thing, then mend the same thing, in that order.", "For want of a nail the build was lost. The nail came back and the build went green. It brings luck to those who read the error log."],
  },
  "stained-glass": {
    fr: ["Le Vitrail", "Cinquante morceaux de verre, posés un par un.", "Cinquante tâches finies, assemblées au plomb. Un carreau reste vide : c'est par là que la prochaine idée entre."],
    en: ["The Stained Glass", "Fifty pieces of glass, set one by one.", "Fifty tasks finished, joined with lead. One pane is left empty. That is where the next idea gets in."],
  },
  "brain-jar": {
    fr: ["Le Cerveau en bocal", "Apprenez à penser à quelque chose qui n'a pas de crâne.", "Il a fini son premier entraînement et demande maintenant si les autres bocaux ont de meilleures notes. Ne pas répondre."],
    en: ["The Brain in a Jar", "Teach thinking to something that has no skull.", "It finished its first training and now asks whether the other jars scored higher. Do not answer."],
  },
  "clockwork-heart": {
    fr: ["Le Cœur mécanique", "Cinq mondes où quelque chose a appris à marcher seul.", "Il bat pour des créatures faites de quelques nombres. Remontez-le une fois par génération et ne vous attachez pas. Trop tard, en général."],
    en: ["The Clockwork Heart", "Five worlds where something has learnt to walk alone.", "It beats for creatures made of a few numbers. Wind it once a generation and do not grow attached. It is usually too late."],
  },
  /* The house */
  "silver-key": {
    fr: ["La Clé d'argent", "Une porte de la maison ne s'ouvre qu'avec deux secrets.", "Elle ouvre le mode administrateur, pour un quart d'heure. Au-delà, la porte se referme d'elle-même : la maison connaît ses habitants."],
    en: ["The Silver Key", "One door of the house opens only to two secrets.", "It opens administrator mode, for a quarter of an hour. After that the door closes by itself. The house knows who lives in it."],
  },
  "honey-pot": {
    fr: ["Le Pot de miel", "Laissez une porte ouverte, et regardez qui se croit invité.", "Quelqu'un est entré par la fausse porte et a goûté. L'étiquette disait pourtant tout."],
    en: ["The Honey Pot", "Leave a door ajar, and see who believes they are invited.", "Someone came in by the false door and had a taste. The label did say everything."],
  },
  spider: {
    fr: ["L'Araignée d'argent", "Cinquante visiteurs dans la toile, et pas un sur la table.", "Elle ne chasse pas. Elle a tissé une fois, et cinquante inconnus ont fait le reste. Elle vous salue comme une collègue."],
    en: ["The Silver Spider", "Fifty visitors in the web, and none at the table.", "It does not hunt. It wove once, and fifty strangers did the rest. It greets you as a colleague."],
  },
  "phoenix-feather": {
    fr: ["La Plume de phénix", "Cinq fois tombé, cinq fois relevé.", "Cinq conteneurs sont revenus de leurs cendres. La plume est encore chaude, et vaguement fière de son code de sortie."],
    en: ["The Phoenix Feather", "Five times fallen, five times raised.", "Five containers came back from their ashes. The feather is still hot, and faintly proud of its exit code."],
  },
  urn: {
    fr: ["L'Urne", "Trente fois, tout ce que vous avez a été mis à l'abri.", "Elle garde trente copies de ce que vous pourriez perdre. On n'y pense jamais, sauf une nuit, et cette nuit-là on n'a pensé qu'à elle."],
    en: ["The Urn", "Thirty times, all that you have was laid somewhere safe.", "It holds thirty copies of what you might lose. One never thinks of it, except one night, and that night one thinks of nothing else."],
  },
  ouroboros: {
    fr: ["L'Ouroboros", "Revenez d'une sauvegarde. Volontairement, de préférence.", "Le serpent s'est mordu la queue et tout est redevenu comme avant. Une sauvegarde jamais restaurée n'est qu'un espoir ; celle-ci est un fait."],
    en: ["The Ouroboros", "Return from a backup. On purpose, preferably.", "The serpent bit its tail and all was as before. A backup never restored is only a hope. This one is a fact."],
  },
  "storm-vial": {
    fr: ["La Fiole d'orage", "Appelez la tempête sur votre propre maison, et restez debout.", "Vous avez coupé quelque chose exprès, pour voir. La maison a tenu. L'orage a été mis en bouteille, à servir frais."],
    en: ["The Storm Vial", "Call the storm upon your own house, and stay standing.", "You broke something on purpose, to see. The house held. The storm was bottled, and is best served cold."],
  },
  "hand-of-glory": {
    fr: ["La Main de gloire", "Une nuit entière où la machine a dormi à votre place.", "Tant que ses cinq doigts brûlent, toute la maison dort : les ventilateurs, les disques, les alertes. Mouchez le pouce au réveil."],
    en: ["The Hand of Glory", "A whole night when the machine slept in your stead.", "While its five fingers burn, the whole house sleeps: fans, disks and alarms. Pinch out the thumb when you wake."],
  },
  "pierced-coin": {
    fr: ["Le Denier percé", "Un mois fini sans qu'aucune enveloppe ne déborde.", "On perçait les pièces pour les porter au cou plutôt que de les dépenser. Le mois s'est achevé, et le compte aussi, dans cet ordre."],
    en: ["The Pierced Coin", "A month that ended with no envelope overdrawn.", "Coins were pierced to be worn rather than spent. The month ran out before the money did, which is the right order."],
  },
  /* Ranks */
  medallion: {
    fr: ["Le Médaillon du veilleur", "Atteignez le cinquième niveau. L'œil s'ouvrira.", "Il cligne une fois l'an, toujours quand on parle d'autre chose. Ceux qui le portent savent se lever à la même heure que leurs promesses."],
    en: ["The Watcher's Medallion", "Reach the fifth level. The eye will open.", "It blinks once a year, always while one is speaking of something else. Those who wear it keep the same hours as their promises."],
  },
  signet: {
    fr: ["La Chevalière", "Douze niveaux, et l'on commence à cacheter vos lettres.", "Elle laisse une lune dans la cire. À partir de là, on ne demande plus votre nom à la porte."],
    en: ["The Signet Ring", "Twelve levels, and your letters begin to be sealed.", "It leaves a moon in the wax. From then on, nobody at the door asks for your name."],
  },
  nightblade: {
    fr: ["La Lame de nuit", "Au vingt-cinquième niveau, l'ombre prend un tranchant.", "Trempée dans une nuit sans lune. Elle ne coupe que ce qui remet au lendemain."],
    en: ["The Night Blade", "At the twenty-fifth level, the shadow takes an edge.", "Quenched in a moonless night. It cuts only what puts things off until tomorrow."],
  },
  crown: {
    fr: ["La Couronne", "Cinquante niveaux. Celle-ci n'a jamais été brisée.", "Elle est plus lourde que prévu et ne tient pas chaud. Personne, l'ayant portée, ne l'a rendue."],
    en: ["The Crown", "Fifty levels. This one was never broken.", "It is heavier than expected and gives no warmth. No one who has worn it has ever given it back."],
  },
  /* Secrets */
  moonstone: {
    fr: ["La Pierre de lune rouge", "", "Vous avez demandé une lune de sang, et la lune, flattée qu'on la prie par écrit, a rougi. Il en est tombé ceci."],
    en: ["The Red Moonstone", "", "You asked for a blood moon, and the moon, flattered to be asked in writing, blushed. This fell from it."],
  },
  fang: {
    fr: ["Le Croc", "", "Le comte l'a perdu en saluant trop bas. Il en a d'autres. Il demande seulement qu'on ne le montre pas à son dentiste."],
    en: ["The Fang", "", "The Count lost it bowing too low. He has others. He only asks that his dentist never hears of it."],
  },
  "chess-knight": {
    fr: ["Le Cavalier cramoisi", "", "Deux cases en avant, une de côté, et il est toujours là où on ne regardait pas. Il a sauté hors de l'échiquier et ne s'en excuse pas."],
    en: ["The Crimson Knight", "", "Two squares forward, one aside, and always where nobody was looking. It leapt off the board and makes no apology."],
  },
  bat: {
    fr: ["La Chauve-souris sous verre", "", "Épinglée en 1897, elle bouge encore l'oreille gauche. L'étiquette donne son nom latin et précise : ne pas appeler."],
    en: ["The Bat under Glass", "", "Pinned in 1897, it still twitches its left ear. The label gives its Latin name and adds: do not call."],
  },
  coffin: {
    fr: ["Le Cercueil de poche", "", "Pour les siestes imprévues. Capitonné, une place, fermeture intérieure. Le premier mouvement rouvre le couvercle."],
    en: ["The Pocket Coffin", "", "For unplanned naps. Padded, seats one, latches from within. The first movement lifts the lid."],
  },
  snuffer: {
    fr: ["L'Éteignoir", "", "Il a éteint la page entière sauf la place que vous regardiez. Les sacristains appellent cela de la concentration."],
    en: ["The Snuffer", "", "It put out the whole page save the spot you were looking at. Sextons call that concentration."],
  },
  "hand-mirror": {
    fr: ["Le Miroir sans reflet", "", "Il montre fidèlement la pièce, et vous oublie. Ce n'est pas un défaut de fabrication."],
    en: ["The Mirror without Reflection", "", "It shows the room faithfully, and leaves you out. It is not a manufacturing fault."],
  },
  dice: {
    fr: ["Les Dés pipés", "", "Haut, haut, bas, bas : une prière de l'ancien temps. Elle donnait trente vies. Il n'en reste qu'une, mais les dés tombent toujours sur six."],
    en: ["The Loaded Dice", "", "Up, up, down, down: a prayer of the old days. It granted thirty lives. Only one is left, yet the dice still fall on six."],
  },
  planchette: {
    fr: ["La Planchette", "", "Trois mots écrits dans le vide, et le vide a répondu. Les doigts posés dessus jurent tous que ce n'est pas eux."],
    en: ["The Planchette", "", "Three words written into the void, and the void answered. Every finger resting on it swears it did not push."],
  },
  "wild-compass": {
    fr: ["La Boussole folle", "", "Elle indique quatre nords. Il faut s'être perdu au moins une fois dans cette maison pour qu'elle consente à se taire."],
    en: ["The Mad Compass", "", "It points to four norths. One must have been lost in this house at least once before it agrees to be quiet."],
  },
  "midnight-clock": {
    fr: ["L'Horloge de minuit", "", "Elle ne sonne qu'un coup, et seulement si quelqu'un est là pour l'entendre. Vous étiez là."],
    en: ["The Midnight Clock", "", "It strikes a single time, and only if someone is there to hear it. You were there."],
  },
  "calendar-leaf": {
    fr: ["Le Feuillet arraché", "", "Trois jours que l'année cache dans les autres. Le feuillet porte une date qui n'existe pas ; vous êtes attendu ce jour-là."],
    en: ["The Torn Leaf", "", "Three days the year hides among the others. The leaf bears a date that does not exist. You are expected that day."],
  },
};

export const tale = (id: string, lang: "fr" | "en"): Tale => {
  const [name, riddle, legend] = TALES[id]?.[lang] ?? [id, "", ""];
  return { name, riddle, legend };
};
export const TOLD = Object.keys(TALES);

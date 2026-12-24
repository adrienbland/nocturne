/** The first pages of books and poems that belong to everyone, cut into pieces of a minute or two. Capitals carry no accent: this keyboard has none. */

export interface Book {
  title: string;
  author: string;
  year: number;
  lang: "fr" | "en";
  parts: string[];
}
export const BOOKS = {
  nautilus: {
    title: "Vingt mille lieues sous les mers",
    author: "Jules Verne",
    year: 1870,
    lang: "fr",
    parts: [
      "L'année 1866 fut marquée par un événement bizarre, un phénomène inexpliqué et inexplicable que personne n'a sans doute oublié. Sans parler des rumeurs qui agitaient les populations des ports et surexcitaient l'esprit public à l'intérieur des continents, les gens de mer furent particulièrement émus.",
      "Les négociants, armateurs, capitaines de navires, skippers et masters de l'Europe et de l'Amérique, officiers des marines militaires de tous pays, et, après eux, les gouvernements des divers Etats des deux continents, se préoccupèrent de ce fait au plus haut point.",
      "En effet, depuis quelque temps, plusieurs navires s'étaient rencontrés sur mer avec \"une chose énorme\", un objet long, fusiforme, parfois phosphorescent, infiniment plus vaste et plus rapide qu'une baleine.",
    ],
  },
  germinal: {
    title: "Germinal",
    author: "Émile Zola",
    year: 1885,
    lang: "fr",
    parts: [
      "Dans la plaine rase, sous la nuit sans étoiles, d'une obscurité et d'une épaisseur d'encre, un homme suivait seul la grande route de Marchiennes à Montsou, dix kilomètres de pavé coupant tout droit, à travers les champs de betteraves.",
      "Devant lui, il ne voyait même pas le sol noir, et il n'avait la sensation de l'immense horizon plat que par les souffles du vent de mars, des rafales larges comme sur une mer, glacées d'avoir balayé des lieues de marais et de terres nues.",
      "Aucune ombre d'arbre ne tachait le ciel, le pavé se déroulait avec la rectitude d'une jetée, au milieu de l'embrun aveuglant des ténèbres.",
    ],
  },
  swann: {
    title: "Du côté de chez Swann",
    author: "Marcel Proust",
    year: 1913,
    lang: "fr",
    parts: [
      "Longtemps, je me suis couché de bonne heure. Parfois, à peine ma bougie éteinte, mes yeux se fermaient si vite que je n'avais pas le temps de me dire : \"Je m'endors.\" Et, une demi-heure après, la pensée qu'il était temps de chercher le sommeil m'éveillait.",
    ],
  },
  aube: {
    title: "Demain, dès l'aube",
    author: "Victor Hugo",
    year: 1856,
    lang: "fr",
    parts: [
      "Demain, dès l'aube, à l'heure où blanchit la campagne,\nJe partirai. Vois-tu, je sais que tu m'attends.\nJ'irai par la forêt, j'irai par la montagne.\nJe ne puis demeurer loin de toi plus longtemps.",
      "Je marcherai les yeux fixés sur mes pensées,\nSans rien voir au dehors, sans entendre aucun bruit,\nSeul, inconnu, le dos courbé, les mains croisées,\nTriste, et le jour pour moi sera comme la nuit.",
      "Je ne regarderai ni l'or du soir qui tombe,\nNi les voiles au loin descendant vers Harfleur,\nEt quand j'arriverai, je mettrai sur ta tombe\nUn bouquet de houx vert et de bruyère en fleur.",
    ],
  },
  albatros: {
    title: "L'Albatros",
    author: "Charles Baudelaire",
    year: 1861,
    lang: "fr",
    parts: [
      "Souvent, pour s'amuser, les hommes d'équipage\nPrennent des albatros, vastes oiseaux des mers,\nQui suivent, indolents compagnons de voyage,\nLe navire glissant sur les gouffres amers.",
      "A peine les ont-ils déposés sur les planches,\nQue ces rois de l'azur, maladroits et honteux,\nLaissent piteusement leurs grandes ailes blanches\nComme des avirons traîner à côté d'eux.",
      "Ce voyageur ailé, comme il est gauche et veule !\nLui, naguère si beau, qu'il est comique et laid !\nL'un agace son bec avec un brûle-gueule,\nL'autre mime, en boitant, l'infirme qui volait !",
      "Le Poète est semblable au prince des nuées\nQui hante la tempête et se rit de l'archer ;\nExilé sur le sol au milieu des huées,\nSes ailes de géant l'empêchent de marcher.",
    ],
  },
  corbeau: {
    title: "Le Corbeau et le Renard",
    author: "Jean de La Fontaine",
    year: 1668,
    lang: "fr",
    parts: [
      "Maître Corbeau, sur un arbre perché,\nTenait en son bec un fromage.\nMaître Renard, par l'odeur alléché,\nLui tint à peu près ce langage :",
      "\"Hé ! bonjour, Monsieur du Corbeau.\nQue vous êtes joli ! que vous me semblez beau !\nSans mentir, si votre ramage\nSe rapporte à votre plumage,\nVous êtes le Phénix des hôtes de ces bois.\"",
      "A ces mots le Corbeau ne se sent pas de joie ;\nEt pour montrer sa belle voix,\nIl ouvre un large bec, laisse tomber sa proie.",
      "Le Renard s'en saisit, et dit : \"Mon bon Monsieur,\nApprenez que tout flatteur\nVit aux dépens de celui qui l'écoute :\nCette leçon vaut bien un fromage, sans doute.\"",
      "Le Corbeau, honteux et confus,\nJura, mais un peu tard, qu'on ne l'y prendrait plus.",
    ],
  },
  cigale: {
    title: "La Cigale et la Fourmi",
    author: "Jean de La Fontaine",
    year: 1668,
    lang: "fr",
    parts: [
      "La Cigale, ayant chanté\nTout l'été,\nSe trouva fort dépourvue\nQuand la bise fut venue :\nPas un seul petit morceau\nDe mouche ou de vermisseau.",
      "Elle alla crier famine\nChez la Fourmi sa voisine,\nLa priant de lui prêter\nQuelque grain pour subsister\nJusqu'à la saison nouvelle.",
    ],
  },
  alice: {
    title: "Alice's Adventures in Wonderland",
    author: "Lewis Carroll",
    year: 1865,
    lang: "en",
    parts: [
      "Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, \"and what is the use of a book,\" thought Alice \"without pictures or conversations?\"",
      "So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.",
    ],
  },
  pride: {
    title: "Pride and Prejudice",
    author: "Jane Austen",
    year: 1813,
    lang: "en",
    parts: [
      "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.",
      "However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered as the rightful property of some one or other of their daughters.",
    ],
  },
  cities: {
    title: "A Tale of Two Cities",
    author: "Charles Dickens",
    year: 1859,
    lang: "en",
    parts: [
      "It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness, it was the epoch of belief, it was the epoch of incredulity, it was the season of Light, it was the season of Darkness, it was the spring of hope, it was the winter of despair.",
    ],
  },
  whale: {
    title: "Moby-Dick",
    author: "Herman Melville",
    year: 1851,
    lang: "en",
    parts: [
      "Call me Ishmael. Some years ago - never mind how long precisely - having little or no money in my purse, and nothing particular to interest me on shore, I thought I would sail about a little and see the watery part of the world. It is a way I have of driving off the spleen and regulating the circulation.",
    ],
  },
  worlds: {
    title: "The War of the Worlds",
    author: "H. G. Wells",
    year: 1898,
    lang: "en",
    parts: [
      "No one would have believed in the last years of the nineteenth century that this world was being watched keenly and closely by intelligences greater than man's and yet as mortal as his own;",
      "that as men busied themselves about their various concerns they were scrutinised and studied, perhaps almost as narrowly as a man with a microscope might scrutinise the transient creatures that swarm and multiply in a drop of water.",
    ],
  },
  sonnet: {
    title: "Sonnet 18",
    author: "William Shakespeare",
    year: 1609,
    lang: "en",
    parts: [
      "Shall I compare thee to a summer's day?\nThou art more lovely and more temperate:\nRough winds do shake the darling buds of May,\nAnd summer's lease hath all too short a date:",
      "Sometime too hot the eye of heaven shines,\nAnd often is his gold complexion dimm'd;\nAnd every fair from fair sometime declines,\nBy chance, or nature's changing course, untrimm'd;",
      "But thy eternal summer shall not fade,\nNor lose possession of that fair thou ow'st;\nNor shall Death brag thou wander'st in his shade,\nWhen in eternal lines to time thou grow'st:\nSo long as men can breathe or eyes can see,\nSo long lives this, and this gives life to thee.",
    ],
  },
} satisfies Record<string, Book>;
export type BookId = keyof typeof BOOKS;
export const BOOK_IDS = Object.keys(BOOKS) as BookId[];
export const book = (id: string): Book | undefined => (BOOKS as Record<string, Book>)[id];

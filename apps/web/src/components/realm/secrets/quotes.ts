import type { Prefs } from "../../../lib/prefs";

/** Said at midnight. Written for the house, or old enough to belong to everyone (then with their author). */
interface Quote {
  text: string;
  by?: string;
}
const FR: Quote[] = [
  { text: "Il est minuit. Hier ne répond plus, demain n'a pas encore décroché." },
  { text: "Minuit : l'heure où les listes de tâches font semblant de dormir." },
  { text: "Une journée vient de mourir. Pas de fleurs, elle préférait les ratures." },
  { text: "Les douze coups sont offerts par la maison. Le treizième est en option." },
  { text: "La nuit porte conseil, mais elle facture à l'heure." },
  { text: "Ce qui reste à faire à minuit s'appelle demain." },
  { text: "Je suis le ténébreux, le veuf, l'inconsolé.", by: "Gérard de Nerval, El Desdichado" },
  { text: "Sois sage, ô ma Douleur, et tiens-toi plus tranquille.", by: "Charles Baudelaire, Recueillement" },
  { text: "Entends, ma chère, entends la douce Nuit qui marche.", by: "Charles Baudelaire, Recueillement" },
  { text: "Horloge ! dieu sinistre, effrayant, impassible.", by: "Charles Baudelaire, L'Horloge" },
  { text: "Un vaste et tendre apaisement semble descendre du firmament.", by: "Paul Verlaine, La Bonne Chanson" },
];
const EN: Quote[] = [
  { text: "It is midnight. Yesterday no longer answers, tomorrow has not picked up yet." },
  { text: "Midnight: the hour when to-do lists pretend to be asleep." },
  { text: "A day has just died. No flowers. It preferred crossings-out." },
  { text: "The twelve strokes are on the house. The thirteenth is extra." },
  { text: "Night brings counsel, but bills by the hour." },
  { text: "What is left to do at midnight is called tomorrow." },
  { text: "Listen to them, the children of the night. What music they make!", by: "Bram Stoker, Dracula" },
  { text: "The iron tongue of midnight hath told twelve.", by: "William Shakespeare, A Midsummer Night's Dream" },
  { text: "'Tis now the very witching time of night.", by: "William Shakespeare, Hamlet" },
  { text: "Deep into that darkness peering, long I stood there wondering, fearing.", by: "Edgar Allan Poe, The Raven" },
  { text: "Because I could not stop for Death, he kindly stopped for me.", by: "Emily Dickinson" },
];
/** The same one all night, another the next. */
export function quoteOf(lang: Prefs["lang"], d = new Date()): Quote {
  const list = lang === "fr" ? FR : EN;
  return list[Math.floor(d.getTime() / 86_400_000) % list.length]!;
}

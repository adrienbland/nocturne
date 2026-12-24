/** Expenses nobody made, for a vault that is still empty: four families, eight names each. */
export const MADE: Record<"fr" | "en", readonly (readonly [string, readonly string[]])[]> = {
  fr: [
    ["Quotidien", ["Boulangerie du pont", "Marché du samedi", "Épicerie de nuit", "Pizza à emporter", "Primeur", "Café du matin", "Fromager", "Cantine de midi"]],
    ["Transports", ["Billet de train", "Ticket de bus", "Plein d'essence", "Péage", "Vélo en libre-service", "Parking du centre", "Carte de métro", "Réparation du pneu"]],
    ["Logement", ["Loyer du mois", "Facture d'eau", "Électricité", "Assurance du logement", "Ampoules et vis", "Rideau de douche", "Peinture blanche", "Étagère"]],
    ["Loisirs", ["Place de cinéma", "Cours d'escrime", "Livre d'occasion", "Jeu de société", "Concert au sous-sol", "Entrée du musée", "Jeu d'échecs", "Location de skis"]],
  ],
  en: [
    ["Daily", ["Bakery by the bridge", "Saturday market", "Night grocer", "Takeaway pizza", "Greengrocer", "Morning coffee", "Cheese shop", "Canteen lunch"]],
    ["Transport", ["Train ticket", "Bus fare", "Tank of fuel", "Toll road", "Shared bicycle", "City car park", "Metro card", "Tyre repair"]],
    ["Home", ["Monthly rent", "Water bill", "Electricity", "Home insurance", "Bulbs and screws", "Shower curtain", "White paint", "A shelf"]],
    ["Leisure", ["Cinema seat", "Fencing class", "Second-hand book", "Board game", "Basement concert", "Museum entry", "Chess set", "Ski rental"]],
  ],
};
/** Words for a lantern run when the cards and the contracts give too few. */
export const WORDS: Record<"fr" | "en", string> = {
  fr: "lune lame porte ombre encre cendre braise acier forge enclume marteau lanterne veilleur rempart grimoire serment éclipse givre orage falaise corbeau cavalier échiquier fourreau estafilade parade maître disciple sentier montagne brume torche rivière temple cloche sceau relique donjon passage silence souffle poignet colonne bannière minuit aurore vertige tempête fissure carrefour gardien muraille phalène horizon constellation étincelle parchemin chandelle bourrasque crépuscule labyrinthe méridien solstice forteresse combattant persévérance architecture épreuve ascension",
  en: "moon blade gate shadow ink ember ashes steel forge anvil hammer lantern watcher rampart grimoire oath eclipse frost storm cliff raven knight chessboard scabbard footwork parry master pupil footpath mountain mist torch river temple bell seal relic dungeon passage silence breath wrist column banner midnight sunrise vertigo tempest crevice crossroads guardian wall moth horizon constellation spark parchment candle squall twilight labyrinth meridian solstice fortress fighter perseverance architecture ordeal ascension",
};

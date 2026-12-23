/** The realm: what is common to its parts. Each part has its own file (creatures, spells, sanctuary, relics). */
export const fr = {
  "realm.life.0": "Calme",
  "realm.life.1": "Discrète",
  "realm.life.2": "Vivante",
  "nav.sanctuary": "Sanctuaire",
  "nav.relics": "Reliques",
  "nav.constellation": "Constellation",
} as const;
export const en: Record<keyof typeof fr, string> = {
  "realm.life.0": "Still",
  "realm.life.1": "Subtle",
  "realm.life.2": "Alive",
  "nav.sanctuary": "Sanctuary",
  "nav.relics": "Relics",
  "nav.constellation": "Constellation",
};

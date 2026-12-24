/** Words of the typing page added since its first version; the others are in learn.ts. */
export const fr = {
  "typing.lit.on": "S'allume avec toi : {l}.",
  "typing.lit.zones": "S'allume avec toi : {l}, par zones et non touche par touche.",
  "typing.lit.none": "Aucun clavier relié pour l'instant : les couleurs restent à l'écran.",
  "typing.lit.sceneOff": "La dactylographie est éteinte dans les réglages des lumières.",
  "typing.lit.settings": "Régler les lumières",
  "typing.effects": "Réagir à la frappe",
  "typing.effectsHint": "Rouge sur une faute, une vague après une longue série.",
} as const;

export const en: Record<keyof typeof fr, string> = {
  "typing.lit.on": "Lights up with you: {l}.",
  "typing.lit.zones": "Lights up with you: {l}, by zones and not key by key.",
  "typing.lit.none": "No keyboard connected for now: colours stay on the screen.",
  "typing.lit.sceneOff": "Typing is turned off in the lights settings.",
  "typing.lit.settings": "Set up the lights",
  "typing.effects": "Answer the strokes",
  "typing.effectsHint": "Red on a mistake, a wave after a long row of right keys.",
};

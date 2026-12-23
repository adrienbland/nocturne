# The realm: what lives in Nocturne

`DESIGN.md` says how the app looks. This page says what inhabits it: the familiar, the beasts of the four stats, the spells, the dragons of the bosses, the citadel, the relics and the secrets. It is a game laid over a tool, and the tool always wins.

## The hand that draws

Everything is drawn by code (SVG or canvas 2D), as if engraved on a copper plate at night. No picture file, no emoji, no sprite sheet, no animation library.

- **Bodies are ink**, slightly lighter than the page (`COAL` to `STONE`), cut out by a thin ivory line on the side the moon lights. Shade is parallel hatching, never a soft gradient. `components/lab/people/draw.ts` is the reference: look at it before drawing anything.
- **One accent per creature**: its eyes, a throat, a wing's edge. Crimson by default; the colour of its stat for the four beasts (`MAGIC` in `palette.ts`).
- **Silhouette first.** It must be recognised at its real size in plain black. If a wolf needs a caption, redraw it.
- **Weight.** A thing that moves prepares, goes, overshoots, settles. Wings push the body up; a tail follows; heads lead. Loops never show their seam (mix two periods that do not divide each other).
- Light is moonlight, embers, a candle. Never purple, never neon, no glow around a box, no glass.
- Gothic, not cute and not gory. Humour is allowed, dry and short.

## House rules

1. **Never over the content.** Nothing covers a text, a figure, a field or a button someone may read or press. Overlays take no click (`pointer-events: none`) unless the creature itself is the target, and then it is a real `<button>` with a name.
2. **Nothing while somebody writes**: ask `typing()` before starting anything that begins by itself.
3. **Cheap at rest.** No loop of `requestAnimationFrame` when nothing is seen to move; a resting creature is a still drawing with a CSS breath (`transform`, `opacity`) or a timer of a few frames a second. Everything stops when the tab is hidden or the element is out of sight. Target: under 2 % of a core on an idle page.
4. **`useLife()`** decides: 0 nothing moves by itself (drawings stay, still), 1 answers to an action, 2 the inhabitants too. `prefers-reduced-motion` counts as 0. Every page stays complete and beautiful at 0.
5. **One staged moment at a time**, only for what deserves it (a new rank, a boss slain, a relic found): under 3 s, skipped by a click or Escape, never twice for the same thing, never in the way of the next action.
6. **Told once.** Pages call `tell(moment)` (`realm/moments.ts`); those who live here `hear()` it. A page never knows the name of a creature.
7. Sounds go through `lib/sound.ts`, only when the "Sons" setting is on, short and soft.
8. The numbers are true. A room that shows the server shows the server; a boss's wounds are its real steps. No invented state.
9. Both languages, i18n in the part's own module. Keyboard and screen reader: a drawing that says something has a text that says it too.
10. A part that breaks must not break the page: lazy loaded, errors swallowed at its edge.

## Tools

| File | Gives |
| :--- | :--- |
| `realm/alive.ts` | `useLife()`, `life()`, `typing()`, `onceToday(key)` |
| `realm/palette.ts` | the colours, `MAGIC[stat] = [body, light]` |
| `realm/moments.ts` | `tell`, `hear`, `center(el)` and the list of moments |
| `realm/stage.ts` | `play(actor, need)`: one canvas over the window that exists only while something plays; `grains`, easings |
| `realm/Realm.tsx` | mounts `Spells`, `Vine`, `Visitors`, `Secrets` over the pages |
| `lab/people` | `drawPerson(g, x, y, size, { pose, t, cloak, hold })`, the hooded people |
| `lib/sky.ts` | the moon, the hour, the light of each space |

## Parts

| Part | Folder | Text |
| :--- | :--- | :--- |
| Creatures: the familiar, the four beasts, the vine and its snake, visitors, webs | `realm/creatures/` | `i18n/modules/creatures.ts` |
| Spells: seals, essence, ranks, bosses and dragons, the candle, page passages, sounds | `realm/spells/` | `i18n/modules/spells.ts` |
| Sanctuary: the citadel one walks in | `realm/sanctuary/`, `pages/Sanctuary.tsx` | `i18n/modules/sanctuary.ts` |
| Relics, themes, secrets | `realm/secrets/`, `pages/Relics.tsx` | `i18n/modules/relics.ts` |
| Constellation: the vault, the repositories and the machine as a sky | `realm/constellation/`, `pages/Constellation.tsx` | `i18n/modules/constellation.ts` |

# Nocturne, the redo: every space is a place

`DESIGN.md` (ink, ivory, crimson, one moon, etched or solid, Archivo) stays the grammar. `REALM.md` stays the law for what lives here. This page says what changes: until now the app was a well-set page with creatures around it. From now on **each space is a room of the citadel**, and you know where you are before reading a word.

## The idea

Seven spaces, seven engraved rooms. The top of a space opens on its room: a wide drawing made by code, lit by the same moon, whose parts are **true data**. Under it, the page as a tool. Moving from one space to another is walking: the light and the room pass, the menu does not blink.

| Space | Room | What is true in the picture |
| :--- | :--- | :--- |
| Today | The balcony under the moon | real moon phase and hour, one lantern per thing due today (it goes out when done) |
| School | The library | a shelf per unit, books done stand cast, books to come are etched; the ladder is at the current one |
| Money | The vault under the crypt | envelopes are chests filled to what is left; the scale leans to what comes in or goes out |
| Forge | The smithy | the fire is as high as this week's commits; one anvil mark per open branch |
| Server | The engine tower | a wheel per group of containers, turning with the real load; a stopped one hangs still, a sick one smokes |
| Lab | The observatory | the running training or simulation in the lens; stars are trained models |
| Character | The great hall | banners of the four stats, relics on their stands, the familiar asleep on the throne |

A room is **never decoration only**: every object in it can be named, focused and opened (a real `<button>` or link laid on it, with a text), and says its number on hover or focus. On a phone the room is a low band (max 28 % of the height) and keeps only its two or three main objects.

## Rules that decide quarrels

1. **Room, then work.** The room takes at most 300 px on a computer and folds to a thin band once scrolled. Deep pages (an operation list, a container's logs, an editor) only keep the band. A returning user reaches their work with no extra scroll: the main action and the first real line stay above the fold at 1440x900 and at 390x844.
2. **Break the single column.** Today every page is a title, a sentence and hairlines. Each page gets the shape of its content: a calendar wall, a ledger with a margin, a map, a workbench with a tool rail, a deck of cards. No two neighbouring pages share a skeleton. Still no grid of identical boxes.
3. **Material.** Three surfaces, always the same meaning: *stone* (the page), *plate* (a panel of ink that takes the moon on its upper edge), *paper* (ivory, for the one thing to act on; one per page at most). Paper is where the app speaks loudest: use it.
4. **Figures are drawn.** Charts share one engraving: solid ivory for what happened, hatched for what is expected, crimson only for now or for what is wrong; the point under the pointer always says its value and date; arrow keys walk the points.
5. **Motion has a cause.** Three families, no fourth. *Answer* (120 to 200 ms: press, tick, open), *passage* (260 to 420 ms: from page to page, from row to detail, the thing pressed becomes the title of what opens), *ceremony* (under 3 s, skippable, once: a rank, a boss, a relic, a month closed). Numbers count to their new value only when they change under your eyes.
6. **Same speed for everyone.** Nothing on `requestAnimationFrame` at rest, room included: it is drawn once, redrawn when its data changes, and lives by a few CSS transforms. 60 frames per second on the server's own laptop, under 2 % of a core at rest. `useLife()` at 0: rooms are still and complete. Eco mode counts as 0.
7. **Nothing is lost.** Every function, link, shortcut and setting that exists today exists after, at the same number of clicks or fewer. The list of functions of a page is written before touching it and checked after.
8. **Told in both languages**, readable by keyboard and by a screen reader, contrast AA, targets of 40 px on a phone, no sideways scroll at 360 px.

## The whole page, not its top (24/12)

A room that only lives in its banner is a banner. What is under it counts first.

- **Air** (`components/realm/air/`): each space has its light (`--air`, used by everything that is lit there) and its seal, engraved very large behind the page, turning with the scroll. Under the pointer: a lamp on the wall, the edge of the plates, the blade of the rows; small plates lean. Blocks come into place when first seen, figures run up once, charts are drawn from the left. Windows grow out of what was pressed and go back. A page has nothing to do for this but use the common classes (`panel`, `paper`, `row`, `title`, `figure`, `chart`); `arrive` asks for it elsewhere.
- **A centrepiece in each page**, drawn and handled, that holds its content. The layout may be redone around it.
- **Today's pieces** (`components/home/`): `Astrolabe`, `Desk`, `Rack`, `Road`, `Mantel`, `YearWheel`. The moon itself is in `components/realm/moon/` (WebGL when there is some, the same engraving in SVG otherwise). `useAwake` and `useHere` (`home/awake.ts`) tell a piece when somebody is there; `useGlide` gives weight to what is pushed. Star chart: d3-celestial, `public/licenses/`.
- **Alive while you are there**: a scene may move by itself as long as the hand moved in the last ten seconds or so, then it comes to rest. Rule 6 holds from then on.

## Games and secrets (after the pages)

Small games are made of what the app knows and give what the app has: a revision duel against a boss with your own cards, the lantern run (typing), the smith's rhythm (commits of the week as a melody), the vault puzzle (sort operations as fast as you can). Under two minutes each, no reward that would push to cheat on the real numbers. Secrets are listed in the vault note, never in the app nor here.

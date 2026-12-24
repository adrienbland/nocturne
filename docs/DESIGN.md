# Nocturne, the look

**Shared components** (`apps/web/src/components/ui.tsx`), one line each. Everything that existed keeps working.

| Component | Use |
| :--- | :--- |
| `Switch` | `<Switch checked={on} onChange={setOn} label="Sons" />`: a new moon that turns full. `label` is read aloud; pass `id` to tie it to a `<label>`. |
| `SwitchRow` | `<SwitchRow label="Sons" hint="…" checked={on} onChange={setOn} />`: a whole settings line, all of it clickable. |
| `Segmented` | `<Segmented label="Période" value={v} options={[["w", "Semaine"], ["m", "Mois"]]} onChange={setV} />`: 2 to 5 exclusive choices, arrow keys. |
| `Dialog` | `<Dialog title="…" onClose={close} footer={<button className="pill-red">…</button>}>…</Dialog>`: focus kept inside, Escape, bottom sheet on a phone. `Sheet` and `Drawer` (`Overlay.tsx`) share it. |
| `Stat` | `<Stat value="412" unit="€" label="à dépenser" />`: one figure; `size="lg"`, `tone="late" \| "good"`, `etched` for a figure that is not there yet. |
| `Meter` | `<Meter value={0.4} label="Mémoire" />`: what is done is solid, what is left is hatched; `tone="crimson" \| "ivory" \| "ember" \| "sage"`, `marks={7}` to cut it in parts. |
| `Gauge` | `<Gauge value={0.4} label="CPU" text="40 %" />`: a dial of 40 engraved ticks; crimson from `warn` (0.85) on. |
| `FlipList` | `<FlipList as="ul">{rows}</FlipList>`: rows slide to their new place when the order changes (give each a `key`). |
| `Empty` | `<Empty title="…" action={…}>…</Empty>`: an empty niche with its lantern out. `compact` for a small area. |
| `Tabs` | `<Tabs label="Partie" value={v} options={[["a", "Tout"], ["b", <b>B</b>]]} onChange={setV} />`: views of one page; the current one hangs as a pennon from the ledge of the room; scrolls on a phone. |
| `Group` | `<Group title="Moodle" lead="…">controls</Group>`: a block of a long form, its name on the left, the controls on the right. |
| `Etching` | `<Etching className="…" />`: the engraved moon by itself (`phase`, `lines`). |

Classes: `panel` (a surface that takes the light), `panel-quiet` (a hollow), `row` (a line of a list), `hatch` (diagonal engraving, current colour), `etched` (figures cut in lines), `voice` (light expanded sentence), `figure` (heavy condensed number), `link` (quiet text link, 40 px under a finger), `tap` (the same reach for any text you press), `chip`, `pill-*`, `field`, `kbd`, `num` (aligned figures; `font-mono` is for code only), `wounded` (a name solid up to `--hp`, etched after), `over-moon` (a word cut out over the moon: sign-in and new level only).

Helpers: `nb(text)` keeps `:` `?` `!` from opening a line, `splitTitle` separates a name from where it belongs (`lib/titles.ts`), `daysUntil` counts days on the calendar (`lib/date.ts`), `useOverlay(box, close)` gives any full-screen panel the focus trap, Escape and the way back (`Overlay.tsx`).

---

## Rooms, matters, charts

**Rooms** (`components/rooms/`, the whole API is at the top of `Room.tsx`). Every space opens on one engraved place, and each of its pages is a spot in it. A space exports `<Room layers objects fold world />` and is named in `rooms/index.tsx` with a spot per page; `PageHeader` writes its title there by itself, `InRoom` puts anything else. Layers are drawn once on a canvas. Objects are real links or buttons with a true value. `useBeat` is the only clock: things move at once, never with a transition, or the page draws sixty times a second at rest.

**Three matters.** Stone is the page: lines and hollows (`row`, `panel-quiet`, `field`). Plate is cut metal for instruments (`panel`). Paper is the thing to act on now (`paper`), one per page at most.

**Charts** (`components/charts/`): `Curve`, `Bars`, `Areas`, `Ring`, `Heat`, `Dial`, `Strips` (several needles, one time axis). Solid ivory happened, hatched is expected or empty, crimson is now or wrong. All take `label` and `say(v)`; the point under the pointer says its value and date, arrow keys walk the points, a screen reader hears them.

**Passages.** A name marked `title` (or `data-carry`) inside a pressed link travels to the heading of the next page that has the same words.

---

## Direction

Nocturne is a night instrument: something between an etching and an astrolabe. One moon lights the whole app. What is near or done is **cast solid**; what is far or still to do is only **etched**, in fine parallel lines. That single idea draws the moon, the figures, the progress bars, the empty pages.

1. **One light.** A moon sits above the page (`lib/sky.ts`). Tonight's phase sets its strength, the hour its tint (ember at dawn, ivory by day, crimson at dusk and at night), and each space its place in the sky: going from Today to Character, the light crosses the window. Surfaces take it on their upper edge. No card glows by itself.
2. **Etched or solid.** Hatching means *not yet*: hit points, money, days, ticks of a dial. Solid means *here*. Never hatch for decoration.
3. **One voice, stretched.** Archivo alone, from 62 % to 125 % wide. Heavy and expanded for names, light and expanded for sentences (`voice`), heavy and condensed for figures (`figure`). JetBrains Mono for code.
4. **One moment per page**, the rest is quiet: the moon and the dial of the day at home, the table of sheets in Contracts, the road in Deadlines, the candles in Habits, the wheel of the year in Timeline, the sigil in the Grimoire, the wounded name in Bosses, the giant countdown in Exams, the moon that fills as you learn in Revision, the word over the moon at sign-in.

## Colour

Ink `#0E0E10`, ivory `#F2EDE3`, crimson `#D7263D`; ember for "soon", sage for "done well", loss for "late". Crimson has three jobs: where you are, what needs you, the main action. If two crimson things compete, one is wrong. Text: `ivory-100` to `ivory-500`; `ivory-600` is the faintest that stays readable (AA on ink). Crimson text is `crimson-400`, never `crimson-500`.

## Scale

| Role | Size | Class |
| :--- | :--- | :--- |
| Page name | clamp 38 to 72 | `display` |
| Figure | 28 to 120 | `figure` |
| Sentence | clamp 19 to 27 | `voice` |
| Section | 19 | `title` |
| Text | 15 | default |
| Note | 12.5 to 13.5 | `text-[13px]` |
| Smallest | 11 to 12 | figures, axes and counts only |

Spacing goes by 4: 12 inside a row, 20 to 28 inside a panel, 48 to 72 between sections. Corners: 3 to 8 px on surfaces, full on what you press.

## Motion

- Pages and the "you are here" marks move through the View Transitions API (`lib/transition.ts`); without it, the change is instant.
- Press: the thing goes down (1 px, its edge disappears). Tick: the seal is stamped. Lists: rows slide to their place.
- On a computer, G then a letter opens a page (the palette shows which). Actions of a row appear on hover on a small plate over the line, so they never take room from its name.
- 120 to 240 ms, `cubic-bezier(.2,.8,.2,1)`. Only `transform` and `opacity`. Only the slow beat of a room moves by itself; at rest the page stays around 2 % of a core.
- `prefers-reduced-motion` stops all of it; "Ambiance" off removes the light.

## Never

Purple, glass, blur stacks, glowing borders, a grid of identical cards, capitals with wide tracking above a title, dots between words where a space or a comma does the job, an arrow at the end of a button, a permanent animation, a page that scrolls sideways, a target under 40 px on a phone.

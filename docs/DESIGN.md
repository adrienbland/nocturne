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
| `Empty` | `<Empty title="…" action={…}>…</Empty>`: the moon over still water. `compact` for a small area. |
| `Etching` | `<Etching className="…" />`: the engraved moon by itself (`phase`, `lines`). |

Classes: `panel` (a surface that takes the light), `panel-quiet` (a hollow), `row` (a line of a list), `hatch` (diagonal engraving, current colour), `etched` (figures cut in lines), `voice` (light expanded sentence), `figure` (heavy condensed number), `link` (quiet text link), `chip`, `pill-*`, `field`, `kbd`, `num` (aligned figures; `font-mono` is for code only).

---

## Direction

Nocturne is a night instrument: something between an etching and an astrolabe. One moon lights the whole app. What is near or done is **cast solid**; what is far or still to do is only **etched**, in fine parallel lines. That single idea draws the moon, the figures, the progress bars, the empty pages.

1. **One light.** A moon sits above the page (`lib/sky.ts`). Tonight's phase sets its strength, the hour its tint (ember at dawn, ivory by day, crimson at dusk and at night), and each space its place in the sky: going from Today to Character, the light crosses the window. Surfaces take it on their upper edge. No card glows by itself.
2. **Etched or solid.** Hatching means *not yet*: hit points, money, days, ticks of a dial. Solid means *here*. Never hatch for decoration.
3. **One voice, stretched.** Archivo alone, from 62 % to 125 % wide. Heavy and expanded for names, light and expanded for sentences (`voice`), heavy and condensed for figures (`figure`). JetBrains Mono for code.
4. **One moment per page**, the rest is quiet: the date and the moon at home, the row of seals in Contracts, the horizon in Deadlines, the chain in Habits, the sigil in the Grimoire, the wounded name in Bosses.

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
| Note | 13 | `text-[13px]` |
| Smallest | 12 | figures and axes only |

Spacing goes by 4: 12 inside a row, 20 to 28 inside a panel, 48 to 72 between sections. Corners: 3 to 8 px on surfaces, full on what you press.

## Motion

- Pages and the "you are here" marks move through the View Transitions API (`lib/transition.ts`); without it, the change is instant.
- Press: the thing goes down (1 px, its edge disappears). Tick: the seal is stamped. Lists: rows slide to their place.
- 120 to 240 ms, `cubic-bezier(.2,.8,.2,1)`. Only `transform` and `opacity`. Nothing moves by itself once the page is there.
- `prefers-reduced-motion` stops all of it; "Ambiance" off removes the light.

## Never

Purple, glass, blur stacks, glowing borders, a grid of identical cards, capitals with wide tracking above a title, dots between words where a space or a comma does the job, an arrow at the end of a button, a permanent animation, a page that scrolls sideways, a target under 40 px on a phone.

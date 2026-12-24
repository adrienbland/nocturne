# Adding to the hub

Nocturne is made of **spaces** (Today, School, Money, Forge, Server, Lab, Character). Each area owns its files, so several can grow at once.

| What | Where |
| :--- | :--- |
| Sidebar, phone bars, palette | `apps/web/src/components/nav.ts` (`SPACES`) |
| Page | `apps/web/src/pages/<Area>.tsx`, listed in `ROUTES` (`App.tsx`), loaded on demand |
| Words | `apps/web/src/i18n/modules/<area>.ts` (French first, English checked by the compiler) |
| API | `apps/server/src/routes/<area>.ts`: `register<Area>Routes(hub)`; `hub` is described in `routes/module.ts` |
| Logic | `apps/server/src/services/<area>*.ts`, pure where possible, tested in `apps/server/test/` |
| Tables | `apps/server/src/db/modules/<area>.ts`, one migration each; **once released, append a new migration instead of editing** |
| Host actions | `agent/<area>.mjs` (`init`, `handle`), fixed programs with checked arguments, never a shell |
| Shared types | `packages/shared/src/<area>.ts` |

Rules:

- **Events:** what happened goes through `hub.bus.publish({ type: "area.what", title, level, data })`. Automations and the log follow from there. Titles are shown to the user: French, one sentence.
- **Sensitive actions** (anything that changes the server) call `hub.needAdmin(req, reply)` first and `hub.audit(...)`.
- **Look:** `docs/DESIGN.md` is the reference; the pieces are in `components/ui.tsx` and, for the server, `components/server/kit.tsx`. Crimson only for what matters. Everything works at 390 px wide, with the keyboard, and with reduced motion.
- **Logos:** where a project, an app, a container or a brand is named, `<Logo kind="project|app|brand" name size hint />` (`components/Logo.tsx`): the repository's own icon, then [Dashboard Icons](https://github.com/homarr-labs/dashboard-icons) (Apache 2.0) and [Simple Icons](https://github.com/simple-icons/simple-icons) (CC0) downloaded one by one by the server and kept in `DATA_DIR/logos`, then a monogram.
- **Words:** plain, short, no jargon, no exclamation marks. Say what the button does. Counts are written in the plural (`{n} cartes`): `i18n/one.ts` drops the mark when there is one.
- **Try it:** `scripts/dev-worktree.sh <n>` runs this checkout on its own ports and data.
- **Public repository:** no personal data, private address, name of a real bank account or home path in the code, tests or fixtures (`scripts/check-privacy.sh`).

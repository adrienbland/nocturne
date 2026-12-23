# NOCTURNE

**One self-hosted app for school, money, code, a home server, and the small rituals that keep them going.**

An installable web app (React) with a small server (Fastify and SQLite), and a host agent for what touches the machine. Everything stays at home; every integration is optional.

## The spaces

* **Today:** contracts of the day, deadlines, focus timer, habits, planning, captures.
* **School:** timetable, courses, exams, grades, revision cards, quizzes from past papers, vault notes.
* **Money:** accounts, envelopes, subscriptions, goals, reports, what-if, sharing with others; bank statements or an open-banking connection.
* **Forge:** Git in full from the browser, GitHub and Forgejo, workflows, pull requests, releases, previews of a branch, workspaces, a code editor, a development journal written from commits.
* **Server:** pulse and history, containers in full, services described in Git, game servers, network and intrusion alerts, terminal, files, remote desktop, secret links, storage, encrypted backups, quiet nights, rules ("when this happens, do that"), a phone API and widget, a Discord bot with its own server.
* **Lab:** languages, touch typing with a keyboard lit by finger, small models trained on your own data, simulations where creatures learn.
* **Character:** all of it earns essence, ranks and relics.

## Quick start

```bash
cp .env.example .env                       # never commit .env or config.local.json
cp config.example.json config.local.json
pnpm install
pnpm dev                                   # server :4200, web :4201
```

With Docker Compose, a reverse proxy and the host agent: [docs/SETUP.md](docs/SETUP.md).

## Documentation

* [Installation and deployment](docs/SETUP.md)
* [Architecture and API](docs/ARCHITECTURE.md); the phone API describes itself at `/api/v1/openapi.json`
* [Adding to the hub](docs/MODULES.md)
* [Design](docs/DESIGN.md)
* [Privacy and public repository hygiene](docs/PRIVACY.md)

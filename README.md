<p align="center">
  <img src="docs/logo.png" width="360" alt="Pocket Dots logo: a stitched pocket holding three dots">
</p>

# PocketDots

A habit tracker made of dots. Built for the phone, installable as an app, and yours to host.

- One card per habit showing the current week. Tap today to check in.
- Several check-ins on the same day are all stored, each with its time.
- A habit page with a large date and a month of circles. Past days stay editable.
- Statistics without streaks: a missed day is just one quiet dot.
- Works offline. Data lives on your device first.
- Optional sync between devices on your own Cloudflare account. No accounts, ads or trackers.
- Dark, light and system themes. Backup and restore as a file.
- Updates itself, with an alert when a new version is ready.

## Quick start

Requires Node 22.18 or newer.

```sh
npm install
npm run build
npm run db:local
npm start
```

Open the address that Wrangler prints. This runs the app and the sync API with a local database.

For live reload while editing, keep `npm run dev:api` running in one terminal (after one build) and
run `npm run dev` in another.

## Host your own

Follow [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md). You can also give this repository to an AI
assistant and ask it to deploy it: [llms.txt](llms.txt) points it to
[docs/LLM_HOSTING_GUIDE.md](docs/LLM_HOSTING_GUIDE.md).

## How it works

```
Phone                              Your Cloudflare account              Laptop
IndexedDB  <-- POST /api/sync -->  Pages Function  -->  D1  <-->  IndexedDB
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Stack

React, TypeScript, Vite, vite-plugin-pwa, Cloudflare Pages Functions and D1. All icons, lettering
and dot art are drawn in SVG from this repository.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Strict type check of app, API and tests |
| `npm test` | Habit logic and two device sync tests |
| `npm run build` | Type check and production build |
| `npm start` | Serve the build with the API locally |
| `npm run icons` | Redraw the app icons |
| `npm run deploy` | Build and publish to Cloudflare Pages |

## Not included yet

Reminders and notifications, home screen or lock screen widgets (a web app cannot provide them),
and end-to-end encryption.

## License

[MIT](LICENSE). See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md).

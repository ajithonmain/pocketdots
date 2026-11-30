# Contributor instructions

Read this and [README.md](README.md) before changing code. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for data and sync rules.

## Product

A personal habit tracker used mainly on a phone. It should feel like a native app: checking in is one
tap, there is no marketing copy, and nothing is gated. No streaks.

## Interface

- Design for 360 to 430 px wide, centred at 480 px on larger screens. Respect safe areas and 44 px
  touch targets.
- Dot-matrix and circle composition. Palette: black, white, red `#d71921` and greys. Red marks today
  and the primary action.
- Home: one card per habit with the current week, Monday first. Today's circle checks in; the arrow
  and the rest of the card open the habit page.
- Habit page: large day number, month and year, weekday, month of filled circles.
- SVG only for icons and lettering. No icon packages. No emojis in source, comments or interface.
- Check dark and light themes in a browser before reporting interface work as done.

## Code

- TypeScript strict mode. Small focused modules.
- Validate all stored, imported and network data with `src/domain/records.ts`.
- Save locally before reporting success. Never drop queued changes on a failed request.
- Never log sync keys or habit data. Never cache `/api` in the service worker.
- Add dependencies only for a practical need and list them in `THIRD_PARTY_NOTICES.md`.
- Changes to records or the API need matching tests, `schema.sql` and documentation updates.

## Checks

Run `npm test` and `npm run build`.

## Public repository

Never commit secrets, sync keys, backups or personal data. Keep the
`REPLACE_WITH_D1_DATABASE_ID` placeholder in `wrangler.toml`. Add no third-party artwork. Keep
`llms.txt` and both hosting guides in step with the configuration.

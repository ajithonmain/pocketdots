# Architecture

## Layout

| Path | Contents |
| --- | --- |
| `src/domain` | Types, dates, validation, statistics, local repository, IndexedDB adapter |
| `src/sync` | Sync engine, pairing codes, request limits |
| `src/app` | Services, history router, install prompt |
| `src/screens`, `src/ui`, `src/dots` | Interface and dot drawing |
| `server/api.ts` | The whole API |
| `functions/api/[[path]].ts` | Forwards `/api/*` to the API |
| `tests` | Logic tests and device to device sync tests on an in-memory SQLite |

## Data

Two record kinds, `habit` and `checkin`. Each has `id`, `updatedAt` and `deleted`. Every check-in is
its own record, so any number can exist on one day and two devices adding check-ins never conflict.
A day counts as kept when it has at least one. Deletions are tombstones.

Dates are local calendar days (`YYYY-MM-DD`). Arithmetic uses UTC so daylight saving has no effect.
The theme is stored per device and is not synced.

## Local first

`Repository` holds all records in memory and writes each change through to IndexedDB, together with
a queue of keys still to upload. The interface never waits for the network.

Mobile browsers can leave a database open request unanswered or drop the connection in the
background, so `connection.ts` times out, reopens and retries. A change that still cannot be written
stays queued in memory and is retried. `index.html` shows a splash until the first read finishes.

## Updates

The app looks for a new version on launch, when it returns to the front, when the network returns and
every 30 minutes. A new version downloads and waits, and an alert offers to apply it. If the alert is
ignored, the version applies when the app is put in the background with no sheet open, so typed text
and pairing codes are never lost. Settings shows the version, its build time and a manual check.

## Sync

A vault is identified by a random 256 bit key held by the devices. The server stores only its
SHA-256.

`POST /api/sync` sends up to 200 queued records and the last sequence number seen, and returns up to
500 newer records. The client repeats until both directions are empty. It runs after edits, when the
app comes to the front, when the network returns, and every minute while visible. A Web Lock keeps
one tab syncing at a time.

Conflicts resolve per record: the larger `updatedAt` wins. A local edit is always stamped later than
the version it replaces, so a slow device clock cannot discard an edit made after seeing the other
version. Two offline edits of the same habit keep only the newer one. Pulls are ordered by a server
sequence number, so old edits uploaded late still reach every device.

## Linking devices

The linked device creates an 8 character code, derives an id and an AES-GCM key from it with PBKDF2,
and uploads the encrypted sync key under that id. The new device claims it once within 10 minutes.
The server never receives the code or the plain key in this exchange.

## API

All bodies are JSON. Responses are not cached.

| Route | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | none | Whether a database is bound and a setup code is required |
| `POST /api/vault` | key, optional `X-Setup-Code` | Create a vault |
| `DELETE /api/vault` | key | Erase a vault and its records |
| `POST /api/sync` | key | `{since, changes}` returns `{records, cursor, hasMore}` |
| `PUT /api/pair` | key | `{id, payload}` offer a pairing |
| `POST /api/pair` | none | `{id}` claim a pairing once |

Key auth is `Authorization: Bearer <64 hex characters>`.

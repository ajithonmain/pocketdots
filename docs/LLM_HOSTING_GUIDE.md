# LLM guide: hosting PocketDots on Cloudflare

For AI assistants helping a user deploy their own copy. The human version is
[SELF_HOSTING.md](./SELF_HOSTING.md). If they disagree, trust the repository files
(`wrangler.toml`, `schema.sql`, `server/api.ts`, `package.json`) and current Cloudflare
documentation.

## Rules

1. Never ask for a Cloudflare API token, password, setup code or sync key in chat. The user runs
   `npx wrangler login` and types secrets into Wrangler themselves.
2. Never print or commit sync keys, backups or personal data.
3. Run one command at a time, wait for its output, and stop on errors instead of guessing.
4. Do not quote free plan limits from memory. Check
   https://developers.cloudflare.com/pages/platform/limits/,
   https://developers.cloudflare.com/d1/platform/limits/ and
   https://developers.cloudflare.com/workers/platform/limits/.
5. Confirm before anything destructive: deleting a database or project, or overwriting data.
6. Do not change application source to make hosting work. Only `wrangler.toml` needs editing.
7. Do not say the deployment works until the checks under "Verify" pass. Report what was not checked.

## What is needed

| Piece | Cloudflare product | Notes |
| --- | --- | --- |
| Web app | Pages | Build output `dist` |
| API | Pages Functions | `functions/api/[[path]].ts`, logic in `server/api.ts` |
| Storage | D1 | Binding `DB`, schema in `schema.sql` |
| Optional secret | `SETUP_CODE` | Required to start a new vault when set |

Requirements: Node 22.18 or newer, npm, a Cloudflare account.

## Steps

Ask whether the user wants sync (recommended) or a device-only app. For device-only, remove the
`[[d1_databases]]` block, then run `npm install`, `npx wrangler login` and `npm run deploy`.

With sync:

1. `npm install`
2. `npx wrangler login` (the user approves in the browser)
3. `npx wrangler d1 create pocketdots`
4. Put the printed `database_id` into `wrangler.toml` in place of `REPLACE_WITH_D1_DATABASE_ID`.
   Keep `binding = "DB"` and a single database block.
5. `npm run db:remote` (the `--remote` flag inside this script matters)
6. `npx wrangler pages project create pocketdots --production-branch main`
7. `npm run deploy`
8. Offer `npx wrangler pages secret put SETUP_CODE --project-name pocketdots`, then `npm run deploy`
   again. Explain that without it anyone who finds the address can store their own data in the
   user's database.

If the project name is taken, change `name` in `wrangler.toml` and use the same name in steps 6
and 8. The database name can stay `pocketdots`.

If the user's fork is public, the database ID becomes visible. It is not a credential, but it should
not be part of a pull request to the upstream project.

## Verify

1. `https://<project>.pages.dev/api/health` returns JSON with `"ok":true` and `"sync":true`.
2. The user turns on sync in Settings and sees "Synced just now".
3. A second device links with a pairing code and shows the same habits.
4. A check-in on one device appears on the other.

## Troubleshooting

- `sync: false`: binding `DB` not present in the deployed configuration. Check `wrangler.toml`,
  redeploy.
- HTTP 500 on `/api/vault` or `/api/sync`: tables missing. Run `npm run db:remote`. Logs:
  `npx wrangler pages deployment tail --project-name <name>`.
- HTML returned for `/api/health`: Functions were not uploaded. Deploy with `npm run deploy` from the
  repository root.
- HTTP 403 when turning on sync: setup code mismatch.

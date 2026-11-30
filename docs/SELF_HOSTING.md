# Self-hosting on Cloudflare

You need a Cloudflare account, Node 22.18 or newer, and this repository. Check current free plan
limits in the Cloudflare documentation for Pages, Workers and D1.

## With sync

Run these from the repository root, one at a time.

1. Install and sign in. The browser opens for approval.

   ```sh
   npm install
   npx wrangler login
   ```

2. Create the database.

   ```sh
   npx wrangler d1 create pocketdots
   ```

3. Copy the printed `database_id` into `wrangler.toml`, replacing `REPLACE_WITH_D1_DATABASE_ID`.
   Keep the binding name `DB`. If Wrangler offers to edit the file for you, make sure it does not add
   a second database block.

4. Create the tables.

   ```sh
   npm run db:remote
   ```

5. Create the Pages project, then deploy.

   ```sh
   npx wrangler pages project create pocketdots --production-branch main
   ```

   ```sh
   npm run deploy
   ```

   If the name `pocketdots` is taken, choose another, set it as `name` in `wrangler.toml` and use it in
   the command above.

6. Recommended: require a setup code, so strangers cannot store data on your account. Wrangler asks
   for the value. Use a long random phrase.

   ```sh
   npx wrangler pages secret put SETUP_CODE --project-name pocketdots
   ```

   ```sh
   npm run deploy
   ```

## Verify

1. Open `https://<your-project>.pages.dev/api/health`. Expected:
   `{"ok":true,"sync":true,"setupCode":true}` (`setupCode` is `false` if you skipped step 6).
2. Open the site, add a habit, then in Settings choose Turn on sync. The status shows
   "Synced just now".
3. Tap Link a device. On a second device open the site, go to Settings, type the code.
4. Check in on one device and confirm it appears on the other.

## Install on a phone

- iPhone or iPad: open the site in Safari, tap Share, then Add to Home Screen.
- Android: use Add to home screen in Settings, or the browser menu.

Link sync after installing. On some systems the installed app has separate storage from the browser.

## Without sync

The app also runs as static files, with data kept only in each browser. Delete the `[[d1_databases]]`
block from `wrangler.toml`, then run `npm install` and `npm run deploy`. Settings reports that sync
is not reachable, which is expected.

## Updating

```sh
git pull
npm install
npm run db:remote
npm run deploy
```

`schema.sql` only creates what is missing, so it is safe to run again.

## Custom domain

In the Cloudflare dashboard open the Pages project and add a custom domain. Devices treat a new
address as a new app: export a backup or note your sync key before moving.

## Troubleshooting

| Problem | Likely cause |
| --- | --- |
| `sync` is `false` in health | The D1 binding `DB` is missing from `wrangler.toml` or the project settings |
| Server error when turning on sync | Tables not created: run `npm run db:remote` |
| `/api/health` shows the app page | Deployed without the `functions` folder: use `npm run deploy`, not dashboard upload |
| Setup code is missing or wrong | The value typed in Settings differs from the `SETUP_CODE` secret |
| App does not start on a local network address | Use HTTPS or `localhost`; browsers restrict storage and crypto features elsewhere |

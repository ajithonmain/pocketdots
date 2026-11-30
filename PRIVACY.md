# Privacy

PocketDots has no accounts, analytics, advertising or third-party requests.

## Without sync

Habits and check-ins stay in your browser's storage on your device. Clearing site data removes them.
Export a backup from Settings to keep a copy.

## With sync

Habit names, settings per habit, check-in dates and times are sent to the server you are using and
stored in its D1 database. The data is encrypted in transit (HTTPS) but **not end-to-end
encrypted**: whoever operates that deployment can read it. If you use someone else's deployment, you
are trusting that person.

The server identifies you only by a hash of your random sync key. Cloudflare processes requests as
the hosting provider and keeps its own operational logs.

"Delete cloud copy" in Settings removes your records from the database. Cloudflare may retain backups
for a limited period.

## If you run a deployment for others

You are responsible for their data and for any privacy notice or law that applies to you.

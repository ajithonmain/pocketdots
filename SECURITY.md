# Security

## Reporting

Report vulnerabilities privately through GitHub's security advisory feature on this repository. Do
not include sync keys or personal data.

## Model

- The sync key is the only credential. Anyone holding it can read, change and delete that data. It
  is stored in the browser and is not recoverable by the server.
- Pairing codes work once and expire after 10 minutes.
- Set the `SETUP_CODE` secret to stop strangers creating vaults on your deployment.
- Habit data is not end-to-end encrypted in the database.

## Known limits

- No request rate limiting or per-vault storage quota. A key holder can fill the database. Use
  Cloudflare rate limiting rules if your deployment is open.
- A lost or shared key cannot be rotated in place: delete the cloud copy and turn sync on again.
- Conflict resolution trusts device clocks.

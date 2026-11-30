/*
 * The whole sync API. One Cloudflare Pages Function forwards every /api request here.
 *
 * A "vault" is one person's data. Devices prove access with a random 256 bit key;
 * the database only ever stores its SHA-256 hash.
 */
import { parseRecord } from '../src/domain/records';
import type { SyncRecord } from '../src/domain/types';
import { PUSH_LIMIT, PULL_LIMIT } from '../src/sync/protocol';

export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface Database {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<unknown>;
}

export interface Env {
  DB?: Database;
  /** Optional secret. When set, only people who know it can start a new vault. */
  SETUP_CODE?: string;
}

const MAX_BODY = 256 * 1024;
const PAIR_TTL_SECONDS = 600;
const HEX_64 = /^[a-f0-9]{64}$/;
const PAYLOAD = /^[A-Za-z0-9+/=]{20,400}$/;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const reply = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'Request too large');
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch {
    // Reported below.
  }
  throw new HttpError(400, 'Invalid JSON');
}

async function vaultId(request: Request): Promise<string> {
  const key = request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!key) throw new HttpError(401, 'Sync key required');
  return sha256(key);
}

async function requireVault(db: Database, id: string): Promise<void> {
  const row = await db.prepare('SELECT id FROM vaults WHERE id = ?').bind(id).first();
  if (!row) throw new HttpError(404, 'No synced data for this key');
}

async function createVault(request: Request, env: Env, db: Database): Promise<Response> {
  const id = await vaultId(request);
  const existing = await db.prepare('SELECT id FROM vaults WHERE id = ?').bind(id).first();
  if (!existing) {
    if (env.SETUP_CODE) {
      const given = request.headers.get('X-Setup-Code') ?? '';
      if ((await sha256(given)) !== (await sha256(env.SETUP_CODE))) {
        throw new HttpError(403, 'Setup code is missing or wrong');
      }
    }
    await db
      .prepare('INSERT OR IGNORE INTO vaults (id, seq, created_at) VALUES (?, 0, ?)')
      .bind(id, Date.now())
      .run();
  }
  return reply({ ok: true });
}

async function deleteVault(request: Request, db: Database): Promise<Response> {
  const id = await vaultId(request);
  await db.batch(
    [
      'DELETE FROM records WHERE vault_id = ?',
      'DELETE FROM pairings WHERE vault_id = ?',
      'DELETE FROM vaults WHERE id = ?',
    ].map((sql) => db.prepare(sql).bind(id)),
  );
  return reply({ ok: true });
}

/*
 * Each push gets the next sequence number of the vault. Devices ask for everything
 * after the last number they saw, so late uploads from offline devices are never
 * skipped. For one record the newest `updatedAt` wins.
 */
async function writeRecords(db: Database, id: string, records: SyncRecord[]): Promise<void> {
  await db.batch([
    db.prepare('UPDATE vaults SET seq = seq + 1 WHERE id = ?').bind(id),
    // One statement for the whole push keeps within D1 per request query limits.
    db
      .prepare(
        `INSERT INTO records (vault_id, kind, id, data, updated_at, seq)
         SELECT ?1,
                json_extract(value, '$.kind'),
                json_extract(value, '$.id'),
                value,
                json_extract(value, '$.updatedAt'),
                (SELECT seq FROM vaults WHERE id = ?1)
         FROM json_each(?2)
         WHERE true
         ON CONFLICT (vault_id, kind, id) DO UPDATE
         SET data = excluded.data, updated_at = excluded.updated_at, seq = excluded.seq
         WHERE excluded.updated_at >= records.updated_at`,
      )
      .bind(id, JSON.stringify(records)),
  ]);
}

async function sync(request: Request, db: Database): Promise<Response> {
  const id = await vaultId(request);
  const { since, changes } = await readBody(request);
  if (typeof since !== 'number' || !Number.isSafeInteger(since) || since < 0) {
    throw new HttpError(400, 'Invalid cursor');
  }
  if (!Array.isArray(changes) || changes.length > PUSH_LIMIT) {
    throw new HttpError(400, 'Invalid changes');
  }
  let records: SyncRecord[];
  try {
    records = changes.map(parseRecord);
  } catch {
    throw new HttpError(400, 'Invalid record');
  }

  await requireVault(db, id);
  if (records.length > 0) await writeRecords(db, id, records);

  const { results } = await db
    .prepare(
      'SELECT data, seq FROM records WHERE vault_id = ? AND seq > ? ORDER BY seq LIMIT ?',
    )
    .bind(id, since, PULL_LIMIT + 1)
    .all<{ data: string; seq: number }>();

  // Never split one push across two pages: the cursor could not resume inside it.
  const overflow = results.length > PULL_LIMIT ? results[PULL_LIMIT] : undefined;
  const page = overflow ? results.filter((row) => row.seq < overflow.seq) : results;
  return reply({
    records: page.map((row) => JSON.parse(row.data) as unknown),
    cursor: page.at(-1)?.seq ?? since,
    hasMore: overflow !== undefined,
  });
}

/*
 * Linking a second device. The server never sees the pairing code: it stores an
 * encrypted sync key under an id derived from the code, and hands it out once.
 */
async function offerPairing(request: Request, db: Database): Promise<Response> {
  const vault = await vaultId(request);
  const { id, payload } = await readBody(request);
  if (typeof id !== 'string' || !HEX_64.test(id)) throw new HttpError(400, 'Invalid pairing');
  if (typeof payload !== 'string' || !PAYLOAD.test(payload)) {
    throw new HttpError(400, 'Invalid pairing');
  }
  await requireVault(db, vault);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + PAIR_TTL_SECONDS;
  await db.batch([
    db.prepare('DELETE FROM pairings WHERE expires_at <= ? OR vault_id = ?').bind(now, vault),
    db
      .prepare(
        'INSERT OR REPLACE INTO pairings (id, vault_id, payload, expires_at) VALUES (?, ?, ?, ?)',
      )
      .bind(id, vault, payload, expiresAt),
  ]);
  return reply({ expiresAt });
}

async function claimPairing(request: Request, db: Database): Promise<Response> {
  const { id } = await readBody(request);
  if (typeof id !== 'string' || !HEX_64.test(id)) throw new HttpError(400, 'Invalid pairing');
  const row = await db
    .prepare('DELETE FROM pairings WHERE id = ? AND expires_at > ? RETURNING payload')
    .bind(id, Math.floor(Date.now() / 1000))
    .first<{ payload: string }>();
  if (!row) throw new HttpError(404, 'Code not found or expired');
  return reply({ payload: row.payload });
}

export async function handleApi(request: Request, env: Env): Promise<Response> {
  const route = `${request.method} ${new URL(request.url).pathname.replace(/\/$/, '')}`;
  try {
    if (route === 'GET /api/health') {
      return reply({ ok: true, sync: Boolean(env.DB), setupCode: Boolean(env.SETUP_CODE) });
    }
    const db = env.DB;
    if (!db) throw new HttpError(503, 'Sync is not set up on this server');
    switch (route) {
      case 'POST /api/vault':
        return await createVault(request, env, db);
      case 'DELETE /api/vault':
        return await deleteVault(request, db);
      case 'POST /api/sync':
        return await sync(request, db);
      case 'PUT /api/pair':
        return await offerPairing(request, db);
      case 'POST /api/pair':
        return await claimPairing(request, db);
      default:
        return reply({ error: 'Not found' }, 404);
    }
  } catch (error) {
    if (error instanceof HttpError) return reply({ error: error.message }, error.status);
    // Never log request contents; they hold private data.
    console.error('API failure on', route);
    return reply({ error: 'Server error' }, 500);
  }
}

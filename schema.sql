-- One row per person. `id` is the SHA-256 of their private sync key.
CREATE TABLE IF NOT EXISTS vaults (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Habits and check-ins. `updated_at` is the device clock and decides which
-- version wins; `seq` is assigned by the server and drives incremental sync.
CREATE TABLE IF NOT EXISTS records (
  vault_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  seq INTEGER NOT NULL,
  PRIMARY KEY (vault_id, kind, id)
);
CREATE INDEX IF NOT EXISTS records_by_seq ON records (vault_id, seq);

-- Short lived, single use device linking offers.
CREATE TABLE IF NOT EXISTS pairings (
  id TEXT PRIMARY KEY,
  vault_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

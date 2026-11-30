import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import type { Database, Statement } from '../server/api';
import { recordKey } from '../src/domain/records';
import { defaultMeta, Repository, type Persistence, type Stored } from '../src/domain/repository';
import { ALL_DAYS, type HabitFields } from '../src/domain/types';

export const fields = (overrides: Partial<HabitFields> = {}): HabitFields => ({
  name: 'Read',
  icon: 'book',
  tone: 'dark',
  startDate: '2026-11-01',
  endDate: null,
  activeDays: [...ALL_DAYS],
  ...overrides,
});

export function memoryPersistence(): Persistence & { broken: boolean } {
  const records = new Map<string, Stored['records'][number]>();
  const dirty = new Set<string>();
  let meta = defaultMeta();
  return {
    broken: false,
    async load() {
      return structuredClone({ records: [...records.values()], dirty: [...dirty], meta });
    },
    async save(change) {
      if (this.broken) throw new Error('full');
      if (change.clear) {
        records.clear();
        dirty.clear();
      }
      change.put?.forEach((record) => records.set(recordKey(record), structuredClone(record)));
      change.clean?.forEach((key) => dirty.delete(key));
      change.dirty?.forEach((key) => dirty.add(key));
      if (change.meta) meta = structuredClone(change.meta);
    },
  };
}

export async function memoryRepository(
  persistence = memoryPersistence(),
  now: () => number = Date.now,
) {
  const repository = new Repository(persistence, now);
  await repository.load();
  return { repository, persistence };
}

/** Enough of the Cloudflare D1 interface, backed by the SQLite built into Node. */
export function testDatabase(): Database {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));

  const statement = (sql: string, values: SQLInputValue[] = []): Statement => {
    // node:sqlite binds numbered parameters (?1) by name.
    const numbered = /\?\d/.test(sql);
    const args = (): [never] =>
      (numbered
        ? [Object.fromEntries(values.map((value, index) => [`?${index + 1}`, value]))]
        : values) as unknown as [never];
    const execute = () => sqlite.prepare(sql);
    return {
      bind: (...next) => statement(sql, next as SQLInputValue[]),
      first: async <T>() => (execute().get(...args()) as T | undefined) ?? null,
      all: async <T>() => ({ results: execute().all(...args()) as T[] }),
      run: async () => ({ meta: { changes: Number(execute().run(...args()).changes) } }),
    };
  };

  return {
    prepare: (sql) => statement(sql),
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        for (const item of statements) await item.run();
        sqlite.exec('COMMIT');
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

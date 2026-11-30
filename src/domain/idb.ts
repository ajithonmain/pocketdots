import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { parseRecord, recordKey } from './records';
import { defaultMeta, type Meta, type Persistence } from './repository';
import type { SyncRecord } from './types';

interface Schema extends DBSchema {
  records: { key: string; value: SyncRecord };
  dirty: { key: string; value: true };
  meta: { key: 'meta'; value: Meta };
}

export function indexedDBPersistence(name = 'pocketdots'): Persistence {
  let opening: Promise<IDBPDatabase<Schema>> | null = null;
  const open = () =>
    (opening ??= openDB<Schema>(name, 1, {
      upgrade(db) {
        db.createObjectStore('records');
        db.createObjectStore('dirty');
        db.createObjectStore('meta');
      },
    }));

  return {
    async load() {
      const db = await open();
      const [records, dirty, meta] = await Promise.all([
        db.getAll('records'),
        db.getAllKeys('dirty'),
        db.get('meta', 'meta'),
      ]);
      return { records: records.map(parseRecord), dirty, meta: meta ?? defaultMeta() };
    },

    async save({ put = [], dirty = [], clean = [], meta, clear }) {
      const db = await open();
      const transaction = db.transaction(['records', 'dirty', 'meta'], 'readwrite');
      const records = transaction.objectStore('records');
      const queue = transaction.objectStore('dirty');
      const writes: Promise<unknown>[] = [];
      if (clear) writes.push(records.clear(), queue.clear());
      writes.push(...put.map((record) => records.put(record, recordKey(record))));
      writes.push(...clean.map((key) => queue.delete(key)));
      writes.push(...dirty.map((key) => queue.put(true, key)));
      if (meta) writes.push(transaction.objectStore('meta').put(meta, 'meta'));
      await Promise.all([...writes, transaction.done]);
    },
  };
}

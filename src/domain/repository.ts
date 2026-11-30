/*
 * The local database is the source of truth. All records are held in memory for
 * instant reads and written through to a persistence adapter.
 */
import { recordKey } from './records';
import {
  type CheckIn,
  type Habit,
  type HabitFields,
  type HabitView,
  type ISODate,
  type SyncRecord,
  type Theme,
} from './types';

export interface Meta {
  theme: Theme;
  /** Private sync key. Null while this device is not syncing. */
  vaultKey: string | null;
  /** Server sequence number already received. */
  cursor: number;
  lastSyncedAt: number | null;
}

export const defaultMeta = (): Meta => ({
  theme: 'dark',
  vaultKey: null,
  cursor: 0,
  lastSyncedAt: null,
});

export interface Stored {
  records: SyncRecord[];
  /** Keys of records that still have to be uploaded. */
  dirty: string[];
  meta: Meta;
}

export interface Change {
  put?: SyncRecord[];
  dirty?: string[];
  clean?: string[];
  meta?: Meta;
  /** Remove every stored record before applying the rest. */
  clear?: boolean;
}

export interface Persistence {
  load(): Promise<Stored>;
  save(change: Change): Promise<void>;
}

export interface Snapshot {
  habits: HabitView[];
  meta: Meta;
  pending: number;
  /** Set when the device could not save. */
  problem: string | null;
}

export class Repository {
  private records = new Map<string, SyncRecord>();
  private dirty = new Set<string>();
  private meta = defaultMeta();
  private problem: string | null = null;
  private snapshot: Snapshot = { habits: [], meta: this.meta, pending: 0, problem: null };
  private listeners = new Set<() => void>();
  private editListeners = new Set<() => void>();
  private writes: Promise<void> = Promise.resolve();
  /** Changes the device has not accepted yet, oldest first. */
  private unsaved: Change[] = [];

  constructor(
    private readonly persistence: Persistence,
    private readonly now: () => number = Date.now,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  async load(): Promise<void> {
    if (this.unsaved.length > 0) {
      this.commit();
      await this.writes;
      // Memory is ahead of the database, so reading it back would lose changes.
      if (this.unsaved.length > 0) return;
    }
    // Read again if something was written while reading, so no edit is lost.
    let writes: Promise<void>;
    let stored: Stored;
    do {
      writes = this.writes;
      await writes;
      stored = await this.persistence.load();
    } while (writes !== this.writes);
    this.records = new Map(stored.records.map((record) => [recordKey(record), record]));
    this.dirty = new Set(stored.dirty);
    this.meta = { ...defaultMeta(), ...stored.meta };
    this.publish();
  }

  getSnapshot = (): Snapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Called after the person changes something, not after a sync. */
  onEdit(listener: () => void): () => void {
    this.editListeners.add(listener);
    return () => this.editListeners.delete(listener);
  }

  /** Resolves once everything changed so far has been written. */
  flushed(): Promise<void> {
    return this.writes;
  }

  allRecords(): SyncRecord[] {
    return [...this.records.values()];
  }

  // Edits made on this device.

  createHabit(fields: HabitFields): string {
    const id = this.newId();
    this.edit([
      {
        ...fields,
        kind: 'habit',
        id,
        createdAt: this.now(),
        archivedAt: null,
        updatedAt: 0,
        deleted: false,
      },
    ]);
    return id;
  }

  updateHabit(id: string, changes: Partial<HabitFields> & { archivedAt?: number | null }): void {
    const habit = this.habit(id);
    if (habit) this.edit([{ ...habit, ...changes }]);
  }

  deleteHabit(id: string): void {
    const habit = this.habit(id);
    if (!habit) return;
    const checkIns = this.allRecords().filter(
      (record): record is CheckIn =>
        record.kind === 'checkin' && record.habitId === id && !record.deleted,
    );
    this.edit([habit, ...checkIns].map((record) => ({ ...record, deleted: true })));
  }

  addCheckIn(habitId: string, date: ISODate): string {
    const id = this.newId();
    this.edit([
      { kind: 'checkin', id, habitId, date, at: this.now(), updatedAt: 0, deleted: false },
    ]);
    return id;
  }

  removeCheckIn(id: string): void {
    const record = this.records.get(`checkin:${id}`);
    if (record && !record.deleted) this.edit([{ ...record, deleted: true }]);
  }

  /**
   * Merges a backup file. Newer local edits are kept, but anything deleted since
   * the backup was made is restored.
   */
  importRecords(incoming: SyncRecord[]): number {
    const newer: SyncRecord[] = [];
    const restored: SyncRecord[] = [];
    for (const record of incoming) {
      const local = this.records.get(recordKey(record));
      if (local?.deleted && !record.deleted) restored.push(record);
      else if (!local || record.updatedAt > local.updatedAt) newer.push(record);
    }
    this.put(newer, newer.map(recordKey), []);
    // Stamped as new edits so the restore also wins on other devices.
    this.edit(restored);
    return newer.length + restored.length;
  }

  setTheme(theme: Theme): void {
    this.setMeta({ theme });
  }

  /** Erases this device only. The cloud copy is untouched. */
  clear(): void {
    this.records.clear();
    this.dirty.clear();
    this.meta = { ...defaultMeta(), theme: this.meta.theme };
    this.commit({ clear: true, meta: this.meta });
  }

  // Used by the sync engine.

  connect(vaultKey: string): void {
    const keys = [...this.records.keys()];
    keys.forEach((key) => this.dirty.add(key));
    this.meta = { ...this.meta, vaultKey, cursor: 0, lastSyncedAt: null };
    this.commit({ dirty: keys, meta: this.meta });
  }

  disconnect(): void {
    this.setMeta({ vaultKey: null, cursor: 0, lastSyncedAt: null });
  }

  pendingRecords(limit: number): SyncRecord[] {
    const batch: SyncRecord[] = [];
    for (const key of this.dirty) {
      if (batch.length === limit) break;
      const record = this.records.get(key);
      if (record) batch.push(record);
    }
    return batch;
  }

  applySync(sent: SyncRecord[], received: SyncRecord[], cursor: number): void {
    const clean = new Set<string>();
    // A record edited again while the request was in flight stays queued.
    for (const record of sent) {
      const key = recordKey(record);
      if (this.records.get(key)?.updatedAt === record.updatedAt) clean.add(key);
    }
    const put: SyncRecord[] = [];
    for (const record of received) {
      const key = recordKey(record);
      const local = this.records.get(key);
      if (local && local.updatedAt > record.updatedAt) continue;
      if (local && record.updatedAt > local.updatedAt) clean.add(key);
      put.push(record);
    }
    this.meta = { ...this.meta, cursor, lastSyncedAt: this.now() };
    this.put(put, [], [...clean], this.meta);
  }

  // Internals.

  private habit(id: string): Habit | undefined {
    const record = this.records.get(`habit:${id}`);
    return record?.kind === 'habit' && !record.deleted ? record : undefined;
  }

  /** Stamps and queues local changes. */
  private edit(changed: SyncRecord[]): void {
    const stamped = changed.map((record) => {
      // Always later than the version being replaced, even if this clock runs behind.
      const previous = this.records.get(recordKey(record))?.updatedAt ?? 0;
      return { ...record, updatedAt: Math.max(this.now(), previous + 1) };
    });
    this.put(stamped, stamped.map(recordKey), []);
    this.editListeners.forEach((listener) => listener());
  }

  private put(records: SyncRecord[], dirty: string[], clean: string[], meta?: Meta): void {
    records.forEach((record) => this.records.set(recordKey(record), record));
    clean.forEach((key) => this.dirty.delete(key));
    dirty.forEach((key) => this.dirty.add(key));
    this.commit({ put: records, dirty, clean, meta });
  }

  private setMeta(changes: Partial<Meta>): void {
    this.meta = { ...this.meta, ...changes };
    this.commit({ meta: this.meta });
  }

  /** Writes in order. A failed change stays queued and is tried again later. */
  private commit(change?: Change): void {
    if (change) this.unsaved.push(change);
    this.writes = this.writes
      .then(async () => {
        let next: Change | undefined;
        while ((next = this.unsaved[0])) {
          await this.persistence.save(next);
          this.unsaved.shift();
        }
      })
      .then(
        () => {
          if (this.problem !== null) {
            this.problem = null;
            this.publish();
          }
        },
        () => {
          this.problem = 'Changes are not being saved. Device storage is full or blocked.';
          this.publish();
        },
      );
    this.publish();
  }

  private publish(): void {
    const days = new Map<string, Map<ISODate, CheckIn[]>>();
    const checkIns = this.allRecords()
      .filter((record): record is CheckIn => record.kind === 'checkin' && !record.deleted)
      .sort((a, b) => a.at - b.at);
    for (const checkIn of checkIns) {
      let byDate = days.get(checkIn.habitId);
      if (!byDate) days.set(checkIn.habitId, (byDate = new Map()));
      const list = byDate.get(checkIn.date);
      if (list) list.push(checkIn);
      else byDate.set(checkIn.date, [checkIn]);
    }
    const habits = this.allRecords()
      .filter((record): record is Habit => record.kind === 'habit' && !record.deleted)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
      .map((habit) => ({ ...habit, days: days.get(habit.id) ?? new Map() }));
    this.snapshot = { habits, meta: this.meta, pending: this.dirty.size, problem: this.problem };
    this.listeners.forEach((listener) => listener());
  }
}

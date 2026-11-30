/*
 * Validation shared by the app (backups, sync responses) and the API (pushes).
 * Nothing from storage or the network is trusted until it passes through here.
 */
import { isHabitDate } from './dates';
import { ALL_DAYS, HABIT_ICONS, TONES, type SyncRecord } from './types';

export const NAME_LIMIT = 40;
const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export const recordKey = (record: Pick<SyncRecord, 'kind' | 'id'>): string =>
  `${record.kind}:${record.id}`;

const isRecordObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isId = (value: unknown): value is string =>
  typeof value === 'string' && ID_PATTERN.test(value);

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  list.includes(value as T);

/** Returns a clean copy holding only known fields. Throws when anything is invalid. */
export function parseRecord(value: unknown): SyncRecord {
  if (!isRecordObject(value)) throw new TypeError('Record is not an object');
  const { kind, id, updatedAt, deleted } = value;
  if (!isId(id) || !isTime(updatedAt) || typeof deleted !== 'boolean') {
    throw new TypeError('Record is missing its sync fields');
  }

  if (kind === 'checkin') {
    const { habitId, date, at } = value;
    if (!isId(habitId) || !isHabitDate(date) || !isTime(at)) throw new TypeError('Invalid check-in');
    return { kind, id, updatedAt, deleted, habitId, date, at };
  }

  if (kind === 'habit') {
    const { name, icon, tone, startDate, endDate, activeDays, createdAt, archivedAt } = value;
    if (
      typeof name !== 'string' ||
      !oneOf(HABIT_ICONS, icon) ||
      !oneOf(TONES, tone) ||
      !isHabitDate(startDate) ||
      !(endDate === null || isHabitDate(endDate)) ||
      !Array.isArray(activeDays) ||
      !isTime(createdAt) ||
      !(archivedAt === null || isTime(archivedAt))
    ) {
      throw new TypeError('Invalid habit');
    }
    return {
      kind,
      id,
      updatedAt,
      deleted,
      name: name.slice(0, NAME_LIMIT),
      icon,
      tone,
      startDate,
      endDate,
      activeDays: ALL_DAYS.filter((day) => activeDays.includes(day)),
      createdAt,
      archivedAt,
    };
  }

  throw new TypeError('Unknown record kind');
}

export interface Backup {
  app: 'pocketdots';
  version: 1;
  records: SyncRecord[];
}

export const toBackup = (records: Iterable<SyncRecord>): Backup => ({
  app: 'pocketdots',
  version: 1,
  records: [...records],
});

export function parseBackup(value: unknown): SyncRecord[] {
  if (
    !isRecordObject(value) ||
    value.app !== 'pocketdots' ||
    value.version !== 1 ||
    !Array.isArray(value.records)
  ) {
    throw new TypeError('Not a PocketDots backup');
  }
  return value.records.map(parseRecord);
}

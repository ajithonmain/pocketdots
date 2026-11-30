import { describe, expect, it } from 'vitest';
import { addDays, dateRange, diffDays, isISODate, monthEnd, weekDates, weekdayOf } from '../src/domain/dates';
import { parseBackup, parseRecord, toBackup } from '../src/domain/records';
import { canCheckIn, habitStats, historyDots, overview, statusOn } from '../src/domain/stats';
import { HABIT_ICONS, type HabitFields } from '../src/domain/types';
import { ICON_BITMAPS } from '../src/dots/icons';
import { fields, memoryRepository } from './helpers';

async function setup(overrides: Partial<HabitFields> = {}, dates: string[] = []) {
  const { repository } = await memoryRepository();
  const id = repository.createHabit(fields(overrides));
  dates.forEach((date) => repository.addCheckIn(id, date));
  const habit = () => repository.getSnapshot().habits.find((h) => h.id === id)!;
  return { repository, id, habit };
}

describe('dates', () => {
  it('crosses month, year and leap day boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(diffDays('2026-03-28', '2026-03-30')).toBe(2);
    expect(monthEnd('2026-02-10')).toBe('2026-02-28');
  });

  it('counts Monday as the first weekday', () => {
    expect(weekdayOf('2026-11-30')).toBe(1);
    expect(weekdayOf('2026-12-06')).toBe(7);
  });

  it('rejects impossible dates', () => {
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-2-3')).toBe(false);
    expect(dateRange('2026-12-02', '2026-12-01')).toEqual([]);
  });
});

describe('multiple check-ins', () => {
  it('stores every check-in on the same day', async () => {
    const { habit } = await setup({}, ['2026-11-01', '2026-11-01', '2026-11-01']);
    expect(habit().days.get('2026-11-01')).toHaveLength(3);
    expect(habitStats(habit(), '2026-11-01')).toMatchObject({ kept: 1, checkIns: 3 });
  });

  it('removes one check-in without touching the others', async () => {
    const { repository, habit } = await setup({}, ['2026-11-01', '2026-11-01']);
    repository.removeCheckIn(habit().days.get('2026-11-01')![0]!.id);
    expect(habit().days.get('2026-11-01')).toHaveLength(1);
  });

  it('shows the count on the dot', async () => {
    const { habit } = await setup({}, ['2026-11-01', '2026-11-01']);
    expect(historyDots(habit(), '2026-11-01')[0]).toMatchObject({ state: 'done', count: 2 });
  });

  it('removes check-ins together with their habit', async () => {
    const { repository, id } = await setup({}, ['2026-11-01', '2026-11-01']);
    repository.deleteHabit(id);
    expect(repository.getSnapshot().habits).toEqual([]);
    expect(repository.allRecords().every((record) => record.deleted)).toBe(true);
  });
});

describe('statistics', () => {
  it('does not penalise today until it is over', async () => {
    const { habit } = await setup({}, ['2026-11-01']);
    expect(habitStats(habit(), '2026-11-02')).toMatchObject({ kept: 1, elapsed: 1, percent: 100 });
    expect(habitStats(habit(), '2026-11-03').percent).toBe(50);
  });

  it('ignores days that are switched off', async () => {
    const { habit } = await setup({ activeDays: [1, 2, 3, 4, 5], endDate: '2026-11-08' });
    // 1 November 2026 is a Sunday; 2 to 6 are Monday to Friday.
    expect(habitStats(habit(), '2026-11-20').total).toBe(5);
    expect(canCheckIn(habit(), '2026-11-01', '2026-11-20')).toBe(false);
  });

  it('is empty before the habit starts', async () => {
    const { habit } = await setup({ startDate: '2026-12-10' });
    expect(habitStats(habit(), '2026-12-01').kept).toBe(0);
    expect(statusOn(habit(), '2026-12-01')).toBe('upcoming');
  });

  it('summarises across habits', async () => {
    const { repository } = await memoryRepository();
    const read = repository.createHabit(fields({ name: 'Read' }));
    const walk = repository.createHabit(fields({ name: 'Walk', endDate: '2026-11-02' }));
    ['2026-11-02', '2026-11-09', '2026-11-09'].forEach((d) => repository.addCheckIn(read, d));
    ['2026-11-01', '2026-11-02'].forEach((d) => repository.addCheckIn(walk, d));
    expect(overview(repository.getSnapshot().habits, '2026-11-10')).toMatchObject({
      checkInsAllTime: 5,
      daysKept: 4,
      strongestDay: 1,
      mostConsistent: { name: 'Walk', percent: 100 },
      finished: 1,
      onTarget: 1,
    });
  });

  it('handles no habits', () => {
    expect(overview([], '2026-11-10')).toMatchObject({
      consistency: 0,
      strongestDay: null,
      mostConsistent: null,
    });
  });
});

describe('dot windows', () => {
  it('lists the current week from Monday to Sunday', () => {
    // 1 December 2026 is a Tuesday.
    const week = weekDates('2026-12-01');
    expect(week).toHaveLength(7);
    expect(week[0]).toBe('2026-11-30');
    expect(week[6]).toBe('2026-12-06');
  });

  it('shows the whole plan for a time bound habit', async () => {
    const { habit } = await setup({ endDate: '2026-11-30' });
    expect(historyDots(habit(), '2026-11-03')).toHaveLength(30);
  });
});

describe('saved data', () => {
  it('survives a reload', async () => {
    const { repository, persistence } = await memoryRepository();
    repository.addCheckIn(repository.createHabit(fields()), '2026-11-01');
    await repository.flushed();
    const reopened = await memoryRepository(persistence);
    expect(reopened.repository.getSnapshot().habits[0]?.days.size).toBe(1);
    expect(reopened.repository.getSnapshot().pending).toBe(2);
  });

  it('reports a failed save', async () => {
    const { repository, persistence } = await memoryRepository();
    persistence.broken = true;
    repository.createHabit(fields());
    await repository.flushed();
    expect(repository.getSnapshot().problem).toMatch(/not being saved/);
  });

  it('keeps changes that could not be saved and writes them later', async () => {
    const { repository, persistence } = await memoryRepository();
    persistence.broken = true;
    const id = repository.createHabit(fields());
    repository.updateHabit(id, { name: 'Walk' });
    // Reading the database again must not throw the unsaved edits away.
    await repository.load();
    expect(repository.getSnapshot().habits[0]?.name).toBe('Walk');

    persistence.broken = false;
    await repository.load();
    expect(repository.getSnapshot().problem).toBeNull();
    const reopened = await memoryRepository(persistence);
    expect(reopened.repository.getSnapshot().habits[0]?.name).toBe('Walk');
  });

  it('round trips through a backup', async () => {
    const { repository } = await setup({}, ['2026-11-01']);
    const file = JSON.parse(JSON.stringify(toBackup(repository.allRecords()))) as unknown;
    const target = await memoryRepository();
    expect(target.repository.importRecords(parseBackup(file))).toBe(2);
    expect(target.repository.importRecords(parseBackup(file))).toBe(0);
    expect(target.repository.getSnapshot().habits[0]?.days.size).toBe(1);
  });

  it('restores a deleted habit from a backup', async () => {
    const { repository, id } = await setup({}, ['2026-11-01']);
    const file = parseBackup(JSON.parse(JSON.stringify(toBackup(repository.allRecords()))));
    repository.deleteHabit(id);
    expect(repository.importRecords(file)).toBe(2);
    expect(repository.getSnapshot().habits[0]?.days.size).toBe(1);
  });

  it('rejects dates outside the supported range', () => {
    expect(() =>
      parseRecord({
        kind: 'checkin',
        id: 'x',
        habitId: 'y',
        date: '0002-01-01',
        at: 1,
        updatedAt: 1,
        deleted: false,
      }),
    ).toThrow();
  });

  it('rejects foreign or damaged files', () => {
    expect(() => parseBackup({ records: [] })).toThrow();
    expect(() => parseRecord({ kind: 'habit', id: 'x' })).toThrow();
    expect(() =>
      parseRecord({
        kind: 'checkin',
        id: 'x',
        habitId: 'y',
        date: 'soon',
        at: 1,
        updatedAt: 1,
        deleted: false,
      }),
    ).toThrow();
  });
});

describe('icons', () => {
  it('has one 11 by 11 drawing for every choice', () => {
    expect(new Set(HABIT_ICONS).size).toBe(HABIT_ICONS.length);
    expect(Object.keys(ICON_BITMAPS).sort()).toEqual([...HABIT_ICONS].sort());
    for (const bitmap of Object.values(ICON_BITMAPS)) {
      expect(bitmap.join('\n')).toMatch(/^([.#]{11}\n){10}[.#]{11}$/);
    }
  });
});

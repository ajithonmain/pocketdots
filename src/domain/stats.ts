import { dateRange, maxDate, monthStart, weekdayOf } from './dates';
import type { HabitView, ISODate, Weekday } from './types';

/** Share of scheduled days that must be kept for a finished habit to count as on target. */
export const TARGET_RATIO = 0.8;

export type DotState = 'done' | 'missed' | 'ahead' | 'off';

export interface Dot {
  date: ISODate;
  state: DotState;
  /** Check-ins logged on the day. */
  count: number;
  isToday: boolean;
}

export type HabitStatus = 'due' | 'rest' | 'upcoming' | 'ended';

export const isScheduled = (habit: HabitView, date: ISODate): boolean =>
  date >= habit.startDate &&
  (habit.endDate === null || date <= habit.endDate) &&
  habit.activeDays.includes(weekdayOf(date));

export const countOn = (habit: HabitView, date: ISODate): number =>
  habit.days.get(date)?.length ?? 0;

/** A day accepts check-ins once it has arrived and the habit was scheduled on it. */
export const canCheckIn = (habit: HabitView, date: ISODate, today: ISODate): boolean =>
  date <= today && isScheduled(habit, date);

export function statusOn(habit: HabitView, today: ISODate): HabitStatus {
  if (today < habit.startDate) return 'upcoming';
  if (habit.endDate !== null && today > habit.endDate) return 'ended';
  return isScheduled(habit, today) ? 'due' : 'rest';
}

export function dotFor(habit: HabitView, date: ISODate, today: ISODate): Dot {
  const isToday = date === today;
  if (!isScheduled(habit, date)) return { date, state: 'off', count: 0, isToday };
  const count = date <= today ? countOn(habit, date) : 0;
  if (count > 0) return { date, state: 'done', count, isToday };
  return { date, state: date < today ? 'missed' : 'ahead', count, isToday };
}

export interface HabitStats {
  /** Scheduled days with at least one check-in. */
  kept: number;
  /** Scheduled days in the whole plan, or up to today when open ended. */
  total: number;
  /** Scheduled days that can be judged: past days, plus today once kept. */
  elapsed: number;
  /** Every check-in on a counted day, repeats included. */
  checkIns: number;
  /** Whole percent of judged days that were kept. */
  percent: number;
}

const toPercent = (part: number, whole: number): number =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);

export function habitStats(habit: HabitView, today: ISODate): HabitStats {
  const last = habit.endDate ?? maxDate(today, habit.startDate);
  let kept = 0;
  let total = 0;
  let elapsed = 0;
  let checkIns = 0;
  for (const date of dateRange(habit.startDate, last)) {
    if (!isScheduled(habit, date)) continue;
    total += 1;
    const count = date <= today ? countOn(habit, date) : 0;
    if (count > 0) kept += 1;
    if (date < today || count > 0) elapsed += 1;
    checkIns += count;
  }
  return { kept, total, elapsed, checkIns, percent: toPercent(kept, elapsed) };
}

/** Every dot from the start of the habit to its end date, or to today. */
export function historyDots(habit: HabitView, today: ISODate): Dot[] {
  const last = habit.endDate ?? maxDate(today, habit.startDate);
  return dateRange(habit.startDate, last).map((date) => dotFor(habit, date, today));
}

export interface DayLoad {
  date: ISODate;
  scheduled: number;
  kept: number;
}

export function dayLoad(habits: readonly HabitView[], date: ISODate): DayLoad {
  const scheduled = habits.filter((habit) => isScheduled(habit, date));
  return {
    date,
    scheduled: scheduled.length,
    kept: scheduled.filter((habit) => countOn(habit, date) > 0).length,
  };
}

export interface Overview {
  checkInsThisMonth: number;
  checkInsAllTime: number;
  daysKept: number;
  consistency: number;
  strongestDay: Weekday | null;
  mostConsistent: { name: string; percent: number } | null;
  timeBound: number;
  finished: number;
  onTarget: number;
  /** Check-ins per weekday, Monday first. */
  byWeekday: number[];
}

export function overview(habits: readonly HabitView[], today: ISODate): Overview {
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  const thisMonth = monthStart(today);
  let checkInsThisMonth = 0;
  let checkInsAllTime = 0;
  let daysKept = 0;
  let elapsed = 0;
  let mostConsistent: Overview['mostConsistent'] = null;
  let finished = 0;
  let onTarget = 0;

  for (const habit of habits) {
    const stats = habitStats(habit, today);
    checkInsAllTime += stats.checkIns;
    daysKept += stats.kept;
    elapsed += stats.elapsed;
    if (stats.elapsed > 0 && (mostConsistent === null || stats.percent > mostConsistent.percent)) {
      mostConsistent = { name: habit.name, percent: stats.percent };
    }
    if (habit.endDate !== null && habit.endDate < today) {
      finished += 1;
      if (stats.total > 0 && stats.kept / stats.total >= TARGET_RATIO) onTarget += 1;
    }
    for (const [date, list] of habit.days) {
      if (!canCheckIn(habit, date, today)) continue;
      const slot = weekdayOf(date) - 1;
      byWeekday[slot] = (byWeekday[slot] ?? 0) + list.length;
      if (date >= thisMonth) checkInsThisMonth += list.length;
    }
  }

  const best = Math.max(...byWeekday);
  return {
    checkInsThisMonth,
    checkInsAllTime,
    daysKept,
    consistency: toPercent(daysKept, elapsed),
    strongestDay: best > 0 ? ((byWeekday.indexOf(best) + 1) as Weekday) : null,
    mostConsistent,
    timeBound: habits.filter((habit) => habit.endDate !== null).length,
    finished,
    onTarget,
    byWeekday,
  };
}

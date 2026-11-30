import type { ISODate, Weekday } from './types';

const DAY_MS = 86_400_000;
const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number): string => String(value).padStart(2, '0');

/** Calendar date of a moment in the device's time zone. */
export function toISO(date: Date): ISODate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/*
 * All arithmetic runs on UTC midnight so daylight saving changes can never
 * produce a 23 or 25 hour "day".
 */
function toUTC(iso: ISODate): number {
  const match = ISO_PATTERN.exec(iso);
  if (!match) throw new RangeError(`Invalid date: ${iso}`);
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function fromUTC(ms: number): ISODate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isISODate(value: unknown): value is ISODate {
  return typeof value === 'string' && ISO_PATTERN.test(value) && fromUTC(toUTC(value)) === value;
}

/** Dates a habit may use. Guards against mistyped years creating endless histories. */
export const EARLIEST_DATE = '2000-01-01';
export const LATEST_DATE = '2100-12-31';

export const isHabitDate = (value: unknown): value is ISODate =>
  isISODate(value) && value >= EARLIEST_DATE && value <= LATEST_DATE;

export function addDays(iso: ISODate, amount: number): ISODate {
  return fromUTC(toUTC(iso) + amount * DAY_MS);
}

/** Number of days from `from` to `to`. Negative when `to` is earlier. */
export function diffDays(from: ISODate, to: ISODate): number {
  return Math.round((toUTC(to) - toUTC(from)) / DAY_MS);
}

/** Every date from `from` to `to`, both included. Empty when `to` is earlier. */
export function dateRange(from: ISODate, to: ISODate): ISODate[] {
  const length = diffDays(from, to) + 1;
  return Array.from({ length: Math.max(0, length) }, (_, index) => addDays(from, index));
}

export function weekdayOf(iso: ISODate): Weekday {
  return (((new Date(toUTC(iso)).getUTCDay() + 6) % 7) + 1) as Weekday;
}

export const minDate = (a: ISODate, b: ISODate): ISODate => (a < b ? a : b);
export const maxDate = (a: ISODate, b: ISODate): ISODate => (a > b ? a : b);

/** Monday to Sunday of the week containing `iso`. */
export function weekDates(iso: ISODate): ISODate[] {
  const monday = addDays(iso, 1 - weekdayOf(iso));
  return dateRange(monday, addDays(monday, 6));
}

/** First day of the month containing `iso`. */
export const monthStart = (iso: ISODate): ISODate => `${iso.slice(0, 7)}-01`;

export function monthEnd(iso: ISODate): ISODate {
  const [year, month] = [Number(iso.slice(0, 4)), Number(iso.slice(5, 7))];
  return fromUTC(Date.UTC(year, month, 0));
}

export function formatDate(iso: ISODate, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(toUTC(iso));
}

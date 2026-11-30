import { addDays, formatDate } from '../domain/dates';
import type { HabitIcon, Tone, Weekday } from '../domain/types';

/** 5 January 2026 is a Monday. */
export const weekdayName = (day: Weekday, style: 'long' | 'short' | 'narrow'): string =>
  formatDate(addDays('2026-01-05', day - 1), { weekday: style });

export const TONE_NAMES: Record<Tone, string> = {
  dark: 'Black',
  light: 'White',
  red: 'Red',
  grey: 'Grey',
};

export const SUGGESTIONS: { name: string; icon: HabitIcon }[] = [
  { name: 'Drink water', icon: 'drop' },
  { name: 'Exercise', icon: 'run' },
  { name: 'Read', icon: 'book' },
  { name: 'Meditate', icon: 'lotus' },
  { name: 'Sleep early', icon: 'moon' },
  { name: 'Walk', icon: 'walk' },
  { name: 'Journal', icon: 'pen' },
  { name: 'Vitamins', icon: 'pill' },
  { name: 'Save money', icon: 'coin' },
  { name: 'Eat healthy', icon: 'food' },
];

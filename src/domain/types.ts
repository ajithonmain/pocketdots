/** Local calendar date, formatted YYYY-MM-DD. */
export type ISODate = string;

/** Monday = 1 ... Sunday = 7. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const ALL_DAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export const TONES = ['dark', 'light', 'red', 'grey'] as const;
export type Tone = (typeof TONES)[number];

export const THEMES = ['dark', 'light', 'system'] as const;
export type Theme = (typeof THEMES)[number];

export const ICON_GROUPS = [
  {
    name: 'Health',
    icons: [
      'drop',
      'pill',
      'heart',
      'moon',
      'bed',
      'tooth',
      'shower',
      'apple',
      'food',
      'scale',
      'medical',
      'no-smoking',
    ],
  },
  {
    name: 'Fitness',
    icons: [
      'run',
      'walk',
      'dumbbell',
      'bike',
      'swim',
      'mountain',
      'ball',
      'flame',
      'timer',
      'trophy',
      'bolt',
      'target',
    ],
  },
  {
    name: 'Mind',
    icons: [
      'lotus',
      'book',
      'pen',
      'brain',
      'bulb',
      'graduation',
      'globe',
      'chat',
      'music',
      'brush',
      'camera',
      'eye',
    ],
  },
  {
    name: 'Home',
    icons: [
      'home',
      'cup',
      'leaf',
      'plant',
      'paw',
      'cart',
      'shirt',
      'trash',
      'phone',
      'car',
      'key',
      'mail',
    ],
  },
  {
    name: 'Work',
    icons: [
      'laptop',
      'briefcase',
      'code',
      'calendar',
      'chart',
      'clock',
      'coin',
      'wallet',
      'check',
      'ring',
      'pin',
      'star',
    ],
  },
  {
    name: 'Fun',
    icons: [
      'sun',
      'smile',
      'game',
      'headphones',
      'tv',
      'gift',
      'plane',
      'cloud',
      'umbrella',
      'snow',
      'moon-star',
      'flower',
    ],
  },
] as const;

export type HabitIcon = (typeof ICON_GROUPS)[number]['icons'][number];

export const HABIT_ICONS: readonly HabitIcon[] = ICON_GROUPS.flatMap(
  (group): readonly HabitIcon[] => group.icons,
);

export interface HabitFields {
  name: string;
  icon: HabitIcon;
  tone: Tone;
  startDate: ISODate;
  endDate: ISODate | null;
  activeDays: Weekday[];
}

/** Fields every synced record carries. */
export interface Synced {
  id: string;
  /** Epoch milliseconds. The newest version of a record wins. */
  updatedAt: number;
  /** Deletions are kept as tombstones so they reach other devices. */
  deleted: boolean;
}

export interface Habit extends HabitFields, Synced {
  kind: 'habit';
  createdAt: number;
  archivedAt: number | null;
}

/** One check-in. A habit can have any number of them on the same day. */
export interface CheckIn extends Synced {
  kind: 'checkin';
  habitId: string;
  /** The day the check-in counts for. */
  date: ISODate;
  /** When it was logged, in epoch milliseconds. */
  at: number;
}

export type SyncRecord = Habit | CheckIn;

/** A habit together with its live check-ins grouped by day, oldest first. */
export interface HabitView extends Habit {
  days: ReadonlyMap<ISODate, readonly CheckIn[]>;
}

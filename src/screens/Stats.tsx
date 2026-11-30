import type { Router } from '../app/router';
import { dateRange, formatDate, monthEnd, monthStart, weekdayOf } from '../domain/dates';
import { dayLoad, habitStats, historyDots, overview } from '../domain/stats';
import { ALL_DAYS, type HabitView, type ISODate, type Weekday } from '../domain/types';
import { DotGrid, DotIcon, DotText } from '../dots/Dots';
import { weekdayName } from './labels';

const MINI_ROWS = 7;
const MINI_COLUMNS = 14;

export function Stats({
  habits,
  today,
  router,
}: {
  habits: HabitView[];
  today: ISODate;
  router: Router;
}) {
  const summary = overview(habits, today);
  const rows: [string, string][] = [
    ['Days kept', String(summary.daysKept)],
    ['Strongest day', summary.strongestDay ? weekdayName(summary.strongestDay, 'long') : '-'],
    [
      'Most consistent',
      summary.mostConsistent
        ? `${summary.mostConsistent.name} ${summary.mostConsistent.percent}%`
        : '-',
    ],
    ['Time-bound habits', String(summary.timeBound)],
    ['Finished on target', `${summary.onTarget} / ${summary.finished}`],
  ];

  return (
    <>
      <header className="page-header">
        <h1>
          <DotText text="Stats" size={28} />
        </h1>
        <p>All habits, counted up</p>
      </header>

      <div className="bento bento-two">
        <div className="tile tile-circle tile-light">
          <DotText text={`${summary.consistency}%`} size={34} />
          <span>consistency</span>
        </div>
        <div className="tile tile-circle tile-red">
          <DotText text={String(summary.checkInsAllTime)} size={34} />
          <span>check-ins</span>
        </div>
      </div>

      <MonthTile habits={habits} today={today} total={summary.checkInsThisMonth} />

      <div className="tile tile-wide tile-light weekdays" aria-label="Check-ins by weekday">
        {ALL_DAYS.map((day) => (
          <div key={day} className={day === summary.strongestDay ? 'is-best' : ''}>
            <span>{weekdayName(day, 'short')}</span>
            <strong>{summary.byWeekday[day - 1]}</strong>
          </div>
        ))}
      </div>

      <dl className="list">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <ul className="cards">
        {habits.map((habit) => (
          <StatRow key={habit.id} habit={habit} today={today} router={router} />
        ))}
      </ul>
    </>
  );
}

/** Dot size shows how much of each day was kept. */
function MonthTile({
  habits,
  today,
  total,
}: {
  habits: HabitView[];
  today: ISODate;
  total: number;
}) {
  const first = monthStart(today);
  const lead = weekdayOf(first) - 1;
  const dates = dateRange(first, monthEnd(today));
  const name = formatDate(today, { month: 'long' });

  return (
    <section className="tile tile-wide tile-dark month">
      <div className="month-head">
        <DotText text={String(total)} size={28} />
        <span>check-ins in {name}</span>
      </div>
      <svg
        viewBox={`0 0 70 ${Math.ceil((lead + dates.length) / 7) * 10}`}
        role="img"
        aria-label={`Daily completion in ${name}`}
      >
        {dates.map((date, index) => {
          const { scheduled, kept } = dayLoad(habits, date);
          const share = scheduled && date <= today ? kept / scheduled : 0;
          const cell = lead + index;
          const x = (cell % 7) * 10 + 5;
          const y = Math.floor(cell / 7) * 10 + 5;
          return (
            <g key={date}>
              <circle
                cx={x}
                cy={y}
                r={share ? 1.4 + share * 2.8 : 0.9}
                className={share ? 'dot dot-done' : 'dot dot-ahead'}
              />
              {date === today && <circle cx={x} cy={y} r={4.6} className="dot-today" />}
            </g>
          );
        })}
      </svg>
    </section>
  );
}

function StatRow({ habit, today, router }: { habit: HabitView; today: ISODate; router: Router }) {
  const stats = habitStats(habit, today);
  const all = historyDots(habit, today);
  // Show whole weeks ending near today, one column per week.
  const todayIndex = all.findIndex((dot) => dot.date >= today);
  const end = todayIndex === -1 ? all.length : todayIndex + 1;
  const dots = all.slice(Math.max(0, end - MINI_ROWS * MINI_COLUMNS), end);
  const frequency =
    habit.activeDays.length === 7
      ? 'All week'
      : habit.activeDays.map((day: Weekday) => weekdayName(day, 'short')).join(', ');

  return (
    <li className={`card tone-${habit.tone}`}>
      <button
        type="button"
        className="card-open"
        aria-label={`Open ${habit.name}`}
        onClick={() => router.open({ kind: 'habit', id: habit.id })}
      />
      <div className="card-top">
        <span className="badge">
          <DotIcon name={habit.icon} size={22} />
        </span>
        <div className="card-title">
          <h2>{habit.name}</h2>
          <p>
            <span>{frequency}</span>
          </p>
        </div>
        <div className="card-score">
          <DotText text={`${stats.kept}/${habit.endDate ? stats.total : stats.elapsed}`} size={15} />
          <span>{stats.checkIns} check-ins</span>
        </div>
      </div>
      <DotGrid
        dots={dots}
        columns={Math.max(18, Math.ceil(dots.length / MINI_ROWS))}
        label={`${habit.name}: ${stats.percent}% consistency`}
      />
    </li>
  );
}

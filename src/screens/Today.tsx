import { useEffect, useRef, useState } from 'react';
import { buzz, repository } from '../app/services';
import type { Router } from '../app/router';
import { formatDate, weekDates } from '../domain/dates';
import { canCheckIn, countOn, dotFor, habitStats, statusOn } from '../domain/stats';
import type { HabitView, ISODate } from '../domain/types';
import { DotIcon, DotText } from '../dots/Dots';
import { Icon } from '../ui/Icon';
import { showUndo } from '../ui/Toast';

export function Today({
  habits,
  today,
  router,
}: {
  habits: HabitView[];
  today: ISODate;
  router: Router;
}) {
  const due = habits.filter((habit) => statusOn(habit, today) === 'due');
  const kept = due.filter((habit) => countOn(habit, today) > 0).length;
  const celebrating = useCelebration(due.length > 0 && kept === due.length, today);

  return (
    <>
      <header className="today-header">
        <div>
          <h1>{formatDate(today, { weekday: 'long' })}</h1>
          <p>{due.length === 0 ? 'Nothing due today' : `${kept} of ${due.length} done today`}</p>
        </div>
        <div className="today-date">
          <DotText text={formatDate(today, { day: 'numeric' })} size={28} />
          <span>{formatDate(today, { month: 'short', year: 'numeric' })}</span>
        </div>
      </header>

      {habits.length === 0 ? (
        <div className="empty">
          <span className="empty-art">
            <DotIcon name="check" size={64} />
          </span>
          <h2>No habits yet</h2>
          <p>Every check-in becomes a dot. Start with one small thing.</p>
          <button
            type="button"
            className="button button-red"
            onClick={() => router.open({ kind: 'name', draft: '' })}
          >
            Add a habit
          </button>
        </div>
      ) : (
        <ul className="cards">
          {habits.map((habit) => (
            <HabitCard key={habit.id} habit={habit} today={today} router={router} />
          ))}
        </ul>
      )}

      {celebrating && <Burst />}
    </>
  );
}

/** One habit with the current week, Monday to Sunday. */
function HabitCard({
  habit,
  today,
  router,
}: {
  habit: HabitView;
  today: ISODate;
  router: Router;
}) {
  const status = statusOn(habit, today);
  const stats = habitStats(habit, today);

  const checkIn = () => {
    buzz();
    const count = countOn(habit, today) + 1;
    const id = repository.addCheckIn(habit.id, today);
    showUndo(count > 1 ? `${habit.name}: ${count} today` : `${habit.name} done`, () =>
      repository.removeCheckIn(id),
    );
  };

  return (
    <li className={`card tone-${habit.tone}`}>
      <button
        type="button"
        className="card-open"
        aria-label={`Open ${habit.name}`}
        onClick={() => router.open({ kind: 'habit', id: habit.id })}
      />
      <div className="card-head">
        <span className="card-icon">
          <DotIcon name={habit.icon} size={24} />
        </span>
        <h2>{habit.name}</h2>
        <span className="card-count" aria-label={`${stats.kept} days kept`}>
          <i />
          {stats.kept}
        </span>
        {status === 'rest' && <span className="chip">Rest day</span>}
        {status === 'upcoming' && (
          <span className="chip">
            Starts {formatDate(habit.startDate, { day: 'numeric', month: 'short' })}
          </span>
        )}
        {status === 'ended' && <span className="chip">Ended</span>}
        {status === 'due' && (
          <button
            type="button"
            className="card-add"
            aria-label={`Add a check-in to ${habit.name} today`}
            onClick={checkIn}
          >
            <Icon name="plus" size={22} />
          </button>
        )}
      </div>

      <ol className="week">
        {weekDates(today).map((date) => {
          const dot = dotFor(habit, date, today);
          const enabled = canCheckIn(habit, date, today);
          const day = formatDate(date, { weekday: 'long' });
          return (
            <li key={date} className={dot.isToday ? 'is-today' : undefined}>
              <button
                type="button"
                disabled={!enabled}
                aria-label={
                  dot.isToday
                    ? `Check in ${habit.name}. ${dot.count} today`
                    : `${habit.name}, ${day}: ${dot.count} check-ins`
                }
                onClick={() =>
                  // Today is one tap. Earlier days open first, to avoid accidents.
                  dot.isToday ? checkIn() : router.open({ kind: 'day', id: habit.id, date })
                }
              >
                {/* Remounting on change replays the pop animation. */}
                <span key={dot.count} className={`week-dot is-${dot.state}`}>
                  {dot.count > 1 ? (
                    dot.count
                  ) : dot.isToday && enabled ? (
                    <Icon name={dot.count ? 'check' : 'plus'} size={18} />
                  ) : null}
                </span>
                <span className="week-label">{formatDate(date, { weekday: 'short' })}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {status === 'ended' && (
        <div className="review">
          <p>
            Plan finished. You kept {stats.kept} of {stats.total} days.
          </p>
          <div className="row">
            <button
              type="button"
              className="button button-inverse"
              onClick={() => repository.updateHabit(habit.id, { endDate: null })}
            >
              Keep going
            </button>
            <button
              type="button"
              className="button button-inverse"
              onClick={() => repository.updateHabit(habit.id, { archivedAt: Date.now() })}
            >
              Archive
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

/** True for a moment when the last due habit gets its first check-in. */
function useCelebration(complete: boolean, today: ISODate): boolean {
  const [show, setShow] = useState(false);
  const previous = useRef({ complete, today });
  useEffect(() => {
    const before = previous.current;
    previous.current = { complete, today };
    if (!complete || before.complete || before.today !== today) {
      if (!complete) setShow(false);
      return;
    }
    setShow(true);
    buzz([20, 60, 30]);
  }, [complete, today]);
  useEffect(() => {
    if (!show) return;
    const timer = window.setTimeout(() => setShow(false), 1600);
    return () => window.clearTimeout(timer);
  }, [show]);
  return show;
}

function Burst() {
  return (
    <div className="burst" role="status">
      {Array.from({ length: 28 }, (_, index) => (
        <i
          key={index}
          style={{
            transform: `rotate(${(index * 360) / 28}deg)`,
            animationDelay: `${(index % 4) * 40}ms`,
          }}
        />
      ))}
      <span>
        <DotText text="All done" size={24} />
      </span>
    </div>
  );
}

import { useRef, useState, type PointerEvent } from 'react';
import type { Router } from '../app/router';
import { buzz, repository } from '../app/services';
import {
  addDays,
  formatDate,
  maxDate,
  minDate,
  monthEnd,
  monthStart,
  toISO,
  weekDates,
  weekdayOf,
  dateRange,
} from '../domain/dates';
import { canCheckIn, countOn, dotFor, habitStats, historyDots } from '../domain/stats';
import type { HabitView, ISODate } from '../domain/types';
import { DotGrid, DotText } from '../dots/Dots';
import { useConfirm } from '../ui/Confirm';
import { Icon } from '../ui/Icon';
import { Sheet } from '../ui/Sheet';

const SWIPE_DISTANCE = 50;

/** The habit page: one big date above its month of circles. */
export function DetailSheet({
  habit,
  today,
  active,
  router,
}: {
  habit: HabitView;
  today: ISODate;
  active: boolean;
  router: Router;
}) {
  const [menu, setMenu] = useState(false);
  const confirm = useConfirm();
  const stats = habitStats(habit, today);

  // The part of the calendar that belongs to this habit.
  const first = habit.startDate;
  const last = habit.endDate ?? maxDate(today, habit.startDate);
  const within = (date: ISODate) => maxDate(first, minDate(date, last));

  const [picked, setPicked] = useState<ISODate | null>(null);
  // Until a day is picked the page follows today, also across midnight.
  const selected = within(picked ?? today);
  const month = monthStart(selected);
  const count = countOn(habit, selected);
  const editable = canCheckIn(habit, selected, today);

  const hasPrevious = month > monthStart(first);
  const hasNext = month < monthStart(last);
  const turn = (direction: -1 | 1) => {
    if (direction < 0 ? !hasPrevious : !hasNext) return;
    const target = monthStart(addDays(direction < 0 ? month : monthEnd(month), direction));
    if (monthStart(today) === target) setPicked(within(today));
    else setPicked(within(target < today ? monthEnd(target) : target));
  };

  return (
    <Sheet
      full
      label={habit.name}
      active={active}
      onClose={router.close}
      header={
        <>
          <button
            type="button"
            className="icon-button"
            aria-label="Back"
            onClick={() => router.close()}
          >
            <Icon name="back" />
          </button>
          <h2>{habit.name}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="More actions"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <Icon name="more" />
          </button>
        </>
      }
      footer={
        <div className="row action-bar">
          <button
            type="button"
            className="round round-plain"
            aria-label="Remove last check-in"
            disabled={count === 0}
            onClick={() => {
              const latest = habit.days.get(selected)?.at(-1);
              if (latest) repository.removeCheckIn(latest.id);
              buzz(6);
            }}
          >
            <Icon name="minus" />
          </button>
          <button
            type="button"
            className="button button-red grow"
            disabled={!editable}
            onClick={() => {
              buzz();
              repository.addCheckIn(habit.id, selected);
            }}
          >
            {editable ? (
              <>
                <Icon name="plus" size={20} />
                Check in
              </>
            ) : selected > today ? (
              'Not here yet'
            ) : (
              'Not scheduled'
            )}
          </button>
          <button
            type="button"
            className="round round-plain"
            aria-label={`${count} check-ins. Show list`}
            disabled={count === 0}
            onClick={() => router.open({ kind: 'day', id: habit.id, date: selected })}
          >
            <DotText text={String(count)} size={16} />
          </button>
        </div>
      }
    >
      {menu && (
        <div className="menu">
          <button
            type="button"
            onClick={() => {
              setMenu(false);
              router.open({ kind: 'config', draft: habit.name, habitId: habit.id });
            }}
          >
            <Icon name="edit" /> Edit
          </button>
          <button
            type="button"
            onClick={() => {
              setMenu(false);
              const archiving = habit.archivedAt === null;
              repository.updateHabit(habit.id, { archivedAt: archiving ? Date.now() : null });
              if (archiving) router.close(router.route.sheets.length);
            }}
          >
            <Icon name="archive" /> {habit.archivedAt === null ? 'Archive' : 'Restore'}
          </button>
          <button
            type="button"
            className="is-danger"
            onClick={() => {
              setMenu(false);
              confirm({
                title: `Delete ${habit.name}?`,
                message:
                  'The habit and all of its check-ins are removed from every synced device. This cannot be undone.',
                confirmLabel: 'Delete',
                onConfirm: () => {
                  router.close(router.route.sheets.length);
                  repository.deleteHabit(habit.id);
                },
              });
            }}
          >
            <Icon name="trash" /> Delete
          </button>
        </div>
      )}

      <div className="day-page">
        <p className="day-number" aria-live="polite">
          {Number(selected.slice(8))}
        </p>
        <div className="day-line">
          <div>
            <p className="day-month">{formatDate(selected, { month: 'long' })}</p>
            <p className="day-year">{selected.slice(0, 4)}</p>
          </div>
          <p className="day-weekday">{formatDate(selected, { weekday: 'short' })}</p>
        </div>

        <MonthCircles
          habit={habit}
          today={today}
          selected={selected}
          onSelect={setPicked}
          onSwipe={turn}
        />

        <div className="month-turn">
          <button
            type="button"
            className="icon-button"
            aria-label="Previous month"
            disabled={!hasPrevious}
            onClick={() => turn(-1)}
          >
            <Icon name="back" />
          </button>
          <button
            type="button"
            className="text-button"
            disabled={selected === within(today)}
            onClick={() => setPicked(null)}
          >
            Today
          </button>
          <button
            type="button"
            className="icon-button flip"
            aria-label="Next month"
            disabled={!hasNext}
            onClick={() => turn(1)}
          >
            <Icon name="back" />
          </button>
        </div>
      </div>

      <div className="summary">
        <Figure value={`${stats.kept}/${stats.total}`} label="days kept" />
        <Figure value={`${stats.percent}%`} label="consistency" />
        <Figure value={String(stats.checkIns)} label="check-ins" />
      </div>

      <section className="panel history">
        <h3 className="label">All days</h3>
        <DotGrid
          dots={historyDots(habit, today)}
          columns={14}
          label={`${stats.kept} of ${stats.total} days kept`}
        />
      </section>
    </Sheet>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <div className="figure">
      <DotText text={value} size={18} />
      <span>{label}</span>
    </div>
  );
}

function MonthCircles({
  habit,
  today,
  selected,
  onSelect,
  onSwipe,
}: {
  habit: HabitView;
  today: ISODate;
  selected: ISODate;
  onSelect: (date: ISODate) => void;
  onSwipe: (direction: -1 | 1) => void;
}) {
  const start = useRef<number | null>(null);
  const month = monthStart(selected);
  const end = monthEnd(month);
  // Whole weeks, so neighbouring months appear as empty outlines.
  const cells = dateRange(addDays(month, 1 - weekdayOf(month)), addDays(end, 7 - weekdayOf(end)));

  const release = (event: PointerEvent) => {
    if (start.current === null) return;
    const distance = event.clientX - start.current;
    start.current = null;
    if (Math.abs(distance) > SWIPE_DISTANCE) onSwipe(distance > 0 ? -1 : 1);
  };

  return (
    <div
      className="circles"
      onPointerDown={(event) => (start.current = event.clientX)}
      onPointerUp={release}
      onPointerCancel={() => (start.current = null)}
    >
      {weekDates(selected).map((date) => (
        <abbr
          key={date}
          title={formatDate(date, { weekday: 'long' })}
          className={weekdayOf(date) === weekdayOf(today) ? 'is-today' : undefined}
        >
          {formatDate(date, { weekday: 'narrow' })}
        </abbr>
      ))}
      {cells.map((date) => {
        if (date < month || date > end) return <span key={date} className="circle is-off" />;
        const dot = dotFor(habit, date, today);
        return (
          <button
            key={date}
            type="button"
            className={`circle is-${dot.state}${dot.isToday ? ' is-today' : ''}`}
            aria-pressed={date === selected}
            aria-label={`${formatDate(date, { day: 'numeric', month: 'long' })}, ${dot.count} check-ins`}
            onClick={() => onSelect(date)}
          >
            {dot.count > 1 ? (
              dot.count
            ) : dot.isToday && dot.count === 1 ? (
              <Icon name="check" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Every check-in of one day. */
export function DaySheet({
  habit,
  date,
  today,
  active,
  router,
}: {
  habit: HabitView;
  date: ISODate;
  today: ISODate;
  active: boolean;
  router: Router;
}) {
  const list = habit.days.get(date) ?? [];
  const title = formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <Sheet
      label={`${habit.name}, ${title}`}
      active={active}
      onClose={router.close}
      header={
        <>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            onClick={() => router.close()}
          >
            <Icon name="close" />
          </button>
          <h2>{title}</h2>
          <span className="icon-button" />
        </>
      }
      footer={
        <button
          type="button"
          className="button button-red button-block"
          disabled={!canCheckIn(habit, date, today)}
          onClick={() => {
            buzz();
            repository.addCheckIn(habit.id, date);
          }}
        >
          <Icon name="plus" size={20} />
          Add check-in
        </button>
      }
    >
      <div className="day-count">
        <div className={`tile tile-circle tone-${habit.tone}`}>
          <DotText text={String(list.length)} size={42} />
          <span>{habit.name}</span>
        </div>
      </div>
      {list.length === 0 ? (
        <p className="hint centered">No check-ins on this day.</p>
      ) : (
        <ol className="list">
          {list.map((checkIn, index) => {
            const logged = new Date(checkIn.at);
            return (
              <li key={checkIn.id}>
                <span>Check-in {index + 1}</span>
                <time dateTime={logged.toISOString()}>
                  {toISO(logged) === date
                    ? logged.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                    : 'Added later'}
                </time>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove check-in ${index + 1}`}
                  onClick={() => repository.removeCheckIn(checkIn.id)}
                >
                  <Icon name="trash" size={18} />
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </Sheet>
  );
}

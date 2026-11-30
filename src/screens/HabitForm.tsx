import { useState, type FormEvent } from 'react';
import type { Router, SheetRoute } from '../app/router';
import { repository } from '../app/services';
import { addDays, EARLIEST_DATE, isHabitDate, LATEST_DATE } from '../domain/dates';
import { NAME_LIMIT } from '../domain/records';
import {
  ALL_DAYS,
  ICON_GROUPS,
  TONES,
  type HabitFields,
  type HabitView,
  type ISODate,
} from '../domain/types';
import { DotIcon } from '../dots/Dots';
import { Icon } from '../ui/Icon';
import { Sheet } from '../ui/Sheet';
import { SUGGESTIONS, TONE_NAMES, weekdayName } from './labels';

const DEFAULT_PLAN_DAYS = 30;

const suggestionFor = (name: string) =>
  SUGGESTIONS.find((item) => item.name.toLowerCase() === name.trim().toLowerCase());

/** Step one: what is the habit called. */
export function NameSheet({
  draft,
  active,
  router,
}: {
  draft: string;
  active: boolean;
  router: Router;
}) {
  const [name, setName] = useState(draft);
  const ready = name.trim().length > 0;
  const next = (event?: FormEvent) => {
    event?.preventDefault();
    if (!ready) return;
    router.replace({ kind: 'name', draft: name });
    router.open({ kind: 'config', draft: name.trim(), habitId: null });
  };

  return (
    <Sheet
      label="New habit"
      active={active}
      onClose={router.close}
      header={
        <>
          <button type="button" className="text-button" onClick={() => router.close()}>
            Cancel
          </button>
          <h2>New habit</h2>
          <button type="button" className="text-button" disabled={!ready} onClick={() => next()}>
            Next
          </button>
        </>
      }
      footer={
        <button
          type="button"
          className="round round-red round-large push-end"
          aria-label="Next"
          disabled={!ready}
          onClick={() => next()}
        >
          <Icon name="next" />
        </button>
      }
    >
      <form onSubmit={next}>
        <input
          className="name-input"
          aria-label="Habit name"
          placeholder="Habit name"
          autoFocus
          autoComplete="off"
          enterKeyHint="next"
          maxLength={NAME_LIMIT}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </form>
      <h3 className="label">Suggestions</h3>
      <div className="chips">
        {SUGGESTIONS.map((item) => (
          <button
            key={item.name}
            type="button"
            className="pick"
            aria-pressed={name === item.name}
            onClick={() => setName(item.name)}
          >
            <DotIcon name={item.icon} size={14} />
            {item.name}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** Step two for a new habit, and the editor for an existing one. */
export function ConfigSheet({
  route,
  habit,
  today,
  active,
  router,
}: {
  route: Extract<SheetRoute, { kind: 'config' }>;
  habit: HabitView | null;
  today: ISODate;
  active: boolean;
  router: Router;
}) {
  const [fields, setFields] = useState<HabitFields>(() =>
    habit
      ? {
          name: habit.name,
          icon: habit.icon,
          tone: habit.tone,
          startDate: habit.startDate,
          endDate: habit.endDate,
          activeDays: habit.activeDays,
        }
      : {
          name: route.draft,
          icon: suggestionFor(route.draft)?.icon ?? 'ring',
          tone: 'dark',
          startDate: today,
          endDate: null,
          activeDays: [...ALL_DAYS],
        },
  );
  const [group, setGroup] = useState(
    () =>
      ICON_GROUPS.find((item) => (item.icons as readonly string[]).includes(fields.icon))?.name ??
      ICON_GROUPS[0].name,
  );
  const set = (changes: Partial<HabitFields>) => setFields((value) => ({ ...value, ...changes }));

  const icons = ICON_GROUPS.find((item) => item.name === group)?.icons ?? [];
  const problem = !fields.name.trim()
    ? 'Give the habit a name.'
    : fields.activeDays.length === 0
      ? 'Pick at least one day.'
      : !isHabitDate(fields.startDate) || (fields.endDate && !isHabitDate(fields.endDate))
        ? 'Use a year between 2000 and 2100.'
        : fields.endDate !== null && fields.endDate < fields.startDate
        ? 'The end date is before the start date.'
        : null;

  const save = () => {
    if (problem) return;
    const clean = { ...fields, name: fields.name.trim() };
    if (habit) {
      repository.updateHabit(habit.id, clean);
      router.close();
    } else {
      repository.createHabit(clean);
      void navigator.storage?.persist?.();
      router.close(router.route.sheets.length);
    }
  };

  return (
    <Sheet
      label={habit ? 'Edit habit' : 'Set up habit'}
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
          <h2>{habit ? 'Edit habit' : 'Set up'}</h2>
          <button type="button" className="text-button" disabled={!!problem} onClick={save}>
            Save
          </button>
        </>
      }
      footer={
        <>
          {problem && <p className="error">{problem}</p>}
          <button
            type="button"
            className="button button-red button-block"
            disabled={!!problem}
            onClick={save}
          >
            {habit ? 'Save changes' : 'Create habit'}
          </button>
        </>
      }
    >
      <div className={`preview tone-${fields.tone}`}>
        <span className="badge">
          <DotIcon name={fields.icon} size={22} />
        </span>
        <input
          aria-label="Habit name"
          maxLength={NAME_LIMIT}
          value={fields.name}
          onChange={(event) => set({ name: event.target.value })}
        />
      </div>

      <section className="panel">
        <h3 className="label">Icon</h3>
        <div className="icon-groups" role="group" aria-label="Icon category">
          {ICON_GROUPS.map((item) => (
            <button
              key={item.name}
              type="button"
              aria-pressed={group === item.name}
              onClick={() => setGroup(item.name)}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div className="icon-picker">
          {icons.map((icon) => (
            <button
              key={icon}
              type="button"
              className="swatch swatch-icon"
              aria-label={icon.replace('-', ' ')}
              aria-pressed={fields.icon === icon}
              onClick={() => set({ icon })}
            >
              <DotIcon name={icon} size={24} />
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3 className="label">Colour</h3>
        <div className="row">
          {TONES.map((tone) => (
            <button
              key={tone}
              type="button"
              className={`swatch tone-${tone}`}
              aria-label={TONE_NAMES[tone]}
              aria-pressed={fields.tone === tone}
              onClick={() => set({ tone })}
            >
              {fields.tone === tone && <Icon name="check" />}
            </button>
          ))}
        </div>
      </section>

      <section className="panel">
        <label className="field">
          <span className="label">Start date</span>
          <input
            type="date"
            required
            min={EARLIEST_DATE}
            max={LATEST_DATE}
            value={fields.startDate}
            onChange={(event) => event.target.value && set({ startDate: event.target.value })}
          />
        </label>
      </section>

      <section className="panel">
        <label className="toggle">
          <span>This habit has an end date</span>
          <input
            type="checkbox"
            role="switch"
            checked={fields.endDate !== null}
            onChange={(event) =>
              set({
                endDate:
                  event.target.checked && isHabitDate(fields.startDate)
                    ? addDays(fields.startDate, DEFAULT_PLAN_DAYS)
                    : null,
              })
            }
          />
        </label>
        {fields.endDate !== null && (
          <label className="field">
            <span className="label">End date</span>
            <input
              type="date"
              required
              min={fields.startDate}
              max={LATEST_DATE}
              value={fields.endDate}
              onChange={(event) => event.target.value && set({ endDate: event.target.value })}
            />
          </label>
        )}
      </section>

      <section className="panel">
        <h3 className="label">Days</h3>
        <div className="days">
          {ALL_DAYS.map((day) => {
            const on = fields.activeDays.includes(day);
            return (
              <button
                key={day}
                type="button"
                className="day"
                aria-label={weekdayName(day, 'long')}
                aria-pressed={on}
                onClick={() =>
                  set({
                    activeDays: on
                      ? fields.activeDays.filter((other) => other !== day)
                      : ALL_DAYS.filter(
                          (other) => other === day || fields.activeDays.includes(other),
                        ),
                  })
                }
              >
                {weekdayName(day, 'narrow')}
              </button>
            );
          })}
        </div>
        <p className="hint">Days that are off do not count.</p>
      </section>
    </Sheet>
  );
}

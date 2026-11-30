import { useEffect, useState } from 'react';
import { useRouter, type SheetRoute, type Tab } from './app/router';
import { useRepository, useSyncState, useToday } from './app/services';
import type { Theme } from './domain/types';
import { DetailSheet, DaySheet } from './screens/HabitDetail';
import { ConfigSheet, NameSheet } from './screens/HabitForm';
import { Settings } from './screens/Settings';
import { Stats } from './screens/Stats';
import { SyncSheet } from './screens/SyncPanel';
import { Today } from './screens/Today';
import { ConfirmContext, ConfirmDialog, type Question } from './ui/Confirm';
import { Icon, type IconName } from './ui/Icon';
import { hideToast, ToastHost } from './ui/Toast';
import { UpdatePrompt } from './ui/UpdatePrompt';

const TABS: { tab: Tab; icon: IconName; label: string }[] = [
  { tab: 'today', icon: 'habits', label: 'Habits' },
  { tab: 'stats', icon: 'stats', label: 'Stats' },
  { tab: 'settings', icon: 'settings', label: 'Settings' },
];

function useTheme(theme: Theme): void {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'light' : 'dark') : theme;
      document.documentElement.dataset.theme = resolved;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', resolved === 'light' ? '#dee2e8' : '#000000');
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

export function App() {
  const router = useRouter();
  const { habits, meta, problem } = useRepository();
  const sync = useSyncState();
  const today = useToday();
  const [question, setQuestion] = useState<Question | null>(null);
  useTheme(meta.theme);

  const { tab, sheets } = router.route;
  const active = habits.filter((habit) => habit.archivedAt === null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  // The undo message belongs to the screen it came from.
  useEffect(hideToast, [tab, sheets.length]);

  // A habit deleted on another device closes the screens that showed it.
  const missing = sheets.some(
    (sheet) =>
      (sheet.kind === 'habit' || sheet.kind === 'day') &&
      !habits.some((habit) => habit.id === sheet.id),
  );
  const { close } = router;
  useEffect(() => {
    if (missing) close(sheets.length);
  }, [missing, close, sheets.length]);

  const renderSheet = (sheet: SheetRoute, index: number) => {
    const front = index === sheets.length - 1;
    const key = `${index}-${sheet.kind}`;
    if (sheet.kind === 'name') {
      return <NameSheet key={key} draft={sheet.draft} active={front} router={router} />;
    }
    if (sheet.kind === 'sync') {
      return <SyncSheet key={key} active={front} router={router} />;
    }
    const id = sheet.kind === 'config' ? sheet.habitId : sheet.id;
    const habit = habits.find((item) => item.id === id) ?? null;
    if (sheet.kind === 'config') {
      if (sheet.habitId && !habit) return null;
      return (
        <ConfigSheet
          key={key}
          route={sheet}
          habit={habit}
          today={today}
          active={front}
          router={router}
        />
      );
    }
    if (!habit) return null;
    const shared = { habit, today, active: front, router };
    return sheet.kind === 'habit' ? (
      <DetailSheet key={key} {...shared} />
    ) : (
      <DaySheet key={key} date={sheet.date} {...shared} />
    );
  };

  return (
    <ConfirmContext.Provider value={setQuestion}>
      <main className="screen" inert={sheets.length > 0}>
        {problem && (
          <p className="banner" role="alert">
            {problem}
          </p>
        )}
        <div className="page" key={tab}>
          {tab === 'today' && <Today habits={active} today={today} router={router} />}
          {tab === 'stats' && <Stats habits={habits} today={today} router={router} />}
          {tab === 'settings' && (
            <Settings
              archived={habits.filter((habit) => habit.archivedAt !== null)}
              theme={meta.theme}
              today={today}
              router={router}
            />
          )}
        </div>
      </main>

      <nav className="dock" aria-label="Main" inert={sheets.length > 0}>
        <div className="tabs">
          {TABS.map((item) => (
            <button
              key={item.tab}
              type="button"
              aria-current={tab === item.tab ? 'page' : undefined}
              onClick={() => router.show(item.tab)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.tab === 'settings' && sync.phase !== 'off' && (
                <i className={`sync-dot status-${sync.phase}`} aria-label={`Sync ${sync.phase}`} />
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="round round-red round-large"
          aria-label="New habit"
          onClick={() => router.open({ kind: 'name', draft: '' })}
        >
          <Icon name="plus" size={28} />
        </button>
      </nav>

      {sheets.map(renderSheet)}
      <ToastHost />
      {sheets.length === 0 && <UpdatePrompt />}
      {question && <ConfirmDialog question={question} onDone={() => setQuestion(null)} />}
    </ConfirmContext.Provider>
  );
}

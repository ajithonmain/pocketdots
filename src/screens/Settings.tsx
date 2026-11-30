import { useState, type ChangeEvent } from 'react';
import { useInstall } from '../app/install';
import { engine, repository } from '../app/services';
import type { Router } from '../app/router';
import { parseBackup, toBackup } from '../domain/records';
import { THEMES, type HabitView, type ISODate, type Theme } from '../domain/types';
import { DotIcon, DotText } from '../dots/Dots';
import { useConfirm } from '../ui/Confirm';
import { SyncPanel } from './SyncPanel';

const THEME_NAMES: Record<Theme, string> = { dark: 'Dark', light: 'Light', system: 'System' };
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export function Settings({
  archived,
  theme,
  today,
  router,
}: {
  archived: HabitView[];
  theme: Theme;
  today: ISODate;
  router: Router;
}) {
  const confirm = useConfirm();
  const install = useInstall();
  const [notice, setNotice] = useState('');

  const exportData = () => {
    const blob = new Blob([JSON.stringify(toBackup(repository.allRecords()))], {
      type: 'application/json',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `pocketdots-backup-${today}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const importData = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('File too large');
      const count = repository.importRecords(parseBackup(JSON.parse(await file.text())));
      setNotice(count ? `Imported ${count} changes.` : 'Nothing new in that file.');
    } catch {
      setNotice('That file is not a valid PocketDots backup.');
    }
  };

  return (
    <>
      <header className="page-header">
        <h1>
          <DotText text="Settings" size={28} />
        </h1>
      </header>

      <section className="panel">
        <h2 className="label">Sync</h2>
        <SyncPanel />
      </section>

      <section className="panel">
        <h2 className="label">Appearance</h2>
        <div className="segmented" role="group" aria-label="Theme">
          {THEMES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={theme === option}
              onClick={() => repository.setTheme(option)}
            >
              {THEME_NAMES[option]}
            </button>
          ))}
        </div>
      </section>

      {install.visible && (
        <section className="panel">
          <h2 className="label">Install</h2>
          {install.prompt ? (
            <button type="button" className="button button-block" onClick={install.prompt}>
              Add to home screen
            </button>
          ) : (
            <p className="hint">
              In Safari tap Share, then Add to Home Screen. The app then opens full screen and works
              offline.
            </p>
          )}
        </section>
      )}

      {archived.length > 0 && (
        <section className="panel">
          <h2 className="label">Archived</h2>
          {archived.map((habit) => (
            <button
              key={habit.id}
              type="button"
              className="archived"
              onClick={() => router.open({ kind: 'habit', id: habit.id })}
            >
              <DotIcon name={habit.icon} size={18} />
              {habit.name}
            </button>
          ))}
        </section>
      )}

      <section className="panel">
        <h2 className="label">Your data</h2>
        <button type="button" className="button button-block" onClick={exportData}>
          Export backup
        </button>
        <label className="button button-block file-button">
          Import backup
          <input type="file" accept="application/json,.json" onChange={importData} />
        </label>
        <button
          type="button"
          className="button button-block is-danger"
          onClick={() =>
            confirm({
              title: 'Erase this device?',
              message:
                'All habits and the sync key are removed from this device. The cloud copy is not changed. This cannot be undone.',
              confirmLabel: 'Erase',
              onConfirm: () => {
                engine.disconnect();
                repository.clear();
                setNotice('This device was erased.');
              },
            })
          }
        >
          Erase this device
        </button>
        {notice && (
          <p className="hint" role="status">
            {notice}
          </p>
        )}
      </section>

      <p className="hint centered">PocketDots is open source. No accounts, ads or trackers.</p>
    </>
  );
}

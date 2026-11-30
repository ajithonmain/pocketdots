import { useState, type ChangeEvent } from 'react';
import { useInstall } from '../app/install';
import { engine, repository } from '../app/services';
import type { Router } from '../app/router';
import { applyUpdate, checkForUpdate, useUpdateState, type CheckResult } from '../app/update';
import { parseBackup, toBackup } from '../domain/records';
import { THEMES, type HabitView, type ISODate, type Theme } from '../domain/types';
import { DotIcon, DotText } from '../dots/Dots';
import { useConfirm } from '../ui/Confirm';
import { Icon } from '../ui/Icon';
import { ActionRow } from '../ui/Rows';
import { useSyncSummary } from './SyncPanel';

const THEME_NAMES: Record<Theme, string> = { dark: 'Dark', light: 'Light', system: 'System' };
const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
const CHECK_MESSAGES: Record<CheckResult, string> = {
  ready: 'A new version is ready.',
  current: 'You have the latest version.',
  offline: 'Could not check. Connect to the internet and try again.',
  unavailable: 'Update checks are not available in this browser yet.',
};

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
  const sync = useSyncSummary();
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

      <section className="group">
        <h2 className="label">Devices</h2>
        <div className="rows">
          <ActionRow
            icon="sync"
            label="Sync"
            value={
              <>
                {sync.text}
                <Icon name="chevron" size={16} />
              </>
            }
            onClick={() => router.open({ kind: 'sync' })}
          />
          {install.prompt && (
            <ActionRow icon="phone" label="Add to home screen" onClick={install.prompt} />
          )}
        </div>
        {install.visible && !install.prompt && (
          <p className="hint">To install, tap Share in Safari, then Add to Home Screen.</p>
        )}
      </section>

      <section className="group">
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

      {archived.length > 0 && (
        <section className="group">
          <h2 className="label">Archived</h2>
          <div className="rows">
            {archived.map((habit) => (
              <button
                key={habit.id}
                type="button"
                onClick={() => router.open({ kind: 'habit', id: habit.id })}
              >
                <DotIcon name={habit.icon} size={20} />
                <span>{habit.name}</span>
                <span className="value">
                  <Icon name="chevron" size={16} />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="group">
        <h2 className="label">Your data</h2>
        <div className="rows">
          <ActionRow icon="download" label="Export backup" onClick={exportData} />
          <label className="file-button">
            <Icon name="upload" size={20} />
            <span>Import backup</span>
            <input type="file" accept="application/json,.json" onChange={importData} />
          </label>
          <ActionRow
            icon="trash"
            label="Erase this device"
            danger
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
          />
        </div>
        {notice && (
          <p className="hint" role="status">
            {notice}
          </p>
        )}
      </section>

      <About />

      <p className="hint centered about">PocketDots is open source. No accounts, ads or trackers.</p>
    </>
  );
}

/** The installed version and a way to look for a newer one. */
function About() {
  const update = useUpdateState();
  const [check, setCheck] = useState<CheckResult | 'checking' | null>(null);
  const [updating, setUpdating] = useState(false);
  const ready = update !== 'none';
  const built = new Date(__BUILD_TIME__).toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <section className="group">
      <h2 className="label">App</h2>
      <div className="rows">
        <div>
          <span>Version</span>
          <span className="value">{__APP_VERSION__}</span>
        </div>
        <div>
          <span>Last updated</span>
          <span className="value">
            <time dateTime={__BUILD_TIME__}>{built}</time>
          </span>
        </div>
        {ready ? (
          <ActionRow
            icon="download"
            label={updating ? 'Updating' : 'Update now'}
            value={<span className="value is-new">New</span>}
            disabled={updating}
            onClick={() => {
              setUpdating(true);
              void applyUpdate();
            }}
          />
        ) : (
          <ActionRow
            icon="sync"
            label={check === 'checking' ? 'Checking' : 'Check for updates'}
            disabled={check === 'checking'}
            onClick={() => {
              setCheck('checking');
              void checkForUpdate().then(setCheck);
            }}
          />
        )}
      </div>
      {check && check !== 'checking' && (
        <p className="hint" role="status">
          {CHECK_MESSAGES[check]}
        </p>
      )}
    </section>
  );
}

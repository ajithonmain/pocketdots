import { useEffect, useState, useSyncExternalStore } from 'react';
import { toISO } from '../domain/dates';
import { indexedDBPersistence } from '../domain/idb';
import { Repository, type Persistence } from '../domain/repository';
import type { ISODate } from '../domain/types';
import { SyncEngine } from '../sync/engine';

const EDIT_DELAY = 800;
const POLL_INTERVAL = 60_000;

const channel = 'BroadcastChannel' in window ? new BroadcastChannel('pocketdots') : null;

/** Tells other open tabs to re-read the database after each write. */
function shared(persistence: Persistence): Persistence {
  return {
    load: () => persistence.load(),
    async save(change) {
      await persistence.save(change);
      channel?.postMessage('changed');
    },
  };
}

export const repository = new Repository(shared(indexedDBPersistence()));

export const engine = new SyncEngine(repository, undefined, async (task) => {
  const work = async () => {
    await repository.load();
    await task();
    await repository.flushed();
  };
  // Only one tab talks to the server at a time.
  if (navigator.locks) await navigator.locks.request('pocketdots-sync', work);
  else await work();
});

export function startBackgroundSync(): void {
  let timer: number | undefined;
  const run = () => void engine.run();
  repository.onEdit(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, EDIT_DELAY);
  });
  channel?.addEventListener('message', () => void repository.load());
  window.addEventListener('online', run);
  window.addEventListener('offline', run);
  document.addEventListener('visibilitychange', run);
  window.setInterval(() => {
    if (document.visibilityState === 'visible') run();
  }, POLL_INTERVAL);
  run();
}

export const useRepository = () => useSyncExternalStore(repository.subscribe, repository.getSnapshot);

export const useSyncState = () => useSyncExternalStore(engine.subscribe, engine.getState);

/** The current local date, kept fresh across midnight and app resumes. */
export function useToday(): ISODate {
  const [today, setToday] = useState(() => toISO(new Date()));
  useEffect(() => {
    const refresh = () => setToday(toISO(new Date()));
    const timer = window.setInterval(refresh, 20_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return today;
}

export const buzz = (pattern: number | number[] = 12): void => {
  navigator.vibrate?.(pattern);
};

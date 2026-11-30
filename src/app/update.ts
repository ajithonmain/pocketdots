/*
 * A new version downloads in the background and waits. The person is asked to
 * update; if they do not, it happens the next time the app is put away from a
 * screen where nothing can be lost.
 */
import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';
import type { Route } from './router';
import { repository } from './services';

const CHECK_INTERVAL = 30 * 60_000;

export type UpdateState = 'none' | 'ready' | 'postponed';
export type CheckResult = 'ready' | 'current' | 'offline' | 'unavailable';

let state: UpdateState = 'none';
let activate: () => Promise<void> = async () => {};
let worker: ServiceWorkerRegistration | undefined;
const listeners = new Set<() => void>();

const set = (next: UpdateState) => {
  state = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useUpdateState = (): UpdateState => useSyncExternalStore(subscribe, () => state);

export const postponeUpdate = (): void => set('postponed');

/** Switches to the new version and reloads, once all data is written. */
export async function applyUpdate(): Promise<void> {
  await repository.flushed();
  await activate();
}

/** Resolves once a downloading version has finished installing, or failed. */
const installed = (incoming: ServiceWorker): Promise<void> =>
  new Promise((resolve) => {
    const done = () => {
      if (incoming.state !== 'installing') resolve();
    };
    incoming.addEventListener('statechange', done);
    done();
  });

/** Asks the server for a newer version, for the button in Settings. */
export async function checkForUpdate(): Promise<CheckResult> {
  if (!worker) return 'unavailable';
  if (!navigator.onLine) return 'offline';
  try {
    await worker.update();
  } catch {
    return 'offline';
  }
  if (worker.installing) await installed(worker.installing);
  if (!worker.waiting) return 'current';
  set('ready');
  return 'ready';
}

/** Open sheets can hold typed text or a pairing code. */
const nothingToLose = (): boolean => {
  const route = history.state as Route | null;
  return !route || route.sheets.length === 0;
};

export function startUpdates(): void {
  const update = registerSW({
    immediate: true,
    onNeedRefresh: () => set('ready'),
    // An installed app can stay open for days, so look again from time to time.
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      worker = registration;
      const check = () => {
        if (document.visibilityState !== 'visible' || !navigator.onLine) return;
        // A failed check is simply tried again later.
        registration.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', check);
      window.addEventListener('online', check);
      window.setInterval(check, CHECK_INTERVAL);
    },
  });
  activate = () => update(true);
  document.addEventListener('visibilitychange', () => {
    if (state !== 'none' && document.visibilityState === 'hidden' && nothingToLose()) {
      void applyUpdate();
    }
  });
}

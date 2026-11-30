import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

// The browser may fire this before any screen is mounted, so listen at load.
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferred = event as InstallPromptEvent;
  emit();
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  emit();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useInstall(): { visible: boolean; prompt: (() => void) | null } {
  const event = useSyncExternalStore(subscribe, () => deferred);
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  const apple = /iphone|ipad|ipod/i.test(navigator.userAgent);
  return {
    visible: !standalone && (event !== null || apple),
    prompt: event
      ? () => {
          // A prompt can be shown only once.
          deferred = null;
          emit();
          void event.prompt();
        }
      : null,
  };
}

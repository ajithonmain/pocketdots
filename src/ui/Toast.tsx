import { useEffect, useSyncExternalStore } from 'react';

const DURATION = 4000;

interface Toast {
  id: number;
  message: string;
  undo: () => void;
}

let current: Toast | null = null;
let nextId = 0;
const listeners = new Set<() => void>();

const set = (toast: Toast | null) => {
  current = toast;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** A short confirmation with a way back, for one tap actions. */
export const showUndo = (message: string, undo: () => void): void =>
  set({ id: (nextId += 1), message, undo });

export const hideToast = (): void => set(null);

export function ToastHost() {
  const toast = useSyncExternalStore(subscribe, () => current);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => set(null), DURATION);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <div className="toast-region" role="status">
      {toast && (
        <div className="toast" key={toast.id}>
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => {
              toast.undo();
              set(null);
            }}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

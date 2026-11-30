/*
 * Screens live in the history state, so the phone's back button and swipe
 * gesture close sheets the way they do in a native app.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ISODate } from '../domain/types';

export type Tab = 'today' | 'stats' | 'settings';

export type SheetRoute =
  | { kind: 'name'; draft: string }
  | { kind: 'config'; draft: string; habitId: string | null }
  | { kind: 'habit'; id: string }
  | { kind: 'day'; id: string; date: ISODate }
  | { kind: 'sync' };

export interface Route {
  tab: Tab;
  sheets: SheetRoute[];
}

const HOME: Route = { tab: 'today', sheets: [] };

const current = (): Route => (history.state as Route | null) ?? HOME;

export interface Router {
  route: Route;
  open(sheet: SheetRoute): void;
  /** Changes the front sheet without adding a history entry. */
  replace(sheet: SheetRoute): void;
  /** Closes the front sheets. */
  close(count?: number): void;
  show(tab: Tab): void;
}

export function useRouter(): Router {
  const [route, setRoute] = useState<Route>(() => {
    // The "New habit" shortcut on the installed app icon.
    if (new URLSearchParams(location.search).has('new')) {
      history.replaceState(HOME, '', '/');
      history.pushState({ ...HOME, sheets: [{ kind: 'name', draft: '' }] }, '');
    }
    return current();
  });

  // Set while the browser is still travelling back.
  const closing = useRef(false);

  useEffect(() => {
    const onPop = () => {
      closing.current = false;
      setRoute(current());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const write = useCallback((next: Route, push: boolean) => {
    if (push) history.pushState(next, '');
    else history.replaceState(next, '');
    setRoute(next);
  }, []);

  const actions = useMemo(
    () => ({
      open: (sheet: SheetRoute) =>
        write({ ...current(), sheets: [...current().sheets, sheet] }, true),
      replace: (sheet: SheetRoute) =>
        write({ ...current(), sheets: [...current().sheets.slice(0, -1), sheet] }, false),
      close: (count = 1) => {
        const depth = Math.min(count, current().sheets.length);
        if (depth === 0 || closing.current) return;
        closing.current = true;
        history.go(-depth);
      },
      show: (tab: Tab) => write({ tab, sheets: [] }, false),
    }),
    [write],
  );

  return { route, ...actions };
}

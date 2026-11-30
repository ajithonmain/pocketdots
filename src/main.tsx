import '@fontsource-variable/roboto';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { repository, startBackgroundSync } from './app/services';
import './styles.css';

// A new version takes over once the app is in the background, so it never
// reloads in the middle of an edit or straight after launch.
registerSW({
  immediate: true,
  onNeedReload() {
    const reload = () => {
      if (document.visibilityState === 'hidden') {
        void repository.flushed().then(() => location.reload());
      }
    };
    document.addEventListener('visibilitychange', reload);
    reload();
  },
});

const root = createRoot(document.getElementById('root')!);

repository.load().then(
  () => {
    startBackgroundSync();
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  },
  () => {
    root.render(
      <div className="fatal" role="alert">
        <h1>PocketDots cannot open its storage</h1>
        <p>
          Private browsing or blocked site data can cause this. Nothing was changed. Reload to try
          again.
        </p>
        <button type="button" className="button button-red" onClick={() => location.reload()}>
          Reload
        </button>
      </div>,
    );
  },
);

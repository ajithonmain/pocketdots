import '@fontsource-variable/roboto';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { repository, startBackgroundSync } from './app/services';
import { startUpdates } from './app/update';
import './styles.css';

// Started first, so a fixed version can arrive even when storage fails to open.
startUpdates();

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

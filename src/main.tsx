import '@fontsource-variable/roboto';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { repository, startBackgroundSync } from './app/services';
import './styles.css';

registerSW({ immediate: true });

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

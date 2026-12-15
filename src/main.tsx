import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const rootEl = document.getElementById('root')!;

try {
  createRoot(rootEl).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>
  );
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  rootEl.innerHTML = `<div style="padding:24px;font-family:sans-serif;max-width:480px;margin:40px auto"><h2>Errore di avvio</h2><p>${msg.replace(/</g, '&lt;')}</p></div>`;
}

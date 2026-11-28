import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './styles/index.css';

// Auto-recover from stale lazy-chunk hashes after a new deployment
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    try {
      const lastReload = Number(window.sessionStorage.getItem('cozel_chunk_reload_at') || '0');
      if (Date.now() - lastReload > 15_000) {
        window.sessionStorage.setItem('cozel_chunk_reload_at', String(Date.now()));
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

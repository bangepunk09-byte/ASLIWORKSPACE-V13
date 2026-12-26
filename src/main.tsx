import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.jsx';
import { preloadInitialRoute } from './lib/routePreload';
import { clearChunkRetryFlags, recoverFromChunkError } from './lib/lazyWithRetry';
import './index.css';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void recoverFromChunkError('vite_preload');
  });
}

createRoot(document.getElementById('root')!).render(<App />);

if (typeof window !== 'undefined') {
  (window as any).__asliAppMounted = true;
  setTimeout(() => {
    try {
      sessionStorage.removeItem('asli_boot_autorecover_ts');
      clearChunkRetryFlags();
    } catch {}
  }, 3000);
  const runPreload = () => {
    try {
      preloadInitialRoute(window.location.pathname);
    } catch {}
  };
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(runPreload);
  } else {
    setTimeout(runPreload, 0);
  }
}

const initServiceWorker = () => {
  if (!import.meta.env.PROD) {
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          regs.forEach((reg) => {
            reg.unregister().catch(() => {});
          });
        }).catch(() => {});
      }
    } catch {}
    return;
  }
  try {
    const hadController =
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      Boolean(navigator.serviceWorker.controller);
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        updateSW(true);
      },
    });
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && hadController) {
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        try {
          const lastReload = Number(sessionStorage.getItem('circle_sw_reload_ts') || '0');
          if (Date.now() - lastReload > 10000) {
            sessionStorage.setItem('circle_sw_reload_ts', String(Date.now()));
            window.location.reload();
          }
        } catch {}
      });
    }
  } catch {}
};

if (typeof window !== 'undefined') {
  const scheduleSW = () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(initServiceWorker, { timeout: 2500 });
    } else {
      setTimeout(initServiceWorker, 1500);
    }
  };
  if (document.readyState === 'complete') {
    scheduleSW();
  } else {
    window.addEventListener('load', scheduleSW, { once: true });
  }
}


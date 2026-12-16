import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { setupGlobalButtonEffects } from './lib/buttonEffects';

const SESSION_ACTIVE_KEY = 'sanyatrust_session_active';

/**
 * Purges browser Cache Storage entries so stale bundled assets or pages are
 * never served across app restarts or updates, while leaving Firebase Auth
 * IndexedDB/localStorage intact.
 */
export async function clearAppCaches(): Promise<void> {
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.update().catch(() => undefined)));
    }
  } catch {
    // Ignore SW update errors when offline
  }
}

function setupLifecycleCacheClearing(): void {
  if (typeof window === 'undefined') return;

  // If this is a fresh open after the app/tab was closed, clear leftover caches first
  try {
    const isSameSession = window.sessionStorage.getItem(SESSION_ACTIVE_KEY);
    if (!isSameSession) {
      void clearAppCaches();
      window.sessionStorage.setItem(SESSION_ACTIVE_KEY, '1');
    }
  } catch {
    void clearAppCaches();
  }

  const handleAppClose = () => {
    try {
      window.sessionStorage.removeItem(SESSION_ACTIVE_KEY);
    } catch {
      // Ignore
    }
    void clearAppCaches();
  };

  window.addEventListener('pagehide', handleAppClose);
  window.addEventListener('beforeunload', handleAppClose);
}

setupLifecycleCacheClearing();
setupGlobalButtonEffects();

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    void clearAppCaches().then(() => updateSW(true));
  },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    void registration.update().catch(() => undefined);
    window.setInterval(() => {
      if (navigator.onLine) {
        void registration.update().catch(() => undefined);
      }
    }, 30 * 60 * 1000);
  },
});

createRoot(document.getElementById('root')!).render(<App />);

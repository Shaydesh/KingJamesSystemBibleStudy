import { useEffect } from 'react';
import { startServiceWorkerLifecycle } from '../utils/serviceWorkerLifecycle';

export function useServiceWorkerUpdate() {
  useEffect(() => startServiceWorkerLifecycle(import.meta.env.DEV), []);

  return {
    updateAvailable: false,
    refresh: () => window.location.reload(),
    dismiss: () => {},
  };
}

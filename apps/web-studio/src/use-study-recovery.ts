import { useEffect, type RefObject } from 'react';
import type { Studio } from './studio';

/** Un brouillon exact après une période calme. L’archive explicite est gérée par ProjectFiles. */
export function useStudyRecovery(studio: RefObject<Studio | null>, initialKey: string | null) {
  useEffect(() => {
    const instance = studio.current;
    if (!initialKey || !instance) return;
    const controller = new AbortController();
    let lastSaved = initialKey,
      observed: string | null = null,
      observedAt = 0;
    let disposed = false,
      saving = false,
      retryAfter = 0;
    const check = async () => {
      if (saving || document.hidden || performance.now() < retryAfter) return;
      const key = instance.recoveryKey();
      if (key !== observed) {
        observed = key;
        observedAt = performance.now();
        return;
      }
      if (!key || key === lastSaved || performance.now() - observedAt < 2000) return;
      const startedAt = Date.now();
      saving = true;
      try {
        const { encodeStudyInWorker } = await import('./study-encoding');
        if (disposed || document.hidden || instance.recoveryKey() !== key) return;
        const project = await instance.captureProject();
        const bytes = await encodeStudyInWorker(project, controller.signal);
        const { saveRecoveryLook } = await import('./look-library-storage');
        if (disposed || instance.recoveryKey() !== key) return;
        await saveRecoveryLook(project.look.title, bytes, startedAt);
        lastSaved = key;
      } catch {
        // Un quota ou un stockage indisponible doit laisser le pinceau utilisable.
        retryAfter = performance.now() + 60_000;
      } finally {
        saving = false;
      }
    };
    const interval = window.setInterval(() => {
      void check();
    }, 1000);
    return () => {
      disposed = true;
      controller.abort();
      window.clearInterval(interval);
    };
  }, [studio, initialKey]);
}

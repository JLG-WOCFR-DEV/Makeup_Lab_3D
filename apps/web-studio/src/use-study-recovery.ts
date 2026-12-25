import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Studio } from './studio';
import { StudyRecovery, type DraftStatus } from './study-recovery';

const OFF: DraftStatus = { state: 'idle', savedAt: null, unsaved: false };

/**
 * Un brouillon exact après une période calme (`draft-status-v1`). L’archive explicite est gérée par ProjectFiles.
 * Renvoie l’état du brouillon et une nouvelle tentative immédiate.
 */
export function useStudyRecovery(studio: RefObject<Studio | null>, initialKey: string | null) {
  const [status, setStatus] = useState<DraftStatus>(OFF);
  const recovery = useRef<StudyRecovery | null>(null);
  useEffect(() => {
    const instance = studio.current;
    if (!initialKey || !instance) return;
    const draft = new StudyRecovery(initialKey, {
      key: () => instance.recoveryKey(),
      hidden: () => document.hidden,
      now: () => performance.now(),
      clock: () => Date.now(),
      capture: async signal => {
        const { encodeStudyInWorker } = await import('./study-encoding');
        const project = await instance.captureDraft();
        return project && { title: project.look.title, bytes: await encodeStudyInWorker(project, signal) };
      },
      store: async (title, bytes, startedAt) => {
        const { saveRecoveryLook } = await import('./look-library-storage');
        return saveRecoveryLook(title, bytes, startedAt);
      },
    });
    recovery.current = draft;
    const unsubscribe = draft.subscribe(() => setStatus(draft.status));
    const interval = window.setInterval(() => {
      void draft.tick();
    }, 1000);
    return () => {
      window.clearInterval(interval);
      unsubscribe();
      draft.dispose();
      recovery.current = null;
      setStatus(OFF);
    };
  }, [studio, initialKey]);
  const retry = useCallback(() => {
    void recovery.current?.retry();
  }, []);
  /** Rendu interrompu : plus de capture, l'heure du dernier brouillon validé reste affichée. */
  const halt = useCallback(() => {
    recovery.current?.halt();
  }, []);
  return { status, retry, halt, active: !!initialKey };
}

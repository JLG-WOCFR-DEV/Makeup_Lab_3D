import { useSyncExternalStore } from 'react';
import { INITIAL_SNAPSHOT, type StudioSnapshot } from './studio-types';

const liveKeys = new Set<keyof StudioSnapshot>([
  'hover',
  'uv',
  'region',
  'fps',
  'renderIdle',
  'p95FrameMs',
  'p99FrameMs',
  'maxFrameMs',
  'gpuInspectionPending',
  'renderCostMs',
  'lastPaintMs',
  'lastComposeMs',
  'brushReserve',
  'brushCapacity',
  'blenderReserve',
  'blenderRemoved',
  'mass',
  'materialTotals',
  'textureBytes',
  'simulationTick',
]);
function panelsChanged(previous: StudioSnapshot, next: StudioSnapshot) {
  return (Object.keys(next) as (keyof StudioSnapshot)[]).some(
    key => !liveKeys.has(key) && !Object.is(next[key], previous[key]),
  );
}

/** Publie les mesures volatiles sans réveiller les panneaux qui n'en dépendent pas. */
export function createStudioReadings() {
  let snapshot = INITIAL_SNAPSHOT;
  let panels = snapshot;
  const listeners = new Set<() => void>();
  return {
    read: () => snapshot,
    panels: () => panels,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    publish(next: StudioSnapshot, hoverOnly: boolean) {
      snapshot = next;
      if (!hoverOnly && panelsChanged(panels, next)) panels = next;
      for (const listener of listeners) listener();
    },
  };
}

export type StudioReadings = ReturnType<typeof createStudioReadings>;

const subscribeFallback = () => () => {};
export function useStudioReading<T>(
  store: StudioReadings | undefined,
  select: (snapshot: StudioSnapshot) => T,
  fallback = INITIAL_SNAPSHOT,
) {
  return useSyncExternalStore(store?.subscribe ?? subscribeFallback, () => select(store?.read() ?? fallback));
}

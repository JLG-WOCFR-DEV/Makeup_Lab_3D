import { useSyncExternalStore } from 'react';
import type { StudioSnapshot } from './studio-types';

export function createHoverStore() {
  let value: StudioSnapshot['hover'] = null;
  const listeners = new Set<() => void>();
  return {
    read: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(next: StudioSnapshot['hover']) {
      if (next?.label === value?.label && next?.allowed === value?.allowed) return;
      value = next;
      for (const listener of listeners) listener();
    },
  };
}
export function HoverRegion({ store, product }: { store: ReturnType<typeof createHoverStore>; product: string }) {
  const hover = useSyncExternalStore(store.subscribe, store.read);
  return (
    hover && (
      <div className={`zone-chip ${hover.allowed ? 'is-allowed' : 'is-blocked'}`} aria-hidden="true">
        <span className="zone-dot" />
        {hover.label}
        {!hover.allowed && <small>hors zone · {product}</small>}
      </div>
    )
  );
}

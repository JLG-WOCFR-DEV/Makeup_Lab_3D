import { useSyncExternalStore } from 'react';

// Sous ce seuil, le visage et le meuble ne tiennent plus côte à côte : la liste des collections reste en place.
const query = '(min-width: 801px)';
const subscribe = (change: () => void) => {
  const list = matchMedia(query);
  list.addEventListener('change', change);
  return () => list.removeEventListener('change', change);
};
export const useShelfAvailable = () => useSyncExternalStore(subscribe, () => matchMedia(query).matches);

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_RECENT_SHADES,
  SHADES_KEY,
  normalizeShades,
  recordRecentShade,
  resetShadeShortcutsCache,
  shadeShortcuts,
  shortcutShades,
  subscribeShades,
  toggleFavoriteShade,
} from '../apps/web-studio/src/shade-preferences';

const storage = () => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => {
      values.set(k, v);
    },
  };
};

describe('shade-shortcuts-v1 : favoris et teintes récentes', () => {
  beforeEach(resetShadeShortcutsCache);
  afterEach(() => vi.unstubAllGlobals());
  it('mémorise favoris et récentes, sans doublon, récentes bornées', () => {
    const local = storage();
    vi.stubGlobal('localStorage', local);
    expect(shadeShortcuts()).toEqual({ favorites: [], recent: [] });
    let calls = 0;
    const stop = subscribeShades(() => calls++);
    for (const id of ['a', 'b', 'c', 'b', 'd', 'e', 'f', 'g', 'h']) recordRecentShade(id);
    expect(shadeShortcuts().recent).toEqual(['h', 'g', 'f', 'e', 'd', 'b']);
    expect(shadeShortcuts().recent).toHaveLength(MAX_RECENT_SHADES);
    recordRecentShade('h'); // déjà en tête : rien n'est réécrit
    toggleFavoriteShade('c');
    toggleFavoriteShade('d');
    toggleFavoriteShade('c');
    expect(shadeShortcuts().favorites).toEqual(['d']);
    expect(calls).toBe(12);
    stop();
    expect(JSON.parse(local.values.get(SHADES_KEY)!)).toEqual(shadeShortcuts());
    resetShadeShortcutsCache();
    expect(shadeShortcuts().favorites).toEqual(['d']);
  });
  it('raccourcis : favoris d’abord, puis récentes non favorites, parmi les teintes de l’étape', () => {
    const shades = { favorites: ['rouge', 'teint'], recent: ['gloss', 'rouge', 'baume', 'teint'] };
    expect(shortcutShades(shades, new Set(['rouge', 'gloss', 'baume']))).toEqual([
      { id: 'rouge', favorite: true },
      { id: 'gloss', favorite: false },
      { id: 'baume', favorite: false },
    ]);
    expect(shortcutShades(shades, new Set(['rouge', 'gloss', 'baume']), 2)).toHaveLength(2);
  });
  it('une valeur corrompue ou un stockage bloqué donne des listes vides et ne lève jamais', () => {
    expect(normalizeShades({ favorites: ['a', 3, '', 'a'], recent: 'x' })).toEqual({ favorites: ['a'], recent: [] });
    const local = storage();
    local.values.set(SHADES_KEY, '{oops');
    vi.stubGlobal('localStorage', local);
    expect(shadeShortcuts()).toEqual({ favorites: [], recent: [] });
    resetShadeShortcutsCache();
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqué');
      },
      setItem: () => {
        throw new Error('bloqué');
      },
    });
    expect(() => {
      toggleFavoriteShade('a');
      recordRecentShade('b');
    }).not.toThrow();
    expect(shadeShortcuts()).toEqual({ favorites: ['a'], recent: ['b'] });
  });
});

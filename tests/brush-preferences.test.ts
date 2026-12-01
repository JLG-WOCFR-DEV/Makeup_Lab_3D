import { afterEach, describe, expect, it, vi } from 'vitest';
import { preferredBrushUnlimited, rememberBrushUnlimited } from '../apps/web-studio/src/brush-preferences';

describe('pinceau illimité', () => {
  afterEach(() => vi.unstubAllGlobals());
  const storage = () => {
    const values = new Map<string, string>();
    return {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => {
        values.set(k, v);
      },
    };
  };
  it('est activé par défaut et mémorise le choix', () => {
    vi.stubGlobal('localStorage', storage());
    expect(preferredBrushUnlimited()).toBe(true);
    rememberBrushUnlimited(false);
    expect(preferredBrushUnlimited()).toBe(false);
    rememberBrushUnlimited(true);
    expect(preferredBrushUnlimited()).toBe(true);
  });
  it('reste activé si le stockage est indisponible', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqué');
      },
      setItem: () => {
        throw new Error('bloqué');
      },
    });
    expect(preferredBrushUnlimited()).toBe(true);
    expect(() => rememberBrushUnlimited(false)).not.toThrow();
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  WELCOME_KEY,
  isWelcomeChoice,
  rememberWelcome,
  shouldWelcome,
} from '../apps/web-studio/src/welcome-preferences';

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

describe('welcome-v1 : accueil de la première ouverture', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('s’affiche tant qu’aucun choix n’est mémorisé, puis plus jamais seul', () => {
    const local = storage();
    vi.stubGlobal('localStorage', local);
    expect(shouldWelcome('')).toBe(true);
    rememberWelcome('free');
    expect(local.values.get(WELCOME_KEY)).toBe('free');
    expect(shouldWelcome('')).toBe(false);
  });
  it('une fermeture compte comme un choix', () => {
    vi.stubGlobal('localStorage', storage());
    rememberWelcome('closed');
    expect(shouldWelcome('')).toBe(false);
  });
  it('une adresse d’étape ou d’exemple passe directement à ce qu’elle demande', () => {
    vi.stubGlobal('localStorage', storage());
    expect(shouldWelcome('?step=lips')).toBe(false);
    expect(shouldWelcome('?example=soft-glam')).toBe(false);
    expect(shouldWelcome('?textures=ktx2')).toBe(true);
  });
  it('une valeur inconnue ou un stockage bloqué n’empêche pas l’accueil et ne lève jamais', () => {
    const local = storage();
    local.values.set(WELCOME_KEY, 'autre');
    vi.stubGlobal('localStorage', local);
    expect(shouldWelcome('')).toBe(true);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqué');
      },
      setItem: () => {
        throw new Error('bloqué');
      },
    });
    expect(shouldWelcome('')).toBe(true);
    expect(() => rememberWelcome('style')).not.toThrow();
    expect(isWelcomeChoice('resume')).toBe(true);
    expect(isWelcomeChoice('')).toBe(false);
  });
});

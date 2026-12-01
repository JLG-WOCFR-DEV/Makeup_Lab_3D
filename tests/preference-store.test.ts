import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  readChoice,
  readJSONPreference,
  readPreference,
  writeJSONPreference,
  writePreference,
} from '../apps/web-studio/src/preference-store';
import {
  preferredEyelashes,
  preferredHairAppearance,
  preferredHairColor,
  preferredHairShading,
  preferredSkinShading,
  preferredSparkle,
} from '../apps/web-studio/src/render-preferences';
import { eyelashSettings } from '../apps/web-studio/src/eyelash-styles';

/** Lecture partagée des préférences (lot 5.4) : mêmes replis que les anciens blocs try/catch de chaque module. */
function memoryStorage(entries: Record<string, string> = {}) {
  const data = new Map(Object.entries(entries));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
    data,
  };
}
const blocked = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceeded');
  },
};
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('preference-store', () => {
  it('lit, écrit et normalise ; une valeur inconnue ou corrompue rend le repli', () => {
    const storage = memoryStorage({ choix: 'b', json: '{"a":1}', cassé: '{' });
    vi.stubGlobal('localStorage', storage);
    const valid = (v: unknown): v is 'a' | 'b' => v === 'a' || v === 'b';
    expect(readPreference('choix')).toBe('b');
    expect(readChoice('choix', valid, 'a')).toBe('b');
    expect(readChoice('absent', valid, 'a')).toBe('a');
    expect(
      readJSONPreference(
        'json',
        v => v,
        () => 'repli',
      ),
    ).toEqual({ a: 1 });
    expect(
      readJSONPreference(
        'cassé',
        v => v,
        () => 'repli',
      ),
    ).toBe('repli');
    expect(
      readJSONPreference(
        'absent',
        v => v,
        () => 'repli',
      ),
    ).toBeNull();
    expect(
      readJSONPreference(
        'json',
        () => {
          throw new Error('normalisation');
        },
        () => 'repli',
      ),
    ).toBe('repli');
    writePreference('x', 'y');
    writeJSONPreference('z', { b: 2 });
    expect(storage.data.get('x')).toBe('y');
    expect(storage.data.get('z')).toBe('{"b":2}');
  });
  it('un stockage bloqué ne lève jamais et rend les valeurs par défaut des préférences de rendu', () => {
    vi.stubGlobal('localStorage', blocked);
    expect(readPreference('k')).toBeNull();
    expect(() => writePreference('k', 'v')).not.toThrow();
    expect(() => writeJSONPreference('k', {})).not.toThrow();
    expect(preferredSparkle()).toBe('off');
    expect(preferredSkinShading()).toBe(true);
    expect(preferredHairShading()).toBe('hair-shading-v15');
    expect(preferredEyelashes()).toEqual(eyelashSettings());
    expect(preferredHairAppearance()).toEqual(preferredHairAppearance());
  });
  it('consulte la clé historique seulement quand la clé courante est absente', () => {
    const storage = memoryStorage({ ancienne: '"v1"' });
    vi.stubGlobal('localStorage', storage);
    const read = () =>
      readJSONPreference(
        'courante',
        value => value,
        () => 'défaut',
        'ancienne',
      );
    expect(read()).toBe('v1');
    writeJSONPreference('courante', 'v2');
    expect(read()).toBe('v2');
    writePreference('courante', '{');
    expect(read()).toBe('défaut');
    expect(storage.getItem('ancienne')).toBe('"v1"');
  });
  it('les anciennes entrées de préférence gardent leur lecture', () => {
    vi.stubGlobal(
      'localStorage',
      memoryStorage({
        'makeup-lab.hair-shading.v9': 'hair-shading-v13',
        'makeup-lab.skin-shading.v1': 'off',
        'makeup-lab.hair-color.v1': '"texte"',
      }),
    );
    expect(preferredHairShading()).toBe('hair-shading-v15');
    expect(preferredSkinShading()).toBe(false);
    expect(preferredHairColor('brown')).toEqual(preferredHairColor('brown'));
  });
});

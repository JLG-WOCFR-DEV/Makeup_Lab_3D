import { describe, expect, it } from 'vitest';
// @ts-expect-error module JavaScript des pilotes, sans déclaration de types.
import { selectEngines } from '../scripts/proof-engines.mjs';

const profiles = [{ name: 'gpu' }, { name: 'cpu' }, { name: 'mobile' }];

describe('selectEngines', () => {
  it('parcourt tous les profils sans sélection', () => {
    expect(selectEngines(profiles, undefined)).toEqual(profiles);
    expect(selectEngines(profiles, '')).toEqual(profiles);
  });

  it('garde les profils nommés, mobile compris', () => {
    expect(selectEngines(profiles, 'cpu,mobile').map((p: { name: string }) => p.name)).toEqual(['cpu', 'mobile']);
    expect(selectEngines(profiles, ' gpu ').map((p: { name: string }) => p.name)).toEqual(['gpu']);
    expect(selectEngines(['gpu', 'cpu'], 'cpu', (e: string) => e)).toEqual(['cpu']);
  });

  it('refuse un profil inconnu au lieu de ne rien parcourir', () => {
    expect(() => selectEngines(profiles, 'webgl')).toThrow(/inconnu.*webgl/);
    expect(() => selectEngines(profiles, 'gpu,webgl')).toThrow(/webgl/);
  });

  it('refuse une sélection vide', () => {
    expect(() => selectEngines(profiles, ',')).toThrow(/inconnu/);
    expect(() => selectEngines([], undefined)).toThrow(/Aucun profil/);
  });
});

import { afterEach, expect, it, vi } from 'vitest';
import { preferredHairShading, rememberHairShading } from '../apps/web-studio/src/render-preferences';
afterEach(() => vi.unstubAllGlobals());
it('adopte les reflets doux sans effacer v11 et permet de le choisir explicitement', () => {
  const key = 'makeup-lab.hair-shading.v7', values = new Map([[key, 'hair-shading-v11']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  expect(preferredHairShading()).toBe('hair-shading-v13'); expect(values.get(key)).toBe('hair-shading-v11');
  rememberHairShading('hair-shading-v11'); expect(preferredHairShading()).toBe('hair-shading-v11');
});
it('adopte la correction des modes stables puis respecte un retour explicite à la comparaison', () => {
  const old = 'makeup-lab.hair-shading.v1', values = new Map([[old, 'hair-shading-v5'], ['legacy-look', 'preserved']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  expect(preferredHairShading()).toBe('hair-shading-v13'); expect(values.get(old)).toBe('hair-shading-v5');
  rememberHairShading('hair-shading-v5'); expect(preferredHairShading()).toBe('hair-shading-v5');
  rememberHairShading('hair-shading-v6'); expect(preferredHairShading()).toBe('hair-shading-v6');
  expect(values.get('legacy-look')).toBe('preserved');
});
it('garde les anciennes comparaisons explicitement choisies', () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key.endsWith('.v1') ? 'epic-hair-cards-v1' : null });
  expect(preferredHairShading()).toBe('epic-hair-cards-v1');
});

it('adopte la couverture rasante depuis v7 sans réécrire la préférence précédente', () => {
  const key = 'makeup-lab.hair-shading.v3', values = new Map([[key, 'hair-shading-v7']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  expect(preferredHairShading()).toBe('hair-shading-v13');
  expect(values.get(key)).toBe('hair-shading-v7');
  rememberHairShading('hair-shading-v7'); expect(preferredHairShading()).toBe('hair-shading-v7');
  rememberHairShading('hair-shading-v8'); expect(preferredHairShading()).toBe('hair-shading-v8');
});

it('migre v6 vers le suivi caméra sans écraser les anciennes préférences ni les comparaisons explicites', () => {
  const values = new Map([['makeup-lab.hair-shading.v2', 'hair-shading-v6']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  expect(preferredHairShading()).toBe('hair-shading-v13');
  expect(values.get('makeup-lab.hair-shading.v2')).toBe('hair-shading-v6');
  rememberHairShading('hair-shading-v6'); expect(preferredHairShading()).toBe('hair-shading-v6');
  rememberHairShading('hair-shading-v7'); expect(preferredHairShading()).toBe('hair-shading-v7');
});

it('migre v8 vers le rendu courant en conservant une comparaison explicitement enregistrée', () => {
  const values = new Map([['makeup-lab.hair-shading.v4','hair-shading-v8']]);
  vi.stubGlobal('localStorage',{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value)});
  expect(preferredHairShading()).toBe('hair-shading-v13');
  rememberHairShading('hair-shading-v8');expect(preferredHairShading()).toBe('hair-shading-v8');
  expect(values.get('makeup-lab.hair-shading.v4')).toBe('hair-shading-v8');
});

it('migre v9 vers la lumière volumique et respecte une comparaison v9 explicite', () => {
  const values = new Map([['makeup-lab.hair-shading.v5', 'hair-shading-v9']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  expect(preferredHairShading()).toBe('hair-shading-v13');
  rememberHairShading('hair-shading-v9'); expect(preferredHairShading()).toBe('hair-shading-v9');
  expect(values.get('makeup-lab.hair-shading.v5')).toBe('hair-shading-v9');
});

it('migre v10 vers les mèches naturelles et respecte une comparaison v10 explicite', () => {
  const values = new Map([['makeup-lab.hair-shading.v6', 'hair-shading-v10']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  expect(preferredHairShading()).toBe('hair-shading-v13');
  rememberHairShading('hair-shading-v10'); expect(preferredHairShading()).toBe('hair-shading-v10');
  expect(values.get('makeup-lab.hair-shading.v6')).toBe('hair-shading-v10');
});

it('migre les reflets doux vers les dégradés et respecte une comparaison v12 explicite', () => {
  const values = new Map([['makeup-lab.hair-shading.v8', 'hair-shading-v12']]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  expect(preferredHairShading()).toBe('hair-shading-v13');
  rememberHairShading('hair-shading-v12'); expect(preferredHairShading()).toBe('hair-shading-v12');
  expect(values.get('makeup-lab.hair-shading.v8')).toBe('hair-shading-v12');
  values.set('makeup-lab.hair-shading.v9', 'invalid'); values.set('makeup-lab.hair-shading.v8', 'hair-shading-v11');
  expect(preferredHairShading()).toBe('hair-shading-v11');
});

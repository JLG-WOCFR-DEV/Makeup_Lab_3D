import { readFileSync, existsSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import {
  PORTRAIT_APPEARANCE,
  portraitAppearance,
  portraitAppearancePatch,
  rememberPortraitAppearance,
} from '../apps/web-studio/src/portrait-appearance';
import { preferredHair } from '../apps/web-studio/src/avatar-hair';
import { preferredBrows, preferredBrowTint } from '../apps/web-studio/src/brows';
import { preferredEyeColor, preferredHairShading, preferredHairTint } from '../apps/web-studio/src/render-preferences';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { FACE_PORTRAITS, FACE_PORTRAITS_V3 } from '../packages/domain/src/face-portraits';

afterEach(() => vi.unstubAllGlobals());
const storage = () => {
  const entries = new Map([
    ['makeup-lab.hair-shading.v1', 'hair-shading-v5'],
    ['legacy-look', '{"preserved":true}'],
  ]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => entries.set(key, value),
  });
  return entries;
};
it.each(FACE_PORTRAITS.map(p => p.id))('%s : coiffure et sourcils installés sur les neuf avatars', id => {
  const p = portraitAppearance(id)!.options,
    root = 'apps/web-studio/public/assets/avatars/';
  const hair = JSON.parse(readFileSync(root + 'makeup-neutral/hair/manifest.json', 'utf8'));
  expect(existsSync(root + 'makeup-neutral/hair/' + hair.styles[p.hairStyle].geometry)).toBe(true);
  for (const face of METAHUMAN_FACES) {
    const brows = JSON.parse(readFileSync(`${root}${face.id}/brows/brows.json`, 'utf8'));
    expect(existsSync(`${root}${face.id}/brows/${brows.styles[p.brows].file}`), face.id).toBe(true);
  }
});
it('ne réinterprète pas le neutre ou une forme personnalisée', () => {
  for (const id of ['neutral', 'custom', 'missing', '__proto__']) expect(portraitAppearancePatch(id, {})).toBeNull();
});
it('distingue les quatre portraits par la coupe, les sourcils et les iris', () => {
  const appearances = FACE_PORTRAITS_V3.map(({ id }) => portraitAppearance(id)!.options);
  for (const key of ['hairStyle', 'brows', 'eyeColor'] as const)
    expect(new Set(appearances.map(a => a[key])).size, key).toBe(4);
});
it('préserve le modèle de fibres choisi et active la couleur sur les anciennes cartes', () => {
  for (const hairShading of ['hair-shading-v1', 'hair-shading-v4', 'hair-shading-v5'] as const)
    expect(portraitAppearancePatch('elise', { hairShading })).not.toHaveProperty('hairShading');
  expect(portraitAppearancePatch('clara', { hairShading: 'epic-hair-cards-v1' })!.hairShading).toBe('hair-shading-v4');
  const patch = portraitAppearancePatch('elise', {})!;
  patch.eyeColor = 'brown';
  expect(PORTRAIT_APPEARANCE.portraits.elise.options.eyeColor).toBe('green');
  expect(Object.keys(patch).sort()).toEqual(['browTint', 'brows', 'eyeColor', 'hairStyle', 'hairTint']);
});
it.each(FACE_PORTRAITS.map(p => p.id))('%s : mémorise seulement les préférences de rendu existantes', id => {
  const entries = storage(),
    patch = portraitAppearancePatch(id, { hairShading: 'hair-shading-v5' })!;
  rememberPortraitAppearance(patch);
  expect({
    hairStyle: preferredHair(),
    hairTint: preferredHairTint(),
    brows: preferredBrows(),
    browTint: preferredBrowTint(),
    eyeColor: preferredEyeColor(),
  }).toEqual(patch);
  expect(preferredHairShading()).toBe('hair-shading-v17');
  expect(entries.get('legacy-look')).toBe('{"preserved":true}');
  expect(entries.size).toBe(7);
});
it('fonctionne aussi quand la mémorisation est indisponible', () => {
  vi.stubGlobal('localStorage', {
    setItem() {
      throw new Error('Quota');
    },
  });
  expect(() => rememberPortraitAppearance(portraitAppearancePatch('elise', {})!)).not.toThrow();
});

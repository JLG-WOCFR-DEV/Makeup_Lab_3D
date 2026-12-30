import { expect, it } from 'vitest';
import { lightingSettings, lightingPreset } from '../apps/web-studio/src/lighting';
import { portraitCrop, previewLightingSettings } from '../apps/web-studio/src/lighting-previews';
import { bareStudio } from './bare-studio';

it('compare le look avec les réglages réellement appliqués par le guide', () => {
  const current = lightingSettings({
    lighting: 'ringlight',
    kelvin: 7200,
    exposureEV: -0.4,
    toneMapping: 'agx',
    ambientOcclusion: false,
  });
  expect(previewLightingSettings(current, 'ringlight')).toEqual(current);
  expect(previewLightingSettings(current, 'rembrandt')).toEqual({
    ...current,
    preset: 'rembrandt',
    kelvin: lightingPreset('rembrandt').kelvin,
    exposureEV: 0,
  });
  expect(current.kelvin).toBe(7200);
  expect(current.exposureEV).toBe(-0.4);
});

it('recadre les côtés du studio large et conserve toute la hauteur aux petits écrans', () => {
  expect(portraitCrop(1600, 900)).toEqual({ x: 440, width: 720, height: 900 });
  expect(portraitCrop(320, 600)).toEqual({ x: 0, width: 320, height: 600 });
});

it('ouvert pendant une préparation, le guide attend son tour au lieu de rester vide', async () => {
  const snapshot = { ready: true, error: null as string | null, preparingShaders: true },
    studio = bareStudio({
      snapshot,
      surface: { hairLoading: false, browLoading: false, skinLoading: false },
      lightingPreviewQueue: Promise.resolve(),
      withProjectIO: async () => void done.push('aperçus'),
    }),
    done: string[] = [],
    open = () => studio.captureLightingPreviews({ signal: new AbortController().signal, onPreview: () => {} });
  const job = open();
  await new Promise(resolve => setTimeout(resolve, 120));
  expect(done).toEqual([]);
  snapshot.preparingShaders = false;
  await job;
  expect(done).toEqual(['aperçus']);
  // Une erreur du rendu, elle, se dit tout de suite.
  Object.assign(snapshot, { error: 'Carte graphique perdue', preparingShaders: true });
  await expect(open()).rejects.toThrow('Le rendu est interrompu');
  expect(done).toHaveLength(1);
});

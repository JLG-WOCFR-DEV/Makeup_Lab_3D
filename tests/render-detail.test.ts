import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ADVANCED_DIALS,
  RENDER_DETAIL_KEY,
  advancedDialCount,
  isAdvancedDial,
  preferredRenderDetail,
  rememberRenderDetail,
  simpleDialConfig,
} from '../apps/web-studio/src/render-detail';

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
const CONFIG = {
  Cheveux: {
    'Animer les mèches': true,
    Qualité: { type: 'select', options: [], default: 'hair-shading-v15' },
    'Densité · %': [100, 65, 200, 5],
    Rétablir: { type: 'action', label: 'x' },
  },
  Peau: { 'Détails de peau': true, 'Peau vivante': true },
  Cils: {
    'Cils du haut': {
      Style: { type: 'select', options: [], default: 'natural' },
      'Épaisseur · %': [100, 50, 150, 5],
      'Longueur · %': [100, 50, 150, 5],
    },
  },
  'Visage vivant': {
    _collapsed: true,
    'Animer le visage': true,
    'Intensité · %': [100, 0, 150, 5],
    'Faire la moue': { type: 'action', label: 'moue' },
  },
  Zones: { 'Contours en pointillés': { type: 'select', options: [], default: 'off' } },
};

describe('render-detail-v1 : réglages Simple / Avancé', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('Simple par défaut, choix mémorisé, stockage bloqué toléré', () => {
    const local = storage();
    vi.stubGlobal('localStorage', local);
    expect(preferredRenderDetail()).toBe('simple');
    rememberRenderDetail('advanced');
    expect(local.values.get(RENDER_DETAIL_KEY)).toBe('advanced');
    expect(preferredRenderDetail()).toBe('advanced');
    local.values.set(RENDER_DETAIL_KEY, 'expert');
    expect(preferredRenderDetail()).toBe('simple');
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('bloqué');
      },
      setItem: () => {
        throw new Error('bloqué');
      },
    });
    expect(preferredRenderDetail()).toBe('simple');
    expect(() => rememberRenderDetail('simple')).not.toThrow();
  });
  it('les modèles de comparaison et réglages experts sont classés Avancé, les choix d’apparence restent Simple', () => {
    for (const path of [
      'Cheveux.Qualité',
      'Peau.Peau vivante',
      'Pigments.Composition',
      'Yeux.Cornée et larmes',
      'Éclairage.Rendu des couleurs',
      'Cils.Cils du bas.Densité · %',
    ])
      expect(isAdvancedDial(path), path).toBe(true);
    for (const path of [
      'Cheveux.Teinte',
      'Yeux.Couleur',
      'Éclairage.Ambiance',
      'Éclairage.Exposition',
      'Graphismes.Niveau',
      'Zones.Contours en pointillés',
      'Pigments.Paillettes et nacres',
      'Cils.Cils du haut.Intensité de la couleur · %',
    ])
      expect(isAdvancedDial(path), path).toBe(false);
    expect(ADVANCED_DIALS.every(path => !path.endsWith(' '))).toBe(true);
  });
  it('élague la configuration sans toucher aux réglages simples, et retire les groupes vidés', () => {
    const simple = simpleDialConfig(CONFIG);
    expect(simple).toEqual({
      Cheveux: {
        'Animer les mèches': true,
        'Densité · %': [100, 65, 200, 5],
        Rétablir: { type: 'action', label: 'x' },
      },
      Cils: {
        'Cils du haut': {
          Style: { type: 'select', options: [], default: 'natural' },
          'Longueur · %': [100, 50, 150, 5],
        },
      },
      'Visage vivant': { _collapsed: true, 'Animer le visage': true },
      Zones: CONFIG.Zones,
    });
    expect(advancedDialCount(CONFIG)).toBe(6);
    expect(advancedDialCount(simple)).toBe(0);
  });
});

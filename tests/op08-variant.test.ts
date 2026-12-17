import { describe, expect, it, vi } from 'vitest';
import { createStudyLook } from '../packages/domain/src';
import { captureLookScene } from '../apps/web-studio/src/look-capture';
import { imagePixelRatio } from '../apps/web-studio/src/look-images';
import type { StudioOptions } from '../apps/web-studio/src/studio-types';
import {
  createVariantLock,
  VARIANT_COMPARE,
  variantMismatches,
  variantMismatchMessage,
  variantTitles,
  type VariantRenderState,
} from '../apps/web-studio/src/variant-lock';

const options = (patch: Partial<StudioOptions> = {}): StudioOptions =>
  ({
    tool: 'deposit',
    productId: 'blush-rose-free',
    radius: 0.03,
    pressure: 0.6,
    before: false,
    view: 'material',
    lighting: 'ringlight',
    metahumanFace: 'makeup-neutral',
    hairStyle: 'bob',
    ...patch,
  }) as StudioOptions;
const state = (patch: Partial<VariantRenderState> = {}): VariantRenderState => ({
  options: options(),
  directLight: null,
  quality: null,
  backdrop: null,
  width: 1280,
  height: 720,
  ...patch,
});
const lock = createVariantLock(state(), [1, 2, 3], [0, -0.6, 2]);

describe('variant-compare-v1 · verrou de vue', () => {
  it('garde la caméra et la lumière du départ', () => {
    expect(lock.model).toBe(VARIANT_COMPARE.model);
    expect(lock.position).toEqual([1, 2, 3]);
    expect(lock.target).toEqual([0, -0.6, 2]);
    expect(lock.light).toEqual({
      lighting: 'ringlight',
      kelvin: undefined,
      exposureEV: undefined,
      toneMapping: undefined,
      ambientOcclusion: undefined,
      directLight: null,
    });
  });

  it('ignore outil, produit, avant/après, aides et mouvement', () => {
    const changed = state({
      options: options({
        tool: 'orbit',
        productId: 'rouge-free',
        radius: 0.08,
        before: true,
        view: 'wireframe',
        zoneOutlines: 'all',
        brushSymmetry: true,
        hairMotion: true,
        jewelryMotion: true,
        faceMotion: { enabled: true } as StudioOptions['faceMotion'],
      }),
    });
    expect(variantMismatches(lock, changed)).toEqual([]);
  });

  it('refuse une comparaison entre deux lumières, personnages, rendus ou tailles', () => {
    expect(
      variantMismatches(lock, state({ options: options({ lighting: 'daylight' as StudioOptions['lighting'] }) })),
    ).toEqual(['light']);
    expect(variantMismatches(lock, state({ directLight: { azimuth: 40, elevation: 10 } }))).toEqual(['light']);
    expect(variantMismatches(lock, state({ backdrop: 'texture-uuid' }))).toEqual(['light']);
    expect(
      variantMismatches(lock, state({ options: options({ hairStyle: 'afro' as StudioOptions['hairStyle'] }) })),
    ).toEqual(['character']);
    expect(variantMismatches(lock, state({ options: options({ pigmentModel: 'alpha' }) }))).toEqual(['render']);
    expect(variantMismatches(lock, state({ quality: 2 }))).toEqual(['render']);
    expect(variantMismatches(lock, state({ width: 1279 }))).toEqual(['frame']);
    expect(
      variantMismatches(
        lock,
        state({ options: options({ metahumanFace: 'asha' as StudioOptions['metahumanFace'], kelvin: 4000 }) }),
      ),
    ).toEqual(['character', 'light']);
  });

  it('ne dépend pas de l’ordre des réglages ni des valeurs absentes', () => {
    const reordered = {
      ...options(),
      hairStyle: 'bob',
      metahumanFace: 'makeup-neutral',
      kelvin: undefined,
    } as StudioOptions;
    expect(variantMismatches(lock, state({ options: reordered }))).toEqual([]);
  });

  it('explique la raison en français', () => {
    expect(variantMismatchMessage(['light'])).toContain('la lumière a changé depuis l’original');
    expect(variantMismatchMessage(['character', 'frame'])).toContain('et la taille de la fenêtre ont changé');
  });

  it('nomme l’original et la variante dans la limite de Mes looks', () => {
    expect(variantTitles('Soft glam')).toEqual({ original: 'Soft glam · original', variant: 'Soft glam · variante' });
    expect(variantTitles('   ').original).toBe('Étude · original');
    expect(variantTitles('Soft glam · original').original).toBe('Soft glam · original');
    expect(variantTitles('Soft glam · variante · original').variant).toBe('Soft glam · variante');
    const long = variantTitles('é'.repeat(200));
    expect(Array.from(long.variant).length).toBeLessThanOrEqual(140);
  });
});

describe('variant-compare-v1 · capture', () => {
  it('rend la variante à résolution fixe, indépendante du ratio courant', () => {
    expect(imagePixelRatio(1280, 720, 1, 'variant')).toBe(1);
    expect(imagePixelRatio(1280, 720, 2, 'variant')).toBe(1);
    expect(imagePixelRatio(640, 360, 0.75, 'variant')).toBe(2);
  });

  it('ne rend qu’une image maquillée et restaure la vue', () => {
    let ratio = 1.5,
      before = true,
      renders = 0;
    const indicators = [{ visible: true }];
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: () => undefined }) };
    vi.stubGlobal('document', { createElement: () => ({ ...canvas }) });
    try {
      const image = captureLookScene('variant', {
        look: createStudyLook([]),
        before,
        indicators,
        renderer: {
          getSize: v => v.set(640, 360),
          getPixelRatio: () => ratio,
          setPixelRatio: value => {
            ratio = value ?? ratio;
          },
          domElement: { width: 1280, height: 720 } as HTMLCanvasElement,
        },
        compose: next => {
          before = next;
        },
        prepareView: () => undefined,
        restoreView: () => undefined,
        syncOutlines: () => undefined,
        canRender: () => true,
        render: () => {
          if (renders++ === 0) {
            expect(before).toBe(false);
            expect(ratio).toBe(2);
            expect(indicators[0]!.visible).toBe(false);
          }
        },
      }) as HTMLCanvasElement;
      expect(image.width).toBe(1280);
      expect(before).toBe(true);
      expect(ratio).toBe(1.5);
      expect(indicators[0]!.visible).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

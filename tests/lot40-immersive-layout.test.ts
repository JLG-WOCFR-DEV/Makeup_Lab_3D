import { beforeEach, describe, expect, it } from 'vitest';
import {
  LAYOUT_KEY,
  LAYOUT_MODES,
  STEP_MEMORY_KEY,
  initialLayout,
  preferredLayout,
  readStepMemory,
  rememberLayout,
  rememberStepChoice,
  shouldOpenDrawerInitially,
} from '../apps/web-studio/src/immersive-layout';
import {
  NO_VIEW_INSET,
  VIEW_INSET,
  clampViewInset,
  isEmptyViewInset,
  stepViewInset,
  viewOffsetFor,
} from '../apps/web-studio/src/view-inset';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
    },
  });
});

describe('studio-view-inset-v1', () => {
  it('sans couverture, aucune vue décalée (pixels identiques)', () => {
    expect(viewOffsetFor(1440, 900, NO_VIEW_INSET)).toBeNull();
    expect(viewOffsetFor(0, 900, { top: 0, right: 300, bottom: 0, left: 0 })).toBeNull();
  });

  it('centre l’image au milieu de la zone visible, avec un recul borné', () => {
    const W = 1440,
      H = 900,
      inset = { top: 0, right: 394, bottom: 0, left: 0 };
    const view = viewOffsetFor(W, H, inset)!;
    const scale = view.width / W;
    expect(scale).toBeGreaterThan(1);
    expect(scale).toBeLessThanOrEqual(VIEW_INSET.maxScale);
    expect(view.height / H).toBeCloseTo(scale, 12);
    // Le pixel d'écran au centre de la zone visible voit le centre de l'image virtuelle.
    const cx = (W - inset.right) / 2;
    expect(view.x + cx * scale).toBeCloseTo(W / 2, 9);
    expect(view.y + (H / 2) * scale).toBeCloseTo(H / 2, 9);
  });

  it('borne une couverture plus large que la scène', () => {
    const clamped = clampViewInset({ right: 5000, left: -20 }, 800, 600);
    expect(clamped.left).toBe(0);
    expect(800 - clamped.right).toBeGreaterThanOrEqual(VIEW_INSET.minVisible);
    expect(isEmptyViewInset(clampViewInset(null, 800, 600))).toBe(true);
  });

  it('anime vers la cible et s’y accroche', () => {
    const target = { top: 0, right: 400, bottom: 0, left: 0 };
    let current = NO_VIEW_INSET;
    for (let i = 0; i < 60; i++) current = stepViewInset(current, target, 0.3);
    expect(current).toBe(target);
  });
});

describe('immersive-layout-v1', () => {
  it('unifie la mise en page sur Liquid Glass plein écran et ouvre le tiroir pour les bancs ?step=', () => {
    expect(LAYOUT_MODES).toEqual(['immersive']);
    expect(initialLayout('')).toBe('immersive');
    expect(initialLayout('?step=makeup')).toBe('immersive');
    expect(initialLayout('?step=makeup&layout=immersive')).toBe('immersive');
    expect(initialLayout('?layout=classique')).toBe('immersive');
    store.set(LAYOUT_KEY, 'classic');
    expect(preferredLayout()).toBe('immersive');
    rememberLayout('immersive');
    expect(store.get(LAYOUT_KEY)).toBe('immersive');
    expect(shouldOpenDrawerInitially('')).toBe(false);
    expect(shouldOpenDrawerInitially('?step=makeup')).toBe(true);
    expect(shouldOpenDrawerInitially('?step=lighting')).toBe(true);
  });

  it('mémoire par étape : outil de peinture et produit, jamais Rotation', () => {
    let memory = readStepMemory();
    expect(memory).toEqual({});
    memory = rememberStepChoice(memory, 'levres', 'smudge', 'rouge-velours');
    memory = rememberStepChoice(memory, 'levres', 'orbit', undefined);
    expect(memory.levres).toEqual({ tool: 'smudge', product: 'rouge-velours' });
    const same = rememberStepChoice(memory, 'levres', 'smudge', 'rouge-velours');
    expect(same).toBe(memory);
    expect(readStepMemory()).toEqual(memory);
  });

  it('ignore une mémoire corrompue', () => {
    store.set(STEP_MEMORY_KEY, JSON.stringify({ teint: { tool: 'laser', product: 3 }, yeux: 'x' }));
    expect(readStepMemory()).toEqual({});
    store.set(STEP_MEMORY_KEY, '{');
    expect(readStepMemory()).toEqual({});
  });
});

describe('feuille mobile à crans (lot 40b)', () => {
  it('choisit le cran le plus proche de la hauteur glissée', async () => {
    const { nearestDetent, SHEET_DETENTS } = await import('../apps/web-studio/src/ImmersiveChrome');
    expect(SHEET_DETENTS).toEqual(['peek', 'half', 'full']);
    expect(nearestDetent(0.2)).toBe('peek');
    expect(nearestDetent(0.5)).toBe('half');
    expect(nearestDetent(0.9)).toBe('full');
  });
});

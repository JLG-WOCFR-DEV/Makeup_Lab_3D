import { describe, expect, it, vi, afterEach } from 'vitest';
import { SHELF_CELLS } from '../apps/web-studio/src/shelf-categories';
import { SHELF_GUIDE, shelfGuideLine } from '../apps/web-studio/src/shelf-guide';
import { RENDER_QUALITIES, renderQualityOf } from '../apps/web-studio/src/render-quality';
import { qualityPatch } from '../apps/web-studio/src/QualitySwitch';
import type { StudioOptions } from '../apps/web-studio/src/studio-types';

afterEach(() => vi.unstubAllGlobals());
describe('shelf-guide-v1', () => {
  it('explique chaque rayon de l’étagère, et seulement eux', () => {
    expect(Object.keys(SHELF_GUIDE).sort()).toEqual(SHELF_CELLS.map(cell => cell.id).sort());
    for (const cell of SHELF_CELLS) {
      const guide = SHELF_GUIDE[cell.id]!;
      for (const text of Object.values(guide)) { expect(text.length).toBeGreaterThan(20); expect(text.length).toBeLessThan(170); expect(text.endsWith('.')).toBe(true); }
      expect(shelfGuideLine(cell.id)).toBe(`${cell.label} — ${guide.purpose}`);
    }
    expect(shelfGuideLine('inconnu')).toBe('');
  });
});
describe('modes de graphisme', () => {
  it('chaque mode écrit ses réglages, se reconnaît ensuite et mémorise ses préférences', () => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); } });
    const options = { lighting: 'ring', kelvin: 5200, exposureEV: .3, hairTint: 'auburn' } as unknown as StudioOptions;
    for (const { id, settings } of RENDER_QUALITIES) {
      const patch = qualityPatch(id, options), next = { ...options, ...patch };
      expect(renderQualityOf({ pixelRatio: next.pixelRatio, hairShading: next.hairShading, hairFibres: next.hairFibres, hairFibreMode: next.hairFibreMode, ambientOcclusion: next.ambientOcclusion })).toBe(id);
      expect(Object.keys(patch).sort()).toEqual(['ambientOcclusion', 'hairFibreMode', 'hairFibres', 'hairShading', 'pixelRatio']);
      expect(stored.get('makeup-lab.pixel-ratio.v1')).toBe(String(settings.pixelRatio));
      const lighting = JSON.parse(stored.get('makeup-lab.lighting.v1')!);
      expect(lighting.ambientOcclusion).toBe(settings.ambientOcclusion); expect(lighting.kelvin).toBe(5200); expect(lighting.exposureEV).toBe(.3); expect(lighting.preset).toBe('ring');
    }
  });
});

import { describe, expect, it } from 'vitest';
import { DEFAULT_PIXEL_RATIO, PIXEL_RATIOS, RENDER_QUALITIES, pixelRatioCap, renderQuality, renderQualityOf } from '../apps/web-studio/src/render-quality';
import { HAIR_SHADING_MODELS } from '../apps/web-studio/src/hair-shading';

describe('render-quality-v1 : niveaux d’affichage', () => {
  it('sans aucune préférence, les réglages historiques valent Haut', () => {
    expect(DEFAULT_PIXEL_RATIO).toBe(1.5);
    expect(renderQualityOf({})).toBe('high');
  });
  it('chaque niveau se reconnaît, un réglage fin donne Personnalisé', () => {
    for (const { id, settings } of RENDER_QUALITIES) {
      expect(renderQualityOf(settings)).toBe(id);
      expect(renderQualityOf({ ...settings, hairFibres: settings.hairFibres === 1 ? .95 : 1 })).toBe('custom');
      expect(renderQualityOf({ ...settings, ambientOcclusion: !settings.ambientOcclusion })).toBe('custom');
      expect(HAIR_SHADING_MODELS).toContain(settings.hairShading);
      expect(PIXEL_RATIOS.map(entry => Number(entry.value))).toContain(settings.pixelRatio);
    }
    expect(renderQualityOf({ ...renderQuality('high').settings, hairShading: 'hair-shading-v12' })).toBe('custom');
  });
  it('les niveaux sont ordonnés du plus coûteux au plus léger', () => {
    const [high, medium, low] = RENDER_QUALITIES.map(level => level.settings);
    expect(high!.pixelRatio).toBeGreaterThan(medium!.pixelRatio); expect(medium!.pixelRatio).toBeGreaterThan(low!.pixelRatio);
    // Moyen garde les fibres de lisière (hair-fibres-v1) ; Bas n'en garde aucune.
    expect([high!.hairFibreMode, medium!.hairFibreMode]).toEqual(['full', 'edges']); expect(low!.hairFibres).toBe(0);
    expect([high!.ambientOcclusion, medium!.ambientOcclusion, low!.ambientOcclusion]).toEqual([true, true, false]);
  });
  it('une densité inconnue retombe sur 1,5×', () => {
    for (const bad of [undefined, null, 'x', 2, 0, -1]) expect(pixelRatioCap(bad)).toBe(1.5);
    expect(pixelRatioCap('1.25')).toBe(1.25); expect(pixelRatioCap(1)).toBe(1);
  });
});

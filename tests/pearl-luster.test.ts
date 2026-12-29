import { describe, expect, it } from 'vitest';
import { PEARL_LUSTER, nacreTint } from '../apps/web-studio/src/pearl-luster';

describe('pearl-luster-v1', () => {
  it('rose de face, vert au bord, sans changer la luminance', () => {
    const [r, g, b] = nacreTint(1),
      edge = nacreTint(0);
    expect(Math.min(r, b)).toBeGreaterThan(g + 0.8);
    expect(edge[1]).toBeGreaterThan(Math.max(edge[0], edge[2]) + 0.6);
    for (let k = 0; k <= 10; k++) {
      const [x, y, z] = nacreTint(k / 10);
      expect(x * 0.2126 + y * 0.7152 + z * 0.0722).toBeCloseTo(0, 10);
    }
  });
  it('glisse sans à-coup de l’un à l’autre', () => {
    for (let k = 0; k < 100; k++) {
      const a = nacreTint(k / 100),
        b = nacreTint((k + 1) / 100);
      expect(Math.max(...a.map((v, i) => Math.abs(v - b[i]!)))).toBeLessThan(0.05);
    }
  });
  it('reste une teinte légère du corps', () => {
    for (let k = 0; k <= 10; k++)
      expect(Math.max(...nacreTint(k / 10).map(Math.abs)) * PEARL_LUSTER.tint).toBeLessThan(0.05);
  });
});

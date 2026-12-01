import { expect, it } from 'vitest';
import { comparisonLayout } from '../apps/web-studio/src/lighting-export';

it('réserve deux panneaux identiques sans réduire un portrait 4:5', () => {
  const frame = { width: 400, height: 500 };
  expect(comparisonLayout(frame)).toEqual({
    width: 1608,
    height: 1116,
    panel: { width: 768, height: 960 },
    left: [24, 816],
    top: 132,
  });
});

it('préserve le format et borne la taille du PNG sur les cadres larges ou étroits', () => {
  for (const frame of [
    { width: 800, height: 200 },
    { width: 150, height: 600 },
  ]) {
    const layout = comparisonLayout(frame);
    expect(layout.panel.width).toBeLessThanOrEqual(768);
    expect(layout.panel.height).toBeLessThanOrEqual(960);
    expect(layout.panel.width / layout.panel.height).toBeCloseTo(frame.width / frame.height);
  }
  expect(() => comparisonLayout({ width: 0, height: 500 })).toThrow();
});

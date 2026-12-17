import { describe, it, expect, vi } from 'vitest';
import { loupePosition, mobilePaintOptions, drawLoupe } from '../apps/web-studio/src/mobile-paint';

describe('Peinture tactile à une main', () => {
  it('garde la disposition d’origine tant que les options ne sont pas explicitement activées', () => {
    for (const raw of [null, undefined, {}, 'oui', { left: 1, loupe: 'false', brushes: [] }]) {
      expect(mobilePaintOptions(raw)).toEqual({ left: false, loupe: false, brushes: false });
    }
    expect(mobilePaintOptions({ left: true, brushes: true })).toEqual({ left: true, loupe: false, brushes: true });
  });
  it('décale la loupe du côté libre selon la main', () => {
    expect(loupePosition(180, 300, 390, 844, true).x).toBeGreaterThan(180 - 52);
    expect(loupePosition(180, 300, 390, 844, false).x).toBeLessThan(180 - 52);
  });
  it.each([
    [320, 568],
    [390, 844],
    [844, 390],
  ])('garde le doigt hors de la loupe en %i × %i', (width, height) => {
    for (const x of [0, width / 2, width])
      for (const y of [0, 90, 145, 146, height])
        for (const left of [true, false]) {
          const pos = loupePosition(x, y, width, height, left);
          expect(pos.x >= 0 && pos.y >= 0 && pos.x + 104 <= width && pos.y + 104 <= height).toBe(true);
          expect(Math.hypot(pos.x + 52 - x, pos.y + 52 - y)).toBeGreaterThan(52);
        }
  });
  it('garde le point source au centre avec un canevas décalé, à densité variable', () => {
    vi.stubGlobal('innerWidth', 390);
    vi.stubGlobal('innerHeight', 844);
    try {
      const ctx = { clearRect: vi.fn(), drawImage: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), stroke: vi.fn() };
      const lens = { hidden: true, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement;
      const source = {
        width: 640,
        height: 1200,
        getBoundingClientRect: () => ({ width: 320, height: 400, left: 10, top: 45 }),
      } as HTMLCanvasElement;
      drawLoupe(lens, source, 15, 50, false);
      expect(ctx.drawImage).toHaveBeenCalledWith(source, -42, -63, 104, 156, 0, 0, 208, 208);
      expect(lens.hidden).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

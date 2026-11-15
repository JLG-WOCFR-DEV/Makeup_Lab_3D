import { describe, expect, it } from 'vitest';
import { clampPanelWidth, MIN_FACE_WIDTH, panelBounds, parsePanelWidths } from '../apps/web-studio/src/panel-widths';

describe('largeurs des panneaux', () => {
  it('garde au visage sa largeur minimale à côté du meuble', () => {
    expect(panelBounds('shelf', 1680)).toEqual([340, 1680 - MIN_FACE_WIDTH]);
    expect(panelBounds('shelf', 801)).toEqual([340, 441]);
  });
  it('limite les panneaux latéraux à la largeur de la fenêtre', () => {
    expect(panelBounds('products', 2560)).toEqual([180, 420]);
    expect(panelBounds('inspector', 2560)).toEqual([200, 480]);
    expect(panelBounds('inspector', 1000)).toEqual([200, 300]);
  });
  it('ne produit jamais une borne maximale sous le minimum', () => {
    expect(panelBounds('shelf', 500)).toEqual([340, 340]);
    expect(panelBounds('products', 400)).toEqual([180, 180]);
  });
  it('arrondit et borne la largeur choisie', () => {
    expect(clampPanelWidth(12, [180, 420])).toBe(180);
    expect(clampPanelWidth(900, [180, 420])).toBe(420);
    expect(clampPanelWidth(300.4, [180, 420])).toBe(300);
  });
  it('ignore une préférence corrompue sans perdre les valeurs valides', () => {
    expect(parsePanelWidths(null)).toEqual({});
    expect(parsePanelWidths('600')).toEqual({});
    expect(parsePanelWidths({ shelf: 600, products: 'large', inspector: -4, face: 300 })).toEqual({ shelf: 600 });
    expect(parsePanelWidths({ inspector: Number.NaN })).toEqual({});
  });
});

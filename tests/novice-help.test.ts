import { describe, expect, it } from 'vitest';
import { CATALOG } from '../packages/domain/src';
import { productHelp, COLLECTION_HELP, STEP_HELP } from '../apps/web-studio/src/novice-help';
import { WORKFLOW_STEPS } from '../apps/web-studio/src/workflow-steps';
import { SHELF_CELLS } from '../apps/web-studio/src/shelf-categories';
import { LOOK_STYLES } from '../apps/web-studio/src/look-styles';
import { STYLE_REFERENCES } from '../apps/web-studio/src/style-references';
describe('aides pour débuter', () => {
  it('explique chaque étape, collection et type du catalogue', () => {
    expect(WORKFLOW_STEPS.filter(step => !STEP_HELP[step.id])).toEqual([]);
    expect(SHELF_CELLS.filter(cell => !COLLECTION_HELP[cell.id])).toEqual([]);
    expect(CATALOG.entries.filter(entry => !productHelp(entry.product.id)).map(entry => entry.kind)).toEqual([]);
  });
  it('associe les onze styles à des références distinctes avec une description', () => {
    expect(LOOK_STYLES).toHaveLength(11);
    expect(new Set(LOOK_STYLES.map(style => STYLE_REFERENCES[style.id]!.src)).size).toBe(11);
    expect(LOOK_STYLES.every(style => STYLE_REFERENCES[style.id]!.alt.length > 70)).toBe(true);
  });
});

import { placeTooltip } from '../apps/web-studio/src/HelpTooltip';
describe('placement des aides', () => {
  const size = { width: 300, height: 136 },
    view = { width: 1440, height: 900 };
  it('ne recouvre jamais le bouton d’origine', () => {
    for (const beside of [false, true])
      for (let top = 0; top <= 840; top += 20)
        for (const left of [0, 6, 400, 1370]) {
          const box = { left, top, right: left + 64, bottom: top + 56 },
            at = placeTooltip(box, size, view, beside);
          expect(
            at.left < box.right &&
              at.left + size.width > box.left &&
              at.top < box.bottom &&
              at.top + size.height > box.top,
            `${beside} ${left} ${top}`,
          ).toBe(false);
          expect(at.left >= 12 && at.top >= 12 && at.left + 300 <= 1428 && at.top + 136 <= 888).toBe(true);
        }
  });
  it('laisse libres les étapes voisines du rail', () =>
    expect(placeTooltip({ left: 6, top: 830, right: 70, bottom: 886 }, size, view, true).left).toBeGreaterThanOrEqual(
      76,
    ));
});

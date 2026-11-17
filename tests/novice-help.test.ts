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
  it('associe les six styles à des références distinctes avec une description', () => {
    expect(LOOK_STYLES).toHaveLength(6);
    expect(new Set(LOOK_STYLES.map(style => STYLE_REFERENCES[style.id]!.src)).size).toBe(6);
    expect(LOOK_STYLES.every(style => STYLE_REFERENCES[style.id]!.alt.length > 70)).toBe(true);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { CATALOG } from '../packages/domain/src';
import {
  EMPTY_SETUP_PAIR,
  MAX_SAVED_BRUSHES,
  createSetupSnapshot,
  deleteMyBrush,
  matchesCommandQuery,
  productSearchMeta,
  productUndertone,
  recordSetup,
  saveMyBrush,
  savedMyBrushes,
  swapSetup,
} from '../apps/web-studio/src/quick-resume';
import { shortcutAction } from '../apps/web-studio/src/shortcuts';

const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
    clear: () => storage.clear(),
  },
});

describe('quick-resume-v1 (OP-24)', () => {
  beforeEach(() => storage.clear());

  it('bascule entre les deux derniers réglages sans perdre le précédent lors d’un glisser de taille', () => {
    const lip = CATALOG.entries.find(
      e => e.product.family === 'cream' && e.product.allowedRegions.includes('upperLip'),
    )!.product;
    const blush = CATALOG.entries.find(e => e.product.family === 'powder')!.product;

    let pair = EMPTY_SETUP_PAIR;
    pair = recordSetup(
      pair,
      createSetupSnapshot('lips', lip, { brush: 'lip', radius: 0.01, pressure: 0.6, tool: 'deposit' }),
    );
    expect(pair.previous).toBeNull();

    // Passer à un autre produit promeut l'ancien en `previous`.
    pair = recordSetup(
      pair,
      createSetupSnapshot('sculpt', blush, { brush: 'angled', radius: 0.035, pressure: 0.5, tool: 'deposit' }),
    );
    expect(pair.previous?.productId).toBe(lip.id);
    expect(pair.current?.productId).toBe(blush.id);

    // Glisser le diamètre sur le blush ne doit PAS écraser le rouge précédent.
    pair = recordSetup(
      pair,
      createSetupSnapshot('sculpt', blush, { brush: 'angled', radius: 0.05, pressure: 0.5, tool: 'deposit' }),
    );
    expect(pair.previous?.productId).toBe(lip.id);
    expect(pair.current?.radius).toBe(0.05);

    // Une petite correction est gardée exactement : sur un liner, 0,002 change le trait.
    pair = recordSetup(
      pair,
      createSetupSnapshot('sculpt', blush, {
        brush: 'angled',
        radius: 0.052,
        pressure: 0.51,
        brushAngle: 0.3,
        tool: 'deposit',
      }),
    );
    expect(pair.current).toMatchObject({ radius: 0.052, pressure: 0.51, brushAngle: 0.3 });

    // Passer en rotation ne touche pas au couple.
    pair = recordSetup(
      pair,
      createSetupSnapshot('sculpt', blush, { brush: 'angled', radius: 0.05, pressure: 0.5, tool: 'orbit' }),
    );
    expect(pair.previous?.productId).toBe(lip.id);

    // Bascule A <-> B.
    const firstSwap = swapSetup(pair)!;
    expect(firstSwap.target.productId).toBe(lip.id);
    expect(firstSwap.target.radius).toBe(0.01);
    const secondSwap = swapSetup(firstSwap.pair)!;
    expect(secondSwap.target.productId).toBe(blush.id);
    expect(secondSwap.target).toMatchObject({ radius: 0.052, brushAngle: 0.3 });

    // Raccourci clavier X.
    expect(shortcutAction({ key: 'x', code: 'KeyX', metaKey: false, ctrlKey: false, altKey: false })).toEqual({
      type: 'swapSetup',
    });
  });

  it('ne propose pas de réglage précédent quand seule la taille a changé', () => {
    const product = CATALOG.entries[0]!.product;
    let pair = EMPTY_SETUP_PAIR;
    for (const radius of [0.02, 0.03, 0.05])
      pair = recordSetup(pair, createSetupSnapshot('complexion', product, { radius, pressure: 0.5, tool: 'deposit' }));
    expect(pair.previous).toBeNull();
    // Rien de changé : le même objet revient, sinon l'application se redessinerait sans fin.
    expect(recordSetup(pair, { ...pair.current! })).toBe(pair);
  });

  it('ne supprime jamais un pinceau enregistré quand la liste est pleine', () => {
    const settings = { radius: 0.02, pressure: 0.5, flow: 0.5, brushLoad: 0.5 };
    for (let i = 0; i < MAX_SAVED_BRUSHES; i++) saveMyBrush({ name: `P${i}`, brush: 'liner', settings, angle: 0 });
    saveMyBrush({ name: 'De trop', brush: 'liner', settings, angle: 0 });
    const names = savedMyBrushes().map(item => item.name);
    expect(names).toHaveLength(MAX_SAVED_BRUSHES);
    expect(names).toContain('P0');
    expect(names).not.toContain('De trop');
    expect(new Set(savedMyBrushes().map(item => item.id)).size).toBe(MAX_SAVED_BRUSHES);
  });

  it('enregistre, met à jour et supprime Mes pinceaux avec validation stricte', () => {
    expect(savedMyBrushes()).toEqual([]);
    const list1 = saveMyBrush({
      name: 'Liner ultra-fin',
      brush: 'liner',
      settings: { radius: 0.006, pressure: 0.85, flow: 0.6, brushLoad: 0.5 },
      angle: 0.25,
    });
    expect(list1).toHaveLength(1);
    expect(savedMyBrushes()[0]?.name).toBe('Liner ultra-fin');

    // Même nom (insensible à la casse) : met à jour sans dupliquer.
    const list2 = saveMyBrush({
      name: 'liner ultra-fin',
      brush: 'liner',
      settings: { radius: 0.008, pressure: 0.75, flow: 0.7, brushLoad: 0.6 },
      angle: 0,
    });
    expect(list2).toHaveLength(1);
    expect(list2[0]!.settings.radius).toBe(0.008);

    // Entrée invalide ignorée.
    saveMyBrush({
      name: 'Mauvais',
      brush: 'inexistant',
      settings: { radius: 0.01, pressure: 0.5, flow: 0.5, brushLoad: 0.5 },
      angle: 0,
    });
    expect(savedMyBrushes()).toHaveLength(1);

    const afterDelete = deleteMyBrush(list2[0]!.id);
    expect(afterDelete).toEqual([]);
  });

  it('indexe fini, famille et sous-ton pour la recherche multi-mots sans accents', () => {
    const gloss = CATALOG.entries.find(e => e.product.family === 'gloss')!.product;
    const glossMeta = productSearchMeta(gloss);
    expect(productUndertone(gloss)).toBeNull();
    expect(matchesCommandQuery({ label: 'Teinte · ' + gloss.label, ...glossMeta }, 'brillant levres')).toBe(true);
    expect(matchesCommandQuery({ label: 'Teinte · ' + gloss.label, ...glossMeta }, 'mat poudre')).toBe(false);

    const mattePowder = CATALOG.entries.find(e => e.finish === 'matte' && e.product.family === 'powder')!.product;
    const powderMeta = productSearchMeta(mattePowder);
    expect(matchesCommandQuery({ label: 'Teinte · ' + mattePowder.label, ...powderMeta }, 'mat poudre')).toBe(true);

    // Au moins un produit chaud et un produit froid/neutre dans le catalogue.
    const tones = new Set(CATALOG.entries.map(e => productUndertone(e.product)).filter(Boolean));
    expect(tones.has('chaud')).toBe(true);
    expect(tones.size).toBeGreaterThanOrEqual(2);
  });
});

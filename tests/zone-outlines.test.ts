import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildMask, parseCanonicalOBJ, REGION_IDS, type RegionMaskVersion } from '../packages/face-canonical/src/model';
import { catalogEntry, skinApplicationProduct } from '../packages/domain/src';
import { ZONE_OUTLINES, isZoneOutlineMode, preferredZoneOutlines, productPaintsLashes, signedZoneField, zoneClasses, zoneFields } from '../apps/web-studio/src/zone-outlines';

const face = parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
const size = 256;
const masks = new Map<RegionMaskVersion, Uint8Array>();
const mask = (version: RegionMaskVersion) => { let m = masks.get(version); if (!m) { m = buildMask(face, size, version); masks.set(version, m); } return m; };
const productFor = (id: string) => skinApplicationProduct(catalogEntry(id)!.product);

/** Toute paire de texels voisins de classes non neutres différentes porte des signes opposés : la limite est tracée. */
function crossings(classes: Int8Array, field: Float32Array) {
  let boundaries = 0, missed = 0, spurious = 0, jumps = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x + 1 < size; x++) for (const j of [y * size + x + 1, y + 1 < size ? (y + 1) * size + x : -1]) {
    if (j < 0) continue;
    const i = y * size + x, a = classes[i]!, b = classes[j]!, flips = Math.sign(field[i]!) !== Math.sign(field[j]!);
    if (a >= 0 && b >= 0 && a !== b) { boundaries++; if (!flips) missed++; }
    // Une inversion entre deux texels de même classe n'est un faux trait que si le champ y reste 1-lipschitzien :
    // le shader écarte les sauts plus raides (ZONE_OUTLINES.lipschitz), qui naissent entre deux limites opposées.
    // Aux jonctions de trois zones, une inversion douce peut rester collée à la limite : seule compte celle qui s'en écarte.
    else if (flips && Math.abs(field[i]! - field[j]!) <= ZONE_OUTLINES.lipschitz && Math.min(Math.abs(field[i]!), Math.abs(field[j]!)) > 1) spurious++;
    else if (flips) jumps++;
  }
  return { boundaries, missed, spurious, jumps };
}

describe('zone-outlines-v1', () => {
  it('donne la distance signée au milieu de deux texels, saturée à la portée', () => {
    const n = 16, classes = new Int8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) classes[y * n + x] = x < 5 ? 0 : x < 13 ? 1 : -1;
    const field = signedZoneField(classes, n, 4);
    expect(field[3 * n + 4]).toBeCloseTo(-.5, 6);
    expect(field[3 * n + 5]).toBeCloseTo(.5, 6);
    expect(field[3 * n + 1]).toBeCloseTo(-3.5, 6);
    expect(field[3 * n + 10]).toBe(4);
    // Les texels neutres reprennent leur voisin : pas de changement de signe au bord de l'îlot.
    expect(field[3 * n + 13]).toBe(field[3 * n + 12]);
    expect(field[3 * n + 15]).toBe(4);
  });

  it('suit le masque réel : rouge à lèvres sur les lèvres, fond de teint autour', () => {
    const lips = zoneClasses(mask('p1-regions-v8'), size, 'product', productFor('lipstick-carmin'));
    const m = mask('p1-regions-v8'), upper = REGION_IDS.indexOf('upperLip') + 1, lower = REGION_IDS.indexOf('lowerLip') + 1;
    let allowed = 0;
    for (let i = 0; i < m.length; i++) {
      expect(lips[i]).toBe(!m[i] ? -1 : m[i] === upper || m[i] === lower ? 2 : 0);
      allowed += lips[i] === 2 ? 1 : 0;
    }
    expect(allowed).toBeGreaterThan(100);
    const foundation = zoneClasses(m, size, 'product', productFor('fond-teint-dore'));
    for (let i = 0; i < m.length; i++) if (m[i] === upper) expect(foundation[i]).toBe(0);
  });

  it('trace chaque limite sans faux trait, pour chaque version de masque et les deux modes', () => {
    for (const version of ['p0-polygons-v1', 'p1-regions-v2', 'p1-regions-v4', 'p1-regions-v8'] as RegionMaskVersion[]) {
      // Deux classes : chaque limite change de signe, sans exception.
      const product = zoneClasses(mask(version), size, 'product', productFor('fard-prune'));
      const allowed = product.map(c => c < 0 ? -1 : c > 0 ? 1 : 0), usual = product.map(c => c < 0 ? -1 : c === 2 ? 1 : 0);
      const fields = zoneFields(product, size, 'product');
      expect(crossings(allowed, fields.limit)).toMatchObject({ missed: 0, spurious: 0 });
      if (fields.usual) expect(crossings(usual, fields.usual)).toMatchObject({ missed: 0, spurious: 0 });
      // Toutes les zones : seules les jonctions de trois zones (deux limites à égale distance) peuvent garder un signe.
      const all = zoneClasses(mask(version), size, 'all'), result = crossings(all, signedZoneField(all, size));
      expect(result.spurious).toBe(0);
      expect(result.missed).toBeLessThanOrEqual(Math.ceil(result.boundaries * .01));
    }
    const all = zoneClasses(mask('p1-regions-v8'), size, 'all');
    expect(crossings(all, signedZoneField(all, size)).boundaries).toBeGreaterThan(500);
  });

  it('distingue les zones d’usage : paupières pour un fard, joues pour un blush', () => {
    const m = mask('p1-regions-v8'), lids = [REGION_IDS.indexOf('rightEyelid') + 1, REGION_IDS.indexOf('leftEyelid') + 1];
    const cheeks = [REGION_IDS.indexOf('rightCheek') + 1, REGION_IDS.indexOf('leftCheek') + 1];
    const fard = zoneClasses(m, size, 'product', productFor('fard-prune')), blush = zoneClasses(m, size, 'product', productFor('blush-rose'));
    for (let i = 0; i < m.length; i++) {
      if (fard[i] === 2) expect(lids).toContain(m[i]);
      if (blush[i] === 2) expect(cheeks).toContain(m[i]);
    }
    expect(fard.includes(2)).toBe(true);
    expect(blush.includes(2)).toBe(true);
  });

  it('ne trace rien quand le produit n’a aucune zone de peau ou toutes', () => {
    const m = mask('p1-regions-v8');
    const none = zoneClasses(m, size, 'product', null);
    expect(signedZoneField(none, size).every(value => value === -ZONE_OUTLINES.reach || value === ZONE_OUTLINES.reach)).toBe(true);
    const lashes = productFor('mascara-noir');
    expect(productPaintsLashes(lashes)).toBe(true);
    expect(productPaintsLashes(productFor('lipstick-carmin'))).toBe(false);
  });

  it('respecte une restriction de zone (sous-zones d’application)', () => {
    const m = mask('p1-regions-v8'), free = zoneClasses(m, size, 'product', productFor('fond-teint-dore'));
    const restricted = zoneClasses(m, size, 'product', productFor('fond-teint-dore'), 'tZone');
    const count = (c: Int8Array) => c.reduce((sum, v) => sum + (v > 0 ? 1 : 0), 0);
    expect(count(restricted)).toBeGreaterThan(0);
    expect(count(restricted)).toBeLessThan(count(free));
  });

  it('préférence désactivée par défaut, sans stockage', () => {
    expect(preferredZoneOutlines()).toBe('off');
    expect(isZoneOutlineMode('product')).toBe(true);
    expect(isZoneOutlineMode('fill')).toBe(false);
  });

  it('calcule le champ 1024² en temps borné', () => {
    const big = buildMask(face, 1024, 'p1-regions-v8');
    const start = performance.now();
    const field = signedZoneField(zoneClasses(big, 1024, 'all'), 1024);
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(5000);
    expect(field.length).toBe(1024 * 1024);
    expect(field.some(value => Number.isNaN(value))).toBe(false);
  });
});

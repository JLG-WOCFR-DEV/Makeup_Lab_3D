import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PendingPointerStroke } from '../apps/web-studio/src/pending-pointer-stroke';
import { Studio } from '../apps/web-studio/src/studio';
import { LayerSession } from '../apps/web-studio/src/layer-session';
import {
  CATALOG,
  catalogEntry,
  createStudyLook,
  primaryLayersLook,
  skinApplicationProduct,
  deferredLayersLook,
  expandedStudyLook,
  withProductLayers,
  studyCapacity,
  allocationRefusal,
  STUDY_CAPACITY_V2,
  contactLook,
  filmLook,
  pickupLook,
  setLookFlow,
  interactiveGroomingLook,
  type MakeupLook,
  type FaceRegion,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { applicationKit } from '../apps/web-studio/src/kit';
import recipes from '../apps/web-studio/src/data/look-templates.json';
import { buildMask, parseCanonicalOBJ, regionAt, regionGrid } from '../packages/face-canonical/src/model';
import { encodeProject, decodeProject, sha256 } from '../packages/project-io/src/archive';
import { validateCheckpoint } from '../packages/paint-engine/src/checkpoint';
import { sameBits } from './same-bits';
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);

// Exerce la vraie admission Studio.addProduct / extendStudy sur le backend CPU.
// Seuls le rendu et sa notification sont absents de cette preuve de capacité.
it.each(recipes.templates)('prépare tous les produits de $label sans réserver de surface inutilisée', async recipe => {
  const look = primaryLayersLook(createStudyLook(applicationKit(CATALOG.defaultKit)));
  const studio = Object.assign(Object.create(Studio.prototype), {
    layerSession: new LayerSession(),
    pendingStroke: new PendingPointerStroke(),
    look,
    snapshot: { ready: true },
    ioLocks: 0,
    disposed: false,
    options: {},
    gpu: null,
    atlas: new PaintAtlas(16, buildMask(face, 16, 'p1-regions-v5'), (region, size) =>
      regionGrid(face, 'p1-regions-v5', region, size),
    ),
    emit() {},
  }) as Studio;
  for (const id of new Set(recipe.steps.map(step => step.product)))
    await studio.addProduct(skinApplicationProduct(catalogEntry(id)!.product));
  const prepared = studio.exportLook();
  expect(prepared.products.map(product => product.application?.sourceProductId)).toEqual(
    expect.arrayContaining(recipe.steps.map(step => step.product)),
  );
  expect(prepared.layers).toEqual(look.layers);
});

it('archive plus de 32 calques et 48 Mio uniquement en v0.15, sans modifier les champs ni les anciens formats', async () => {
  let look: MakeupLook = deferredLayersLook(createStudyLook(applicationKit(['lipstick-carmin'])));
  for (let i = 0; i < 31; i++) {
    const product = skinApplicationProduct({ ...catalogEntry('lipstick-carmin')!.product, id: `capacity-lip-${i}` });
    look = expandedStudyLook(withProductLayers(look, product, product.allowedRegions));
  }
  expect(look.layers).toHaveLength(62);
  expect(look.schemaVersion).toBe('0.15.0');
  expect(parseLook(JSON.stringify(look))).toEqual(look);
  for (const promoted of [
    contactLook(look),
    filmLook(look),
    pickupLook(look),
    setLookFlow(look, false),
    interactiveGroomingLook(look),
  ])
    expect(promoted.schemaVersion).toBe('0.15.0');
  expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.14.0' }))).toThrow(/capacités/);
  const mask = buildMask(face, 1024, 'p1-regions-v5');
  const atlas = new PaintAtlas(1024, mask, (region, size) => regionGrid(face, 'p1-regions-v5', region, size));
  atlas.replay(look);
  const checkpoint = atlas.checkpoint(look);
  expect(checkpoint.layout.count).toBeGreaterThan(2_000_000);
  checkpoint.material[0] = 0.125;
  checkpoint.material[1] = 0.25;
  checkpoint.material[3] = 0.5;
  checkpoint.scalar[0] = 0.75;
  expect(() => validateCheckpoint(checkpoint, { ...look, schemaVersion: '0.14.0' } as MakeupLook)).toThrow();
  const bytes = await encodeProject({ look, checkpoint, maskSha256: await sha256(mask) });
  expect(bytes.length).toBeGreaterThan(48 * 1024 * 1024);
  const restored = await decodeProject(bytes);
  expect(sameBits(restored.checkpoint.material, checkpoint.material)).toBe(true);
  expect(sameBits(restored.checkpoint.scalar, checkpoint.scalar)).toBe(true);
  expect(restored.look).toEqual(look);
});

it('conserve des plafonds explicites aux cellules, calques et produits', async () => {
  const layers = Array.from({ length: 64 }, (_, i) => ({ productId: `p${i}`, region: 'rightCheek' as const }));
  expect(allocationRefusal(layers, 'next', ['lowerLip'], undefined, STUDY_CAPACITY_V2)).toMatch(/64 calques/);
  expect(
    allocationRefusal(
      layers.slice(0, 20).map(layer => ({ ...layer, region: 'faceSkin' })),
      'next',
      ['lowerLip'],
      undefined,
      STUDY_CAPACITY_V2,
    ),
  ).toMatch(/capacité/);
  const look = deferredLayersLook(createStudyLook(applicationKit(CATALOG.defaultKit)));
  expect(studyCapacity(look).cells).toBe(2_000_000);
  expect(expandedStudyLook(look)).toBe(look);
  const studio = Object.assign(Object.create(Studio.prototype), {
    layerSession: new LayerSession(),
    pendingStroke: new PendingPointerStroke(),
    look: { ...look, products: Array(32).fill(look.products[0]) },
    snapshot: { ready: true },
    ioLocks: 0,
    disposed: false,
  }) as Studio;
  await expect(studio.addProduct(skinApplicationProduct(catalogEntry('fard-taupe')!.product))).rejects.toThrow(
    '32 produits',
  );
  let oversized: MakeupLook = deferredLayersLook(createStudyLook(applicationKit(['fond-teint-clair'])));
  for (let i = 0; i < 20; i++) {
    const product = skinApplicationProduct({ ...catalogEntry('fond-teint-clair')!.product, id: `capacity-skin-${i}` });
    oversized = expandedStudyLook(withProductLayers(oversized, product, ['faceSkin']));
  }
  expect(() => parseLook(JSON.stringify(oversized))).toThrow(/capacité de cellules/);
});

it.each(recipes.templates)('peut réserver les régions traversées de $label', async recipe => {
  const look = deferredLayersLook(createStudyLook(applicationKit(CATALOG.defaultKit)));
  const studio = Object.assign(Object.create(Studio.prototype), {
    layerSession: new LayerSession(),
    pendingStroke: new PendingPointerStroke(),
    look,
    snapshot: { ready: true },
    ioLocks: 0,
    disposed: false,
    options: { tool: 'deposit' },
    gpu: null,
    atlas: new PaintAtlas(16, buildMask(face, 16, 'p1-regions-v5'), (region, size) =>
      regionGrid(face, 'p1-regions-v5', region, size),
    ),
    emit() {},
  }) as Studio;
  const refused: string[] = [];
  for (const step of recipe.steps) {
    const product = skinApplicationProduct(catalogEntry(step.product)!.product);
    await studio.addProduct(product);
    const regions = new Set<FaceRegion>();
    for (const name of step.zones) {
      const zone = recipes.zones[name as keyof typeof recipes.zones];
      for (const path of zone.paths)
        for (const [u, v] of path)
          for (const x of zone.mirror ? [u!, 1 - u!] : [u!]) {
            const region = regionAt(face, { u: x, v: v! }, 'p1-regions-v5');
            if (region && product.allowedRegions.includes(region)) regions.add(region);
          }
    }
    for (const region of regions) {
      const reason = studio['layerRefusalFor'](product, region);
      if (reason) refused.push(`${step.product}/${region} : ${reason}`);
      else await studio['extendStudy'](product, [region]);
    }
  }
  expect(refused).toEqual([]);
});

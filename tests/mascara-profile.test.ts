import * as THREE from 'three/webgpu';
import { FiberInteractions } from '../apps/web-studio/src/fiber-interactions';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import {
  createStudyLook,
  deferredLayersLook,
  withProductLayers,
  MASCARA_PROFILE,
  mascaraProfileLook,
  mascaraProfileWeight,
  type BrushStroke,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { wideBrowsLook } from '../packages/domain/src/outer-skin';
import { cpuGroomCoating, gpuGroomCoating } from '../apps/web-studio/src/groom-coating';
import { applicationKit } from '../apps/web-studio/src/kit';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { FiniteBrushPlan } from '../packages/paint-engine/src/brush-transfer';
import { boundaryKeys } from '../packages/paint-engine/src/replay-cache';
import { strokeStamps } from '../packages/paint-engine/src/stamps';
import { regionCode } from '../packages/face-canonical/src/model';

/** mascara-profile-v1 (MakeupLook v0.22) : dépôt décroissant des racines vers les pointes, transfert historique sinon. */
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const [mascara, blush] = applicationKit(['mascara-brun', 'blush-rose']);
// Tiré racine → pointe d'un chemin de la recette clean girl (cils_droits, troisième chemin), ralenti à 60 Hz.
const path = [
  [0.8677, 0.0401],
  [0.8674, 0.0444],
  [0.8677, 0.0475],
];
function study(profile: boolean) {
  const look = withProductLayers(wideBrowsLook(deferredLayersLook(createStudyLook([mascara!, blush!]))), mascara!, [
    'rightEyelashes',
  ]);
  const promoted = profile ? mascaraProfileLook(look) : look,
    layer = promoted.layers[0]!;
  const samples = Array.from({ length: 24 }, (_, i) => {
    const t = i / 23,
      k = Math.min(1, t * 2),
      [a, b, c] = path as [number[], number[], number[]];
    const [u, v] =
      t < 0.5
        ? [a[0]! + (b[0]! - a[0]!) * k, a[1]! + (b[1]! - a[1]!) * k]
        : [b[0]! + (c[0]! - b[0]!) * (t * 2 - 1), b[1]! + (c[1]! - b[1]!) * (t * 2 - 1)];
    return { uv: { u, v }, pressure: 0.6, angleRad: 0, tMs: i * 16, simulationTick: 0 };
  });
  const stroke = {
    id: 'mascara',
    mode: 'deposit',
    layerId: layer.id,
    applicator: 'precision-tip',
    radiusUV: 0.004,
    load: 0.65,
    seed: 3,
    samples,
    transfer: { model: 'finite-brush-v1', flow: 1, ...(profile ? { profile: MASCARA_PROFILE.profile } : {}) },
    material: { model: 'surface-film-v1' },
  } as BrushStroke;
  promoted.strokes.push(stroke);
  return { look: promoted, stroke, layer };
}

it('le poids vaut 1 au ras des racines et descend sans à-coup jusqu’à la pointe', () => {
  expect(mascaraProfileWeight(0)).toBe(1);
  expect(mascaraProfileWeight(MASCARA_PROFILE.hold)).toBe(1);
  expect(mascaraProfileWeight(MASCARA_PROFILE.reach)).toBeCloseTo(MASCARA_PROFILE.tip, 12);
  expect(mascaraProfileWeight(1)).toBeCloseTo(MASCARA_PROFILE.tip, 12);
  let previous = 1;
  for (let d = 0; d <= 0.008; d += 0.0001) {
    const w = mascaraProfileWeight(d);
    expect(w).toBeLessThanOrEqual(previous + 1e-12);
    previous = w;
  }
});

it('seule une étude v0.21 passe en v0.22, et le profil est refusé ailleurs', () => {
  const { look } = study(true);
  expect(look.schemaVersion).toBe('0.22.0');
  expect(parseLook(JSON.stringify(look)).schemaVersion).toBe('0.22.0');
  const old = createStudyLook([mascara!]);
  expect(mascaraProfileLook(old)).toBe(old);
  expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.21.0' }))).toThrow();
  const onBlush = withProductLayers(look, blush!, ['rightCheek']) as MakeupLook;
  onBlush.strokes = [
    { ...look.strokes[0]!, layerId: onBlush.layers.find(layer => layer.productId === blush!.id)!.id } as BrushStroke,
  ];
  expect(() => parseLook(JSON.stringify(onBlush))).toThrow(/Profil de mascara/);
  // Le même geste sans profil reste lisible en v0.21 et en v0.22.
  expect(parseLook(JSON.stringify(study(false).look)).schemaVersion).toBe('0.21.0');
  // v0.23 (shade-swap-v1), v0.24 (= v0.23 + paintMapping) et v0.25 gardent le profil sans changer de version.
  for (const [version, extra] of [
    ['0.23.0', { shadeSwaps: [] }],
    ['0.24.0', { shadeSwaps: [], paintMapping: { model: 'skin-uv1-repair-v1' } }],
    // v0.25 (lot 30) = v0.24 + faceGems, paintMapping facultatif.
    ['0.25.0', { shadeSwaps: [], faceGems: [] }],
  ] as const) {
    const later = parseLook(JSON.stringify({ ...look, schemaVersion: version, ...extra }));
    expect(later.schemaVersion).toBe(version);
    expect(mascaraProfileLook(later)).toBe(later);
  }
});

it('le budget racine est intact, la pointe reçoit moins et la réserve garde la différence', () => {
  const plain = study(false),
    profiled = study(true);
  const mask = buildMask(face, 1024, 'p1-regions-v8'),
    grids = (region: Parameters<typeof regionGrid>[2], res: number) => regionGrid(face, 'p1-regions-v8', region, res);
  const stamps = strokeStamps(plain.stroke.samples, plain.stroke.radiusUV),
    grid = grids('rightEyelashes', 2048);
  const a = new FiniteBrushPlan(1024, mask, regionCode('rightEyelashes'), plain.stroke, mascara!, grid);
  const b = new FiniteBrushPlan(1024, mask, regionCode('rightEyelashes'), profiled.stroke, mascara!, grid);
  const pa = a.append(stamps),
    pb = b.append(stamps);
  expect(pb[0]!.scale).toBe(pa[0]!.scale);
  expect(a.report.transferred).toBeGreaterThan(0);
  expect(b.report.transferred).toBeLessThan(a.report.transferred);
  expect(b.report.remaining).toBeGreaterThan(a.report.remaining);
  expect(b.report.transferred + b.report.remaining * b.capacity).toBeCloseTo(
    a.report.transferred + a.report.remaining * a.capacity,
    12,
  );
  const fields = (entry: ReturnType<typeof study>) => {
    const atlas = new PaintAtlas(1024, mask, grids);
    atlas.configureSimulation(parseLook(JSON.stringify(entry.look)));
    atlas.applyStroke(entry.stroke, mascara!, entry.layer);
    const grid = atlas.gridOf(entry.layer.id),
      film = atlas.materialFields.get(entry.layer.id)!;
    let root = 0,
      tip = 0;
    for (let i = 0; i < grid.width * grid.height; i++) {
      const v = 1 - (grid.y0 + Math.floor(i / grid.width) + 0.5) / grid.resolution;
      if (v < 0.0425) root += film[i * 4]!;
      else if (v > 0.0455) tip += film[i * 4]!;
    }
    const uv = entry.stroke.samples[0]!.uv;
    const coat = cpuGroomCoating(entry.look, atlas)(uv, entry.layer.region);
    const state = atlas.checkpoint(entry.look);
    expect(gpuGroomCoating(entry.look, state.layout, state.scalar, state.material)(uv, entry.layer.region)).toEqual(
      coat,
    );
    if (entry.stroke.transfer?.profile) {
      expect(coat.mascaraVolume).toBeGreaterThan(0);
      entry.layer.visible = false;
      expect(cpuGroomCoating(entry.look, atlas)(uv, entry.layer.region).mascaraVolume).toBeUndefined();
    } else expect(coat.mascaraVolume).toBeUndefined();
    return { root, tip };
  };
  const p = fields(plain),
    q = fields(profiled);
  expect(p.root).toBeGreaterThan(0);
  expect(p.tip).toBeGreaterThan(0);
  expect(q.tip / q.root).toBeLessThan((0.8 * p.tip) / p.root);
});

it('le profil entre dans la clé des checkpoints', () => {
  const a = boundaryKeys(study(false).look),
    b = boundaryKeys(study(true).look);
  expect(a[0]).toBe(b[0]);
  expect(a.at(-1)).not.toBe(b.at(-1));
});

it('les bornes de sélection contiennent aussi la pointe épaissie après rejeu', () => {
  const geometry = new THREE.PlaneGeometry(0.002, 0.006, 1, 3);
  const positions = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv');
  geometry.setAttribute(
    'makeupUV',
    new THREE.Float32BufferAttribute(Array.from({ length: uv.count }, () => [0.8677, 0.0401]).flat(), 2),
  );
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()),
    root = new THREE.Group();
  root.add(mesh);
  const interactions = new FiberInteractions(root, [mesh], face);
  const { look } = study(true),
    rest = Float32Array.from(positions.array);
  try {
    for (const revision of [1, 2]) {
      positions.array.set(rest);
      interactions.update(look, false, () => ({ kind: 'mascara', coverage: 1, dry: 0, mascaraVolume: 1 }), revision);
      expect(geometry.boundingBox!.max.x).toBeGreaterThan(0.002);
      const point = new THREE.Vector3();
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i);
        expect(geometry.boundingBox!.containsPoint(point)).toBe(true);
        expect(geometry.boundingSphere!.containsPoint(point)).toBe(true);
      }
    }
  } finally {
    interactions.dispose();
    geometry.dispose();
    mesh.material.dispose();
  }
});

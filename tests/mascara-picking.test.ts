import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildEyelashFibres, EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { mascaraSurfaceHit } from '../apps/web-studio/src/mascara-picking';
import { closestSurfaceHit } from '../apps/web-studio/src/closest-surface-hit';
import { FaceMotionRig } from '../apps/web-studio/src/face-motion-rig';
import { FiberGroom } from '../apps/web-studio/src/fiber-groom';
import { CATALOG, createStudyLook, groomingLook, kitFrom, setLookFlow } from '../packages/domain/src';
import { surfacePaintUV } from '../apps/web-studio/src/surface-picking';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { loadFace } from './anatomy-metrics';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const classify = regionClassifier(face, 'p1-regions-v5');
let loaded: Awaited<ReturnType<typeof loadFace>>, lashes: THREE.Mesh;
const camera = new THREE.PerspectiveCamera(35, 1.6, 0.001, 10),
  viewportHeight = 900;
beforeAll(async () => {
  loaded = await loadFace('makeup-neutral', face);
  const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/';
  const meta = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(readFileSync(directory + meta.geometry.file)).buffer,
    '',
  );
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (o instanceof THREE.Mesh) lashes = o;
  });
  bindLashMakeupUV(lashes);
  const source = lashes.geometry;
  lashes.geometry = buildEyelashFibres(lashes);
  source.dispose();
  (lashes.material as THREE.Material).userData.makeupSurface = 'eyelashes';
  (lashes.material as THREE.Material).side = THREE.DoubleSide;
  lashes.userData.paintLashes = true;
  loaded.root.add(...scene.children);
  loaded.root.updateMatrixWorld(true);
  camera.position.set(0, 1.605, 0.34);
  camera.lookAt(0, 1.605, 0.1);
  camera.updateMatrixWorld(true);
});
afterAll(() => loaded?.surface.dispose());
const cast = (point: THREE.Vector3, cam = camera) => {
  const projected = point.clone().project(cam),
    ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(projected.x, projected.y), cam);
  return mascaraSurfaceHit(ray, loaded.root, loaded.skin, { camera: cam, viewportHeight });
};

it('le goupillon ne transforme jamais un raté des cils en dépôt de peau', () => {
  for (const uv of [
    { u: 0.27, v: 0.48 },
    { u: 0.5, v: 0.8 },
  ])
    expect(!!cast(loaded.surface.worldPoint(uv)!)).toBe(false);
});

it('accroche les deux rangées visibles malgré un petit écart à la fibre réelle', () => {
  const stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides,
    counts = [0, 0],
    total = [0, 0];
  for (let fibre = 0; fibre < lashes.geometry.userData.eyelashes.count; fibre += 4) {
    const centre = new THREE.Vector3();
    for (let s = 0; s < EYELASH_FIBRES.sides; s++)
      centre.add(lashes.getVertexPosition(fibre * stride + 3 * EYELASH_FIBRES.sides + s, new THREE.Vector3()));
    centre.multiplyScalar(1 / EYELASH_FIBRES.sides).applyMatrix4(lashes.matrixWorld);
    // Décalage de 0,25 mm, supérieur au diamètre réel (≤0,15 mm) et inférieur au goupillon.
    centre.x += 0.00025;
    const side = centre.x < 0 ? 0 : 1;
    total[side]!++;
    const hit = cast(centre),
      uv = hit && surfacePaintUV(hit, false);
    if (hit?.object === lashes && uv && classify(uv) === (side ? 'leftEyelashes' : 'rightEyelashes')) counts[side]!++;
  }
  expect(counts[0]! / total[0]!).toBeGreaterThan(0.9);
  expect(counts[1]! / total[1]!).toBeGreaterThan(0.9);
});

it('ne capture pas les cils à travers la tête vue de derrière', () => {
  const rear = camera.clone();
  rear.position.z = -0.3;
  rear.lookAt(0, 1.605, 0.1);
  rear.updateMatrixWorld(true);
  const point = lashes.getVertexPosition(30, new THREE.Vector3()).applyMatrix4(lashes.matrixWorld);
  expect(!!cast(point, rear)).toBe(false);
});

it('suit les vrais sommets après coiffage puis fermeture partielle', () => {
  const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/';
  const meta = JSON.parse(readFileSync(directory + 'face-motion.json', 'utf8'));
  const rig = new FaceMotionRig(meta, Uint8Array.from(readFileSync(directory + meta.file)).buffer);
  rig.bind(loaded.skin, 'skin');
  rig.bindEyelashes(lashes);
  const groom = new FiberGroom(loaded.root, [lashes], face),
    study = groomingLook(setLookFlow(createStudyLook(kitFrom(CATALOG, ['mascara-brun'])), false));
  study.strokes.push({
    id: 'mascara-test',
    layerId: study.layers.find(layer => layer.region === 'rightEyelashes')!.id,
    mode: 'deposit',
    applicator: 'precision-tip',
    radiusUV: 0.04,
    load: 0,
    seed: 1,
    contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
    grooming: { model: 'fiber-groom-v1' },
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v1', flow: 1 },
    samples: [
      { uv: { u: 0.82, v: 0.035 }, pressure: 1, angleRad: 0, tMs: 0, simulationTick: 0 },
      { uv: { u: 0.97, v: 0.045 }, pressure: 1, angleRad: 0, tMs: 80, simulationTick: 0 },
    ],
  });
  groom.update(study);
  expect(groom.changedGuides).toBeGreaterThan(25);
  const weights = new Float32Array(16);
  weights.fill(0.55, 0, 4);
  rig.apply(weights);
  const stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides;
  let visible = 0,
    accepted = 0;
  for (let fibre = 0; fibre < lashes.geometry.userData.eyelashes.count; fibre += 8) {
    const point = lashes
      .getVertexPosition(fibre * stride + 9 * EYELASH_FIBRES.sides, new THREE.Vector3())
      .applyMatrix4(lashes.matrixWorld);
    const projected = point.clone().project(camera),
      ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(projected.x, projected.y), camera);
    if (closestSurfaceHit(ray, loaded.root, loaded.skin)?.object !== lashes) continue;
    visible++;
    point.x += 0.00025;
    if (cast(point)?.object === lashes) accepted++;
  }
  expect(visible).toBeGreaterThan(10);
  expect(accepted / visible).toBeGreaterThan(0.9);
  rig.apply(new Float32Array(16));
  groom.update(study, true);
});

it('mascara-contact-v2 : le goupillon large garde le contact au ras des brins, jamais sur la peau éloignée', () => {
  const pick = (point: THREE.Vector3, model?: 'mascara-contact-v2') => {
    const projected = point.clone().project(camera),
      ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(projected.x, projected.y), camera);
    return mascaraSurfaceHit(ray, loaded.root, loaded.skin, { camera, viewportHeight, model })?.object === lashes;
  };
  for (const uv of [
    { u: 0.27, v: 0.48 },
    { u: 0.5, v: 0.8 },
  ])
    expect(!!pick(loaded.surface.worldPoint(uv)!, 'mascara-contact-v2')).toBe(false);
  // Axes des brins, projetés dans le plan de l'image (la caméra regarde selon -z).
  const centres: THREE.Vector3[] = [];
  for (let ring = 0; ring < lashes.geometry.getAttribute('position').count / EYELASH_FIBRES.sides; ring++) {
    const centre = new THREE.Vector3();
    for (let s = 0; s < EYELASH_FIBRES.sides; s++)
      centre.add(lashes.getVertexPosition(ring * EYELASH_FIBRES.sides + s, new THREE.Vector3()));
    centres.push(centre.multiplyScalar(1 / EYELASH_FIBRES.sides).applyMatrix4(lashes.matrixWorld));
  }
  // Distance à l'écran, en pixels CSS : c'est la portée du goupillon.
  const screen = (p: THREE.Vector3) => {
    const n = p.clone().project(camera);
    return [(n.x * viewportHeight * camera.aspect) / 2, (n.y * viewportHeight) / 2] as const;
  };
  const projected = centres.map(screen);
  const nearest = (p: THREE.Vector3) => {
    const [px, py] = screen(p);
    let d = Infinity;
    for (const [cx, cy] of projected) d = Math.min(d, Math.hypot(cx - px, cy - py));
    return d;
  };
  const box = new THREE.Box3().setFromPoints(centres),
    tally = { band: 0, wide: 0, narrow: 0, far: 0, farWide: 0 };
  for (let x = box.min.x - 0.004; x <= box.max.x + 0.004; x += 0.0009)
    for (let y = box.min.y - 0.004; y <= box.max.y + 0.004; y += 0.0009) {
      const point = new THREE.Vector3(x, y, box.max.z),
        d = nearest(point);
      if (d > 8 && d < 12 && tally.band < 60) {
        tally.band++;
        if (pick(point, 'mascara-contact-v2')) tally.wide++;
        if (pick(point)) tally.narrow++;
      } else if (d > 22 && tally.far < 40) {
        tally.far++;
        if (pick(point, 'mascara-contact-v2')) tally.farWide++;
      }
    }
  expect(tally.band).toBeGreaterThan(20);
  expect(tally.narrow).toBe(0);
  expect(tally.wide / tally.band).toBeGreaterThan(0.5);
  expect(tally.farWide).toBe(0);
});

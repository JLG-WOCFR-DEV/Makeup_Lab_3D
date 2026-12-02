import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import {
  CATALOG,
  createStudyLook,
  individualGroomingLook,
  kitFrom,
  setLookFlow,
  type BrushStroke,
  type MakeupLook,
} from '../packages/domain/src';
import { parseLook } from '../packages/domain/src/parse-look';
import { buildMask, parseCanonicalOBJ, regionGrid } from '../packages/face-canonical/src/model';
import { StrandGroom, strandRetention, STRAND_GROOM } from '../apps/web-studio/src/strand-groom';
import { GroomSystem } from '../apps/web-studio/src/groom-system';
import { cpuGroomCoating, gpuGroomCoating } from '../apps/web-studio/src/groom-coating';
import { PaintAtlas } from '../packages/paint-engine/src/atlas';
import { boundaryKeys } from '../packages/paint-engine/src/replay-cache';
import { sameBits } from './same-bits';
import { browCentre } from './brow-cosmetics-fixture';

const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const study = () =>
  individualGroomingLook(
    setLookFlow(createStudyLook(kitFrom(CATALOG, ['gel-sourcils-transparent', 'mascara-brun'])), false),
  );
const centre = browCentre(face, 'rightEyebrow');
export function strandGesture(look: MakeupLook): BrushStroke {
  return {
    id: 'individual',
    layerId: look.layers.find(l => l.region === 'rightEyebrow')!.id,
    mode: 'deposit',
    applicator: 'precision-tip',
    radiusUV: 0.03,
    load: 0,
    seed: 12,
    grooming: { model: 'fiber-groom-v2' },
    contact: { model: 'brush-contact-v1', brush: 'spoolie', target: 'all' },
    material: { model: 'surface-film-v1' },
    transfer: { model: 'finite-brush-v1', flow: 1 },
    samples: [-0.02, -0.01, 0, 0.01, 0.02].map((u, i) => ({
      uv: { u: centre.u + u, v: centre.v + 0.003 },
      tMs: i * 50,
      simulationTick: 0,
      pressure: 1,
      angleRad: 0,
    })),
  };
}
function fixture() {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    t: number[] = [],
    index: number[] = [];
  for (const u of [0, 0.018, 0.08]) {
    const base = p.length / 3;
    for (let j = 0; j <= 12; j++)
      for (let k = 0; k < 4; k++) {
        const x = Math.cos((k * Math.PI) / 2) * 0.00003,
          z = Math.sin((k * Math.PI) / 2) * 0.00003;
        p.push(u, j * 0.0005, (j / 12) ** 2 * 0.0003 + z);
        p[p.length - 3]! += x;
        n.push(Math.cos((k * Math.PI) / 2), 0, Math.sin((k * Math.PI) / 2));
        t.push(j / 12);
        uv.push(centre.u + u + x, centre.v + j * 0.0005);
        if (j < 12) {
          const a = base + j * 4 + k,
            b = base + j * 4 + ((k + 1) % 4);
          index.push(a, b, a + 4, b, b + 4, a + 4);
        }
      }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  for (const [name, data, size] of [
    ['position', p, 3],
    ['normal', n, 3],
    ['browCanonicalUV', uv, 2],
    ['fiberT', t, 1],
    ['uv', t.flatMap(value => [0.5, value]), 2],
  ] as const)
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  const mesh = new THREE.Mesh(geometry),
    root = new THREE.Group();
  root.add(mesh);
  return {
    root,
    mesh,
    p: geometry.getAttribute('position'),
    rest: Float32Array.from(p),
    dispose: () => {
      geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
  };
}
const movement = (a: ArrayLike<number>, b: ArrayLike<number>, from = 0, end = a.length) => {
  let sum = 0;
  for (let i = from; i < end; i++) sum += (a[i]! - b[i]!) ** 2;
  return Math.sqrt(sum);
};

it('v0.12 conserve le look et les anciens modèles, et refuse v2 dans un ancien schéma', () => {
  const look = study(),
    gesture = strandGesture(look);
  look.strokes.push(gesture);
  expect(parseLook(JSON.stringify(look)).schemaVersion).toBe('0.12.0');
  expect(() => parseLook(JSON.stringify({ ...look, schemaVersion: '0.11.0' }))).toThrow();
  const old = structuredClone(look);
  old.strokes[0]!.grooming!.model = 'fiber-groom-v1';
  expect(parseLook(JSON.stringify(old)).strokes.length).toBe(1);
  expect(boundaryKeys(look).at(-1)).not.toBe(boundaryKeys(old).at(-1));
  const reversed = structuredClone(look);
  reversed.strokes.push({ ...old.strokes[0]!, id: 'late-legacy' });
  expect(() => parseLook(JSON.stringify(reversed))).toThrow('historique');
  expect(individualGroomingLook(old).atlas).toEqual(old.atlas);
});

it('chaque brin fléchit indépendamment, racine fixe, longueur des segments conservée', () => {
  const f = fixture(),
    groom = new StrandGroom(f.root, [f.mesh], face),
    look = study();
  look.strokes.push(strandGesture(look));
  groom.update(look);
  expect(groom.guideCount).toBe(3);
  const a = movement(f.rest, f.p.array, 0, 156),
    b = movement(f.rest, f.p.array, 156, 312);
  expect(a).toBeGreaterThan(0);
  expect(b).toBeGreaterThan(0);
  expect(Math.abs(a - b)).toBeGreaterThan(1e-6);
  expect(movement(f.rest, f.p.array, 312)).toBe(0);
  let rootError = 0,
    lengthError = 0;
  const ring = (data: ArrayLike<number>, id: number) => {
    const v = new THREE.Vector3();
    for (let k = 0; k < 4; k++)
      v.add(new THREE.Vector3(data[(id + k) * 3], data[(id + k) * 3 + 1], data[(id + k) * 3 + 2]));
    return v.multiplyScalar(0.25);
  };
  for (let fiber = 0; fiber < 3; fiber++) {
    rootError = Math.max(rootError, movement(f.rest, f.p.array, fiber * 156, fiber * 156 + 12));
    for (let j = 1; j <= 12; j++) {
      const i = fiber * 52 + j * 4;
      lengthError = Math.max(
        lengthError,
        Math.abs(
          ring(f.rest, i).distanceTo(ring(f.rest, i - 4)) - ring(f.p.array, i).distanceTo(ring(f.p.array, i - 4)),
        ),
      );
    }
  }
  expect(rootError).toBe(0);
  expect(lengthError).toBeLessThan(2e-8);
  groom.update(look, true);
  expect(sameBits(f.rest, f.p.array)).toBe(true);
  f.dispose();
});

it('le liant retient la courbure, le mascara tient davantage, le séchage ne recrée pas de courbure', () => {
  const f = fixture(),
    groom = new StrandGroom(f.root, [f.mesh], face),
    look = study();
  look.strokes.push(strandGesture(look));
  groom.update(look);
  const initial = movement(f.rest, f.p.array);
  look.simulation.tick = 900;
  groom.update(look);
  const bare = movement(f.rest, f.p.array);
  expect(bare).toBeLessThan(initial * 0.05);
  groom.setCoating(() => ({ coverage: 1, dry: 0, kind: 'gel' }));
  groom.update(look);
  const wet = movement(f.rest, f.p.array);
  groom.setCoating(() => ({ coverage: 1, dry: 1, kind: 'gel' }));
  groom.update(look);
  const dry = movement(f.rest, f.p.array);
  groom.setCoating(() => ({ coverage: 1, dry: 1, kind: 'mascara' }));
  groom.update(look);
  const mascara = movement(f.rest, f.p.array);
  expect(wet).toBeGreaterThan(bare * 10);
  expect(dry).toBeGreaterThan(wet);
  expect(mascara).toBeGreaterThan(dry);
  let previous = 1,
    increase = 0;
  for (let t = 1; t <= 600; t++) {
    const current = strandRetention(t, {
      coverage: 1,
      dry: 1 - Math.exp(-STRAND_GROOM.gel.dryingRate * t),
      kind: 'gel',
    });
    increase = Math.max(increase, current - previous);
    previous = current;
  }
  expect(increase).toBeLessThan(1e-12);
  f.dispose();
});

it('rejeu, avant/après et livraison incrémentale conservent les bits ; le modèle v1 reste réversible', () => {
  const f = fixture(),
    rig = new GroomSystem(f.root, [f.mesh], face),
    look = study(),
    stroke = strandGesture(look);
  look.strokes.push(stroke);
  rig.update(look);
  const expected = Float32Array.from(f.p.array);
  rig.update(look, true);
  expect(sameBits(f.rest, f.p.array)).toBe(true);
  rig.update(look);
  expect(sameBits(expected, f.p.array)).toBe(true);
  const incremental = structuredClone(look);
  incremental.strokes = [];
  rig.update(incremental);
  const active = { ...stroke, samples: [] as BrushStroke['samples'] };
  incremental.strokes.push(active);
  for (const sample of stroke.samples) {
    active.samples.push(sample);
    rig.update(incremental);
  }
  expect(sameBits(expected, f.p.array)).toBe(true);
  const old = structuredClone(look);
  old.strokes[0]!.grooming!.model = 'fiber-groom-v1';
  rig.update(old);
  const historical = Float32Array.from(f.p.array);
  rig.update(look);
  rig.update(old);
  expect(sameBits(historical, f.p.array)).toBe(true);
  f.dispose();
});

it('un passage sans pression ou un effleurement ne réactive pas brutalement une ancienne courbure', () => {
  const f = fixture(),
    groom = new StrandGroom(f.root, [f.mesh], face),
    look = study();
  look.strokes.push(strandGesture(look));
  look.simulation.tick = 360;
  groom.update(look);
  const relaxed = Float32Array.from(f.p.array);
  const empty = strandGesture(look);
  empty.id = 'no-pressure';
  empty.samples.forEach(s => {
    s.pressure = 0;
    s.simulationTick = 360;
  });
  look.strokes.push(empty);
  groom.update(look);
  expect(sameBits(relaxed, f.p.array)).toBe(true);
  const touch = strandGesture(look);
  touch.id = 'light-touch';
  touch.samples = [0, 1e-6].map(u => ({
    uv: { u: centre.u + u, v: centre.v + 0.003 },
    pressure: 0.1,
    angleRad: 0,
    tMs: u * 1e6,
    simulationTick: 360,
  }));
  look.strokes.push(touch);
  groom.update(look);
  expect(movement(relaxed, f.p.array)).toBeLessThan(movement(f.rest, relaxed) * 0.02);
  f.dispose();
});

it('lit le même liant et véhicule depuis les champs CPU ou les tuiles GPU, sans compter le canal libéré', () => {
  const look = study(),
    atlas = new PaintAtlas(64, buildMask(face, 64, 'p1-regions-v4'), (region, size) =>
      regionGrid(face, 'p1-regions-v4', region, size),
    );
  atlas.configureSimulation(look);
  const layer = look.layers.find(l => l.region === 'rightEyebrow')!,
    grid = atlas.gridOf(layer.id),
    film = new Float32Array(grid.width * grid.height * 4);
  let chosen = 0;
  for (let i = 0; i < grid.mask.length; i++)
    if (grid.mask[i]) {
      film[i * 4 + 1] = 0.5;
      film[i * 4 + 2] = 0.1;
      film[i * 4 + 3] = 900;
      chosen = i;
    }
  atlas.materialFields.set(layer.id, film);
  const uv = {
      u: (grid.x0 + (chosen % grid.width) + 0.5) / grid.resolution,
      v: 1 - (grid.y0 + Math.floor(chosen / grid.width) + 0.5) / grid.resolution,
    },
    checkpoint = atlas.checkpoint(look);
  const cpu = cpuGroomCoating(look, atlas)(uv, layer.region),
    gpu = gpuGroomCoating(look, checkpoint.layout, checkpoint.scalar, checkpoint.material)(uv, layer.region);
  expect(cpu).toEqual(gpu);
  expect(cpu.coverage).toBeCloseTo(1 - Math.exp(-12), 12);
  film[chosen * 4 + 2] = 0;
  const dry = cpuGroomCoating(look, atlas)(uv, layer.region);
  expect(dry.dry).toBe(1);
  expect(dry.coverage).toBe(cpu.coverage);
  layer.visible = false;
  expect(cpuGroomCoating(look, atlas)(uv, layer.region).coverage).toBe(0);
});

it('retrouve le gel au point UV réellement peint, avec V canonique vers le haut', () => {
  const look = study(),
    atlas = new PaintAtlas(128, buildMask(face, 128, 'p1-regions-v4'), (region, size) =>
      regionGrid(face, 'p1-regions-v4', region, size),
    );
  const stroke = strandGesture(look);
  stroke.load = 1;
  look.strokes.push(stroke);
  atlas.replay(look);
  const at = stroke.samples[2]!.uv,
    value = cpuGroomCoating(look, atlas)(at, 'rightEyebrow'),
    checkpoint = atlas.checkpoint(look);
  expect(value.coverage).toBeGreaterThan(0.1);
  expect(gpuGroomCoating(look, checkpoint.layout, checkpoint.scalar, checkpoint.material)(at, 'rightEyebrow')).toEqual(
    value,
  );
});

it('brow-tail-v1 : un look v0.21 (masque v8) coiffe les brins de la queue prolongée ; le masque v4 les ignore comme avant', () => {
  // Brins placés au-delà du repère 70 : teint pour le masque v4, sourcil droit pour le masque v8.
  const tail = { u: 0.205, v: 0.689 },
    p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    t: number[] = [],
    index: number[] = [];
  for (const offset of [0, 0.004]) {
    const base = p.length / 3;
    for (let j = 0; j <= 12; j++)
      for (let k = 0; k < 4; k++) {
        const x = Math.cos((k * Math.PI) / 2) * 0.00003,
          z = Math.sin((k * Math.PI) / 2) * 0.00003;
        p.push(offset + x, j * 0.0005, (j / 12) ** 2 * 0.0003 + z);
        n.push(Math.cos((k * Math.PI) / 2), 0, Math.sin((k * Math.PI) / 2));
        t.push(j / 12);
        uv.push(tail.u + offset + x, tail.v + j * 0.0002);
        if (j < 12) {
          const a = base + j * 4 + k,
            b = base + j * 4 + ((k + 1) % 4);
          index.push(a, b, a + 4, b, b + 4, a + 4);
        }
      }
  }
  const run = (mask: 'p1-regions-v4' | 'p1-regions-v8') => {
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(index);
    for (const [name, data, size] of [
      ['position', p, 3],
      ['normal', n, 3],
      ['browCanonicalUV', uv, 2],
      ['fiberT', t, 1],
      ['uv', t.flatMap(value => [0.5, value]), 2],
    ] as const)
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    const mesh = new THREE.Mesh(geometry),
      root = new THREE.Group();
    root.add(mesh);
    const look = study();
    look.atlas = { ...look.atlas, regionMaskVersion: mask };
    const gesture = strandGesture(look);
    gesture.samples = [-0.012, -0.006, 0, 0.006, 0.012].map((u, i) => ({
      uv: { u: tail.u + 0.002 + u, v: tail.v + 0.001 },
      tMs: i * 50,
      simulationTick: 0,
      pressure: 1,
      angleRad: 0,
    }));
    look.strokes.push(gesture);
    const groom = new StrandGroom(root, [mesh], face),
      rest = Float32Array.from(p);
    groom.update(look);
    const moved = movement(rest, geometry.getAttribute('position').array);
    geometry.dispose();
    (mesh.material as THREE.Material).dispose();
    return moved;
  };
  expect(run('p1-regions-v4')).toBe(0);
  expect(run('p1-regions-v8')).toBeGreaterThan(0);
});

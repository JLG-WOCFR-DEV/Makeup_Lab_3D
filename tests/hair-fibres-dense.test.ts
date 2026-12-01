import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HAIR_STYLES, AvatarHair } from '../apps/web-studio/src/avatar-hair';
import { prepareHairMotion, animateHairMotion } from '../apps/web-studio/src/hair-motion';
import { fibreSources, generateFibreData, unpackFibres } from '../apps/web-studio/src/hair-fibres-data';
import { fibreBounds, HAIR_FIBRES_V2 } from '../apps/web-studio/src/hair-fibres';
import { fibreDetailLevel } from '../apps/web-studio/src/hair-fibres-detail';
import { HairShadowCache } from '../apps/web-studio/src/hair-shadow-cache';
import { buildDenseFibres } from '../apps/web-studio/src/hair-fibres-build';
import { HairPicker } from '../apps/web-studio/src/hair-picking';
import { sameBits } from './same-bits';

const load = async (id: string) => {
  const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair/';
  const manifest = JSON.parse(await readFile(directory + 'manifest.json', 'utf8'));
  const bytes = await readFile(directory + manifest.styles[id].geometry);
  return (await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')).scene;
};
it.each(HAIR_STYLES.filter(s => s.id !== 'none'))(
  '$id : répartition complète, données transférables et flexions bornées',
  async ({ id }) => {
    const scene = await load(id);
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if ((o as THREE.Mesh).isMesh) {
        prepareHairMotion(o as THREE.Mesh, id);
        meshes.push(o as THREE.Mesh);
      }
    });
    const before = meshes.map(m => m.geometry.getAttribute('position').array.slice());
    const result = generateFibreData(fibreSources(meshes));
    let count = 0,
      interior = 0,
      finite = true,
      escaped = 0,
      maxMotion = 0,
      memory = 0;
    const quadrants = [0, 0, 0, 0],
      a = new THREE.Vector3(),
      b = new THREE.Vector3();
    result.forEach((packed, index) => {
      const { geometry: g } = unpackFibres(packed),
        mesh = new THREE.Mesh(g),
        p = g.getAttribute('position');
      const bounds = fibreBounds(g, packed.count, packed.samples),
        stride = packed.samples * 3;
      for (let n = 0; n < packed.count; n++) {
        a.fromBufferAttribute(p, n * stride + Math.floor(packed.samples / 2) * 3).applyMatrix4(
          meshes[index]!.matrixWorld,
        );
        quadrants[(a.x > 0 ? 1 : 0) + (a.z > 0.021 ? 2 : 0)]!++;
      }
      for (const attribute of Object.values(g.attributes)) {
        for (const value of attribute.array) finite &&= Number.isFinite(value);
        memory += attribute.array.byteLength;
      }
      for (const time of [0, 3, 7]) {
        animateHairMotion([mesh], time);
        for (let i = 0; i < p.count; i += 3) {
          mesh.getVertexPosition(i, a);
          if (!bounds[Math.floor(i / stride)]!.containsPoint(a) || !g.boundingBox!.containsPoint(a)) escaped++;
          maxMotion = Math.max(
            maxMotion,
            a.distanceTo(b.fromBufferAttribute(p, i)) * meshes[index]!.matrixWorld.getMaxScaleOnAxis(),
          );
        }
      }
      memory +=
        packed.binding.indices.byteLength +
        packed.binding.weights.byteLength +
        g.index!.array.byteLength +
        (g.morphAttributes.position ?? []).reduce((n, a) => n + a.array.byteLength, 0);
      count += packed.count;
      interior += packed.interior;
      expect(sameBits(before[index]!, meshes[index]!.geometry.getAttribute('position').array)).toBe(true);
      expect(packed.samples).toBe(17);
      expect(g.getAttribute('tangent').normalized).toBe(true);
      g.dispose();
    });
    if (id === 'long-side-waves') {
      // Sculpture v4 : conserver exactement les fibres qualifiées, sans inventer de
      // guides dans les bandes rejetées (pliées, discontinues ou trop longues).
      const hash = createHash('sha256');
      for (const data of result)
        for (const a of [data.attributes.position!.array, ...data.bends])
          hash.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
      expect(hash.digest('hex')).toBe('5cf4377152f9708e77b0556dbd2d00213c5b6ff70843cdc6709b1a11e5fd597c');
      expect(count).toBe(1750);
    } else expect(count).toBeGreaterThan(3000);
    expect(count).toBeLessThanOrEqual(HAIR_FIBRES_V2.maxPerStyle);
    expect(interior / count).toBeGreaterThan(0.72);
    expect(Math.min(...quadrants)).toBeGreaterThan(10);
    expect(finite).toBe(true);
    expect(escaped).toBe(0);
    expect(maxMotion).toBeLessThan(0.003);
    expect(memory).toBeLessThan(30 * 1024 * 1024);
    meshes.forEach(mesh => mesh.geometry.dispose());
    console.log(JSON.stringify({ style: id, count, interior, quadrants, bytes: memory, maxMotion }));
  },
);

it('adapte le nombre au zoom sans reconstruire les buffers, avec picking natif déformé', async () => {
  const hair = new AvatarHair('bob', await load('bob'), new THREE.Texture(), new THREE.Texture(), {
    width: 1,
    height: 1,
    red: new Uint8Array([255]),
  });
  await hair.prepareDenseFibres();
  hair.setShading('hair-shading-v5'); // Qualification historique des 1 500 échantillons ; v6 est couvert par hair-closeup.
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10),
    counts: number[] = [];
  const meshes = hair.fibreMeshes,
    arrays = meshes.map(m => m.geometry.getAttribute('position').array);
  for (const distance of [2, 0.65, 0.35]) {
    camera.position.set(0, 1.632, 0.021 + distance);
    hair.updateDetail(camera, 800);
    counts.push(hair.fibreCount);
  }
  expect(counts).toEqual([1200, 3000, 4800]);
  expect(hair.fibreMeshes.every((m, i) => m.geometry.getAttribute('position').array === arrays[i])).toBe(true);
  const revision = hair.shadowRevision,
    sample = hair.beginShadow();
  expect(hair.fibreCount).toBe(1500);
  expect(sample.weight).toBe(3.2);
  sample.restore();
  expect(hair.fibreCount).toBe(4800);
  expect(hair.shadowRevision).toBe(revision);
  const mesh = meshes.find(m => m.name.endsWith('v2'))!,
    index = mesh.geometry.index!;
  hair.animate(3);
  hair.root.updateMatrixWorld(true);
  const points = [0, 1, 2].map(i =>
    mesh.getVertexPosition(index.getX(30 + i), new THREE.Vector3()).applyMatrix4(mesh.matrixWorld),
  );
  const centre = points[0]!.clone().add(points[1]!).add(points[2]!).divideScalar(3);
  const normal = points[1]!.clone().sub(points[0]!).cross(points[2]!.clone().sub(points[0]!)).normalize();
  const ray = new THREE.Raycaster(centre.clone().addScaledVector(normal, 0.0005), normal.negate(), 0, 0.001),
    native: THREE.Intersection[] = [];
  THREE.Mesh.prototype.raycast.call(mesh, ray, native);
  expect(
    ray
      .intersectObject(mesh)
      .map(h => h.distance)
      .sort(),
  ).toEqual(native.map(h => h.distance).sort());
  expect(native.length).toBeGreaterThan(0);
  hair.setFibres(1, 'edges');
  expect(hair.fibreCount).toBe(1200);
  expect(ray.intersectObject(mesh)).toHaveLength(0);
  const edges = hair.beginShadow();
  expect(edges.weight).toBe(1);
  edges.restore();
  expect(hair.fibreCount).toBe(1200);
  hair.setFibres(0, 'full');
  expect(hair.fibreCount).toBe(0);
  let disposed = 0;
  meshes.forEach(m => m.geometry.addEventListener('dispose', () => disposed++));
  hair.dispose();
  expect(disposed).toBe(meshes.length);
});

it('la hiérarchie garde les intersections exactes des cartes et fibres, aux deux signes de flexion et sur une plage partielle', async () => {
  const hair = new AvatarHair('bob', await load('bob'), new THREE.Texture(), new THREE.Texture(), {
    width: 1,
    height: 1,
    red: new Uint8Array([255]),
  });
  await hair.prepareDenseFibres();
  let checks = 0,
    mismatch = 0;
  for (const mesh of [hair.cards[0]!, hair.fibreMeshes.find(m => m.name.endsWith('v2'))!]) {
    const picker = new HairPicker(mesh.geometry),
      index = mesh.geometry.index!,
      total = index.count;
    for (const sign of [-1, 1]) {
      mesh.visible = true;
      mesh.morphTargetInfluences!.fill(sign);
      hair.root.updateMatrixWorld(true);
      mesh.geometry.setDrawRange(288, Math.floor(total / 6) * 3);
      for (let n = 0; n < 12; n++) {
        const offset = 288 + Math.floor((((n + 0.3) / 12) * total) / 6) * 3;
        const p = [0, 1, 2].map(i =>
          mesh.getVertexPosition(index.getX(offset + i), new THREE.Vector3()).applyMatrix4(mesh.matrixWorld),
        );
        const centre = p[0]!.clone().add(p[1]!).add(p[2]!).divideScalar(3);
        const normal = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!)).normalize();
        const ray = new THREE.Raycaster(centre.clone().addScaledVector(normal, 0.0005), normal.negate(), 0, 0.001);
        const native: THREE.Intersection[] = [],
          fast: THREE.Intersection[] = [];
        THREE.Mesh.prototype.raycast.call(mesh, ray, native);
        picker.raycast(mesh, ray, fast);
        const order = (hits: THREE.Intersection[]) =>
          hits.map(h => [h.faceIndex, h.distance]).sort((a, b) => a[1]! - b[1]!);
        if (JSON.stringify(order(native)) !== JSON.stringify(order(fast)) || native.length === 0) mismatch++;
        checks++;
      }
      expect(mesh.geometry.drawRange).toEqual({ start: 288, count: Math.floor(total / 6) * 3 });
    }
  }
  expect(checks).toBe(48);
  expect(mismatch).toBe(0);
  hair.dispose();
});

it('évite les oscillations de détail et invalide exactement le cache des ombres', () => {
  expect(fibreDetailLevel(370, 0)).toBe(0);
  expect(fibreDetailLevel(390, 0)).toBe(1);
  expect(fibreDetailLevel(500, 2)).toBe(2);
  expect(fibreDetailLevel(480, 2)).toBe(1);
  const cache = new HairShadowCache(),
    owner = {},
    signature = [1, 2, 3];
  expect(cache.matches(owner, signature)).toBe(false);
  cache.remember(owner, signature);
  expect(cache.matches(owner, [...signature])).toBe(true);
  signature[0] = 2;
  expect(cache.matches(owner, signature)).toBe(false);
  expect(cache.matches({}, [1, 2, 3])).toBe(false);
  cache.invalidate();
  expect(cache.matches(owner, [1, 2, 3])).toBe(false);
});

it('borne les workers à un et libère un calcul annulé sans bloquer la coupe suivante', async () => {
  let active = 0,
    peak = 0,
    terminated = 0;
  class WorkerProof {
    onmessage: ((event: { data: { result: [] } }) => void) | null = null;
    timer: ReturnType<typeof setTimeout> | undefined;
    constructor() {
      active++;
      peak = Math.max(peak, active);
    }
    postMessage() {
      this.timer = setTimeout(() => this.onmessage?.({ data: { result: [] } }), 20);
    }
    terminate() {
      clearTimeout(this.timer);
      active--;
      terminated++;
    }
  }
  vi.stubGlobal('Worker', WorkerProof);
  try {
    const abort = new AbortController(),
      first = buildDenseFibres([], abort.signal);
    const rejected = expect(first).rejects.toThrow('libérée');
    const second = buildDenseFibres([], new AbortController().signal);
    await new Promise(resolve => setTimeout(resolve, 0));
    abort.abort();
    await rejected;
    expect(await second).toEqual([]);
    expect(peak).toBe(1);
    expect(active).toBe(0);
    expect(terminated).toBe(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  densifyGeometry,
  densifyHairCrown,
  HAIR_CROWN_DENSITY,
  HAIR_CROWN_DENSITY_V2,
  HAIR_CROWN_DENSITY_V3,
} from '../apps/web-studio/src/hair-crown-density';
import { prepareHairMotion } from '../apps/web-studio/src/hair-motion';
import { headPolar, scalpGap } from '../apps/web-studio/src/hair-scalp-geometry';
import { sameBits } from './same-bits';

const load = async (id: string) => {
  const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair/';
  const manifest = JSON.parse(await readFile(directory + 'manifest.json', 'utf8'));
  const bytes = await readFile(directory + manifest.styles[id].geometry);
  const scene = (await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')).scene;
  scene.updateMatrixWorld(true);
  return scene;
};
const meshesOf = (scene: THREE.Object3D) => {
  const meshes: THREE.Mesh[] = [];
  scene.traverse(o => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh));
  return meshes;
};

it('constantes figées', () => {
  expect(HAIR_CROWN_DENSITY).toEqual({
    model: 'hair-crown-density-v1',
    styles: ['bob'],
    crownPolar: 0.9,
    crownGap: 0.006,
    shift: 0.5,
    fadePolar: [0.9, 1.25],
    sink: 0.0015,
    clearance: 0.0015,
  });
});

it('constantes v2 figées : v1 plus une copie opposée', () => {
  expect(HAIR_CROWN_DENSITY_V2).toEqual({
    ...HAIR_CROWN_DENSITY,
    model: 'hair-crown-density-v2',
    opposite: { sink: 0.0025 },
  });
});

it('constantes v3 figées : v2 plus des copies plaquées sur le dessus', () => {
  expect(HAIR_CROWN_DENSITY_V3).toEqual({
    ...HAIR_CROWN_DENSITY_V2,
    model: 'hair-crown-density-v3',
    press: { gap: 0.003 },
  });
});

it('carré court : copies du dessus ajoutées après la géométrie d’origine, inchangée au bit près', async () => {
  const source = meshesOf(await load('bob'))[0]!;
  const before = Object.fromEntries(
    Object.entries(source.geometry.attributes).map(([name, a]) => [name, (a.array as Float32Array).slice()]),
  );
  const beforeIndex = source.geometry.index!.array.slice();
  const result = densifyGeometry(source.geometry, source.matrixWorld, HAIR_CROWN_DENSITY)!;
  expect(result).not.toBeNull();
  const { geometry: g, stats } = result;
  console.info('hair-crown-density bob', JSON.stringify(stats));
  // La source n'est pas modifiée ; la nouvelle géométrie la contient en préfixe.
  for (const [name, array] of Object.entries(before)) {
    expect(sameBits(source.geometry.getAttribute(name).array as Float32Array, array)).toBe(true);
    expect(sameBits((g.getAttribute(name).array as Float32Array).subarray(0, array.length), array)).toBe(true);
  }
  expect(Array.from(g.index!.array.subarray(0, beforeIndex.length))).toEqual(Array.from(beforeIndex));
  expect(stats.copied).toBe(384);
  expect(stats.addedTriangles).toBe((g.index!.count - stats.sourceIndices) / 3);
  // Coût borné : au plus un tiers de triangles en plus.
  expect(stats.addedTriangles).toBeLessThan(stats.sourceIndices / 3 / 3);
  const position = g.getAttribute('position'),
    normal = g.getAttribute('normal'),
    tangent = g.getAttribute('tangent');
  const p = new THREE.Vector3(),
    n = new THREE.Vector3();
  let worstNormal = 0,
    below = 0,
    belowBefore = 0,
    crown = 0,
    finite = true,
    k = 0;
  for (let i = stats.sourceVertices; i < position.count; i++, k++) {
    p.fromBufferAttribute(position, i).applyMatrix4(source.matrixWorld);
    finite &&= Number.isFinite(p.x + p.y + p.z);
    worstNormal = Math.max(worstNormal, Math.abs(n.fromBufferAttribute(normal, i).length() - 1));
    worstNormal = Math.max(worstNormal, Math.abs(n.fromBufferAttribute(tangent, i).length() - 1));
    if (headPolar(p) < 0.9) crown++;
    // Arrondi Float32 des positions locales (centimètres) : tolérance d'un micromètre.
    if (scalpGap(p) < -1e-6) below++;
    if (scalpGap(n.fromBufferAttribute(position, result.sources[k]!).applyMatrix4(source.matrixWorld)) < 0)
      belowBefore++;
  }
  // La copie garde la hauteur de son sommet d'origine au-dessus du crâne : jamais plus bas que lui sous le profil.
  expect(below).toBeLessThanOrEqual(belowBefore);
  expect(finite).toBe(true);
  expect(worstNormal).toBeLessThan(1e-4);
  expect(crown).toBeGreaterThan(0);
});

it('chaque copie glisse sur le côté de sa carte, à la même hauteur du crâne à l’enfoncement près', async () => {
  const source = meshesOf(await load('bob'))[0]!;
  const { geometry: g, stats, sources } = densifyGeometry(source.geometry, source.matrixWorld, HAIR_CROWN_DENSITY)!;
  const position = g.getAttribute('position'),
    a = new THREE.Vector3(),
    b = new THREE.Vector3();
  const shifts: number[] = [],
    heights: number[] = [];
  let edge = 0;
  for (let k = 0; k < sources.length; k++) {
    a.fromBufferAttribute(position, stats.sourceVertices + k).applyMatrix4(source.matrixWorld);
    b.fromBufferAttribute(position, sources[k]!).applyMatrix4(source.matrixWorld);
    // Sous le dessus, le glissement s'éteint : le contour de la coupe reste celui des cartes d'origine.
    if (headPolar(b) > 1.25) edge = Math.max(edge, a.distanceTo(b));
    if (headPolar(b) > 0.9) continue;
    shifts.push(a.distanceTo(b));
    const before = scalpGap(b),
      after = scalpGap(a);
    if (Number.isFinite(before) && Number.isFinite(after)) heights.push(before - after);
  }
  const quantile = (values: number[], q: number) =>
    [...values].sort((x, y) => x - y)[Math.floor(q * (values.length - 1))]!;
  console.info(
    'hair-crown-density glissement (mm) q10/q50/q90',
    [0.1, 0.5, 0.9].map(q => (quantile(shifts, q) * 1000).toFixed(2)).join(' '),
    '| enfoncement (mm)',
    [0.1, 0.5, 0.9].map(q => (quantile(heights, q) * 1000).toFixed(2)).join(' '),
  );
  expect(quantile(shifts, 0.1)).toBeGreaterThan(0.0005);
  expect(edge).toBeLessThan(HAIR_CROWN_DENSITY.sink + 1e-5);
  // Jamais plus haut que l'origine ; enfoncé d'au plus `sink`.
  expect(Math.min(...heights)).toBeGreaterThan(-1e-6);
  expect(Math.max(...heights)).toBeLessThan(HAIR_CROWN_DENSITY.sink + 1e-6);
});

it('déterministe ; aucune autre coupe ni géométrie sans dessus n’est touchée', async () => {
  const one = densifyGeometry(meshesOf(await load('bob'))[0]!.geometry, meshesOf(await load('bob'))[0]!.matrixWorld)!;
  const two = densifyGeometry(meshesOf(await load('bob'))[0]!.geometry, meshesOf(await load('bob'))[0]!.matrixWorld)!;
  for (const name of Object.keys(one.geometry.attributes))
    expect(
      sameBits(
        one.geometry.getAttribute(name).array as Float32Array,
        two.geometry.getAttribute(name).array as Float32Array,
      ),
    ).toBe(true);
  expect(Array.from(one.geometry.index!.array)).toEqual(Array.from(two.geometry.index!.array));
  const pixie = await load('pixie');
  const geometry = meshesOf(pixie)[0]!.geometry;
  expect(densifyHairCrown(pixie, 'pixie')).toBeNull();
  expect(meshesOf(pixie)[0]!.geometry).toBe(geometry);
  // Une carte sous le menton n'atteint pas le dessus : rien n'est ajouté.
  const plane = new THREE.PlaneGeometry(0.02, 0.05).translate(0, 1.5, 0.1);
  expect(densifyGeometry(plane, new THREE.Matrix4())).toBeNull();
});

it('les flexions des cartes d’origine ne changent pas ; les copies ont les leurs', async () => {
  const plain = await load('bob'),
    dense = await load('bob');
  const stats = densifyHairCrown(dense, 'bob')!;
  const [a] = meshesOf(plain),
    [b] = meshesOf(dense);
  prepareHairMotion(a!, 'bob');
  prepareHairMotion(b!, 'bob');
  const count = a!.geometry.getAttribute('position').count;
  expect(stats.sourceVertices).toBe(count);
  for (const name of ['position', 'normal'] as const)
    a!.geometry.morphAttributes[name]!.forEach((morph, mode) => {
      const other = b!.geometry.morphAttributes[name]![mode]!.array as Float32Array;
      expect(sameBits(other.subarray(0, count * 3), morph.array as Float32Array)).toBe(true);
    });
  let moving = 0;
  const morph = b!.geometry.morphAttributes.position![0]!;
  for (let i = count; i < morph.count; i++) if (Math.hypot(morph.getX(i), morph.getY(i), morph.getZ(i)) > 0) moving++;
  console.info('hair-crown-density sommets copiés en mouvement', moving, 'sur', morph.count - count);
  expect(b!.geometry.userData.hairCrownDensity).toEqual(stats);
});

it('v2 : copies v1 au bit près en tête, puis une seconde copie de chaque carte de l’autre côté', async () => {
  const source = meshesOf(await load('bob'))[0]!;
  const one = densifyGeometry(source.geometry, source.matrixWorld, HAIR_CROWN_DENSITY)!;
  const two = densifyGeometry(source.geometry, source.matrixWorld, HAIR_CROWN_DENSITY_V2)!;
  console.info('hair-crown-density-v2 bob', JSON.stringify(two.stats));
  expect(two.stats.model).toBe('hair-crown-density-v2');
  expect(two.stats.copied).toBe(2 * one.stats.copied);
  expect(two.stats.addedTriangles).toBe(2 * one.stats.addedTriangles);
  const half = one.sources.length;
  expect(Array.from(two.sources)).toEqual([...one.sources, ...one.sources]);
  for (const name of Object.keys(one.geometry.attributes)) {
    const a = one.geometry.getAttribute(name).array as Float32Array;
    expect(sameBits((two.geometry.getAttribute(name).array as Float32Array).subarray(0, a.length), a)).toBe(true);
  }
  const ia = one.geometry.index!.array;
  expect(Array.from(two.geometry.index!.array.subarray(0, ia.length))).toEqual(Array.from(ia));
  // Seconde copie : même carte, triangles décalés du nombre de sommets v1 ajoutés.
  const ib = two.geometry.index!.array;
  let shifted = true;
  for (let i = one.stats.sourceIndices; i < ia.length; i++)
    shifted &&= ib[i + ia.length - one.stats.sourceIndices] === ia[i]! + half;
  expect(shifted).toBe(true);
  const position = two.geometry.getAttribute('position'),
    o = new THREE.Vector3(),
    a = new THREE.Vector3(),
    b = new THREE.Vector3();
  let opposite = 0,
    crown = 0,
    below = 0,
    belowBefore = 0;
  const heights: number[] = [];
  for (let k = 0; k < half; k++) {
    o.fromBufferAttribute(position, one.sources[k]!).applyMatrix4(source.matrixWorld);
    a.fromBufferAttribute(position, two.stats.sourceVertices + k).applyMatrix4(source.matrixWorld);
    b.fromBufferAttribute(position, two.stats.sourceVertices + half + k).applyMatrix4(source.matrixWorld);
    if (scalpGap(b) < -1e-6) below++;
    if (scalpGap(o) < 0) belowBefore++;
    if (headPolar(o) > 0.9) continue;
    crown++;
    if (a.clone().sub(o).dot(b.clone().sub(o)) < 0) opposite++;
    const before = scalpGap(o),
      after = scalpGap(b);
    if (Number.isFinite(before) && Number.isFinite(after)) heights.push(before - after);
  }
  console.info('hair-crown-density-v2 copies opposées', opposite, 'sur', crown);
  expect(opposite / crown).toBeGreaterThan(0.95);
  expect(below).toBeLessThanOrEqual(belowBefore);
  expect(Math.min(...heights)).toBeGreaterThan(-1e-6);
  expect(Math.max(...heights)).toBeLessThan(HAIR_CROWN_DENSITY_V2.opposite.sink + 1e-6);
});

it('v3 : mêmes cartes et triangles que v2, copies plaquées à 3 mm sur le dessus, jamais remontées', async () => {
  const source = meshesOf(await load('bob'))[0]!;
  const two = densifyGeometry(source.geometry, source.matrixWorld, HAIR_CROWN_DENSITY_V2)!;
  const three = densifyGeometry(source.geometry, source.matrixWorld)!;
  expect(three.stats.model).toBe('hair-crown-density-v3');
  expect({ ...three.stats, model: '' }).toEqual({ ...two.stats, model: '' });
  expect(Array.from(three.sources)).toEqual(Array.from(two.sources));
  expect(Array.from(three.geometry.index!.array)).toEqual(Array.from(two.geometry.index!.array));
  const n = two.stats.sourceVertices;
  for (const name of Object.keys(two.geometry.attributes)) {
    const size = two.geometry.getAttribute(name).itemSize;
    const a = (two.geometry.getAttribute(name).array as Float32Array).subarray(0, n * size);
    expect(sameBits((three.geometry.getAttribute(name).array as Float32Array).subarray(0, n * size), a)).toBe(true);
  }
  // Seule la hauteur des copies change : UV, normales et autres attributs restent ceux de v2.
  for (const name of Object.keys(two.geometry.attributes))
    if (name !== 'position')
      expect(
        sameBits(
          three.geometry.getAttribute(name).array as Float32Array,
          two.geometry.getAttribute(name).array as Float32Array,
        ),
      ).toBe(true);
  const p2 = two.geometry.getAttribute('position'),
    p3 = three.geometry.getAttribute('position'),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    o = new THREE.Vector3();
  let raised = 0,
    lifted = 0,
    pressed = 0,
    edge = 0,
    below = 0,
    belowBefore = 0;
  for (let k = 0; k < three.sources.length; k++) {
    a.fromBufferAttribute(p2, n + k).applyMatrix4(source.matrixWorld);
    b.fromBufferAttribute(p3, n + k).applyMatrix4(source.matrixWorld);
    o.fromBufferAttribute(p2, three.sources[k]!).applyMatrix4(source.matrixWorld);
    const gap2 = scalpGap(a),
      gap3 = scalpGap(b);
    if (gap3 < -1e-6) below++;
    if (gap2 < -1e-6) belowBefore++;
    if (gap3 > gap2 + 1e-6) raised++;
    // Hors du dessus (après le fondu), la copie reste celle de v2.
    if (headPolar(o) > 1.25) edge = Math.max(edge, a.distanceTo(b));
    if (headPolar(o) < 0.9 && Number.isFinite(gap2) && gap2 > 0.003 + 1e-5) {
      lifted++;
      if (gap3 < 0.003 + 1e-5) pressed++;
    }
  }
  console.info('hair-crown-density-v3 sommets de copie plaqués', pressed, 'sur', lifted);
  expect(raised).toBe(0);
  expect(below).toBeLessThanOrEqual(belowBefore);
  expect(edge).toBeLessThan(1e-6);
  expect(lifted).toBeGreaterThan(0);
  expect(pressed).toBe(lifted);
});

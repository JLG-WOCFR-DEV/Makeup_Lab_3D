import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HAIR_BABY_HAIRS, buildBabyHairs } from '../apps/web-studio/src/hair-baby-hairs';
import { HAIR_STYLES, AvatarHair, type CardStyle } from '../apps/web-studio/src/avatar-hair';
import {
  HEAD_CENTRE,
  SCALP_RADII,
  animateHairMotion,
  prepareHairMotion,
  profileSample,
} from '../apps/web-studio/src/hair-motion';
import { hasBabyHairs, thinnedFlyaway } from '../apps/web-studio/src/hair-shading';
import { sameBits } from './same-bits';

const DIRECTORY = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair/';
const manifest = JSON.parse(await readFile(`${DIRECTORY}manifest.json`, 'utf8')) as {
  styles: Record<string, { geometry: string }>;
};
const load = async (id: string) => {
  const { scene } = await new GLTFLoader().parseAsync(
    new Uint8Array(await readFile(DIRECTORY + manifest.styles[id]!.geometry)).buffer,
    '',
  );
  scene.updateMatrixWorld(true);
  return scene;
};

it.each(HAIR_STYLES.filter(s => s.id !== 'none' && manifest.styles[s.id]))(
  '$id : cheveux de lisière courts, posés sur la peau et animés avec leur racine',
  async ({ id }) => {
    const scene = await load(id),
      meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    const { samples, sides, lengthMetres, liftMetres } = HAIR_BABY_HAIRS;
    let worst = 0,
      count = 0,
      bad = 0,
      floating = 0,
      buried = 0,
      tooLong = 0,
      thinned = 0,
      maxMove = 0;
    meshes.forEach(mesh => prepareHairMotion(mesh, id as CardStyle));
    const sources = meshes.map(mesh => mesh.geometry.getAttribute('position').array.slice()),
      results = buildBabyHairs(meshes);
    expect(results).toHaveLength(meshes.length);
    for (const [index, mesh] of meshes.entries()) {
      const source = sources[index]!,
        result = results[index]!;
      count += result.count;
      const g = result.geometry,
        p = g.getAttribute('position'),
        uv = g.getAttribute('uv'),
        strand = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
      for (const name of ['position', 'normal', 'tangent', 'uv'])
        for (const value of g.getAttribute(name).array) if (!Number.isFinite(value)) bad++;
      expect(g.index!.count).toBe(result.count * result.trianglesPerFibre * 3);
      expect(result.binding.indices.length).toBe(result.count * samples * 3);
      const centre = new THREE.Vector3(),
        corner = new THREE.Vector3(),
        previous = new THREE.Vector3();
      for (let n = 0; n < result.count; n++) {
        let length = 0;
        if (thinnedFlyaway(uv.getY(n * samples * sides))) thinned++;
        for (let i = 0; i < samples; i++) {
          centre.set(0, 0, 0);
          for (let j = 0; j < sides; j++)
            centre.add(corner.fromBufferAttribute(p, (n * samples + i) * sides + j).applyMatrix4(mesh.matrixWorld));
          centre.divideScalar(sides);
          const height = centre.distanceTo(HEAD_CENTRE) - profileSample(SCALP_RADII, centre);
          if (height > liftMetres[1] + 0.0002) floating++;
          if (height < liftMetres[0] - 0.0002) buried++;
          if (i) length += centre.distanceTo(previous);
          previous.copy(centre);
        }
        worst = Math.max(worst, length / lengthMetres[1]);
        if (length > lengthMetres[1] * HAIR_BABY_HAIRS.maxStretch * 1.001 || length < lengthMetres[0] * 0.7) tooLong++;
      }
      animateHairMotion([strand], 3);
      const a = new THREE.Vector3(),
        b = new THREE.Vector3();
      for (let i = 0; i < p.count; i++)
        maxMove = Math.max(
          maxMove,
          strand.getVertexPosition(i, a).distanceTo(b.fromBufferAttribute(p, i)) * mesh.matrixWorld.getMaxScaleOnAxis(),
        );
      expect(sameBits(source, mesh.geometry.getAttribute('position').array)).toBe(true);
      g.dispose();
      mesh.geometry.dispose();
    }
    expect(count).toBeLessThanOrEqual(HAIR_BABY_HAIRS.maxPerStyle * 1.1);
    expect({ bad, floating, buried, tooLong, thinned }).toEqual({
      bad: 0,
      floating: 0,
      buried: 0,
      tooLong: 0,
      thinned: 0,
    });
    expect(maxMove).toBeLessThan(0.003);
    console.log(JSON.stringify({ style: id, count, worst }));
  },
);

it('visibles seulement en v15, jamais sous le pinceau, et libérés avec la coupe', async () => {
  const hair = new AvatarHair('long-straight', await load('long-straight'), new THREE.Texture(), new THREE.Texture(), {
    width: 1,
    height: 1,
    red: new Uint8Array([255]),
  });
  hair.root.updateMatrixWorld(true);
  expect(hair.babyHairCapacity).toBeGreaterThan(50);
  const babies = hair.fibreMeshes.filter(m => m.name.endsWith('_hair_baby_v1'));
  expect(babies.length).toBeGreaterThan(0);
  // Les fibres de lisière v1 restent en tête de liste, comme avant.
  expect(hair.fibreMeshes[0]!.name.endsWith('_hair_fibres_v1')).toBe(true);
  hair.setShading('hair-shading-v14');
  hair.setFibres(1);
  expect(babies.every(m => !m.visible)).toBe(true);
  const before = hair.fibreCount;
  hair.setShading('hair-shading-v15');
  hair.setFibres(1);
  expect(babies.every(m => m.visible)).toBe(true);
  expect(hair.fibreCount).toBe(before + hair.babyHairCapacity);
  expect(hasBabyHairs('hair-shading-v15')).toBe(true);
  expect(hasBabyHairs('hair-shading-v14')).toBe(false);
  // Un rayon qui traverse un cheveu de lisière ne le touche pas : le maquillage passe dessous.
  const mesh = babies[0]!,
    p = mesh.geometry.getAttribute('position'),
    a = new THREE.Vector3().fromBufferAttribute(p, 12).applyMatrix4(mesh.matrixWorld);
  const ray = new THREE.Raycaster(a.clone().add(new THREE.Vector3(0, 0, 0.2)), new THREE.Vector3(0, 0, -1));
  expect(ray.intersectObject(mesh)).toHaveLength(0);
  // L'échantillonnage des ombres ne les compte pas et les rend après.
  const shadow = hair.beginShadow();
  shadow.restore();
  expect(babies.every(m => m.visible)).toBe(true);
  hair.setFibres(0);
  expect(babies.every(m => !m.visible)).toBe(true);
  let released = 0;
  hair.fibreMeshes.forEach(m => m.geometry.addEventListener('dispose', () => released++));
  hair.dispose();
  expect(released).toBe(hair.fibreMeshes.length);
});

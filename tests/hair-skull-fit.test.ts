import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HairSkullBinding, HairSkullSurface, HAIR_SKULL_FIT } from '../apps/web-studio/src/hair-skull-fit';
import { applyFaceHairFit } from '../apps/web-studio/src/face-hair-fit';
import { HEAD_CENTRE, prepareHairMotion } from '../apps/web-studio/src/hair-motion';
import { buildHairFibres } from '../apps/web-studio/src/hair-fibres';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { neutralFaceProfile, withFaceParameter } from '../packages/domain/src/face-profile';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { sameBits } from './same-bits';

const assets = 'apps/web-studio/public/assets/avatars/';
const canonical = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);
const load = async (file: string) =>
  (await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync(file)).buffer, '')).scene;
const meshes = (root: THREE.Object3D) => {
  const result: THREE.Mesh[] = [];
  root.traverse(o => {
    if (o instanceof THREE.Mesh) result.push(o);
  });
  return result;
};
const hairManifest = JSON.parse(readFileSync(assets + 'makeup-neutral/hair/manifest.json', 'utf8'));

describe.each(METAHUMAN_FACES)('$label — coiffure attachée au crâne', ({ id }) => {
  it('suit les tempes, restitue exactement le neutre et conserve UV / morphs / fibres', async () => {
    const dir = assets + id + '/',
      manifest = JSON.parse(readFileSync(dir + 'manifest.json', 'utf8'));
    const root = await load(dir + manifest.geometry),
      skin = meshes(root).find(m => (m.material as THREE.Material).userData.makeupSurface === 'skin')!;
    const avatar = new AvatarSurface('metahuman', root, skin, canonical),
      cage = new HairSkullSurface(root, skin);
    const hair = new THREE.Group(),
      scene = await load(assets + 'makeup-neutral/hair/' + hairManifest.styles['long-straight'].geometry);
    hair.add(scene);
    hair.updateMatrixWorld(true);
    const cards = meshes(hair);
    cards.forEach(m => prepareHairMotion(m, 'long-straight'));
    const strands = cards.map(source => {
      const data = buildHairFibres(source, 12, true),
        mesh = new THREE.Mesh(data.geometry);
      mesh.matrix.copy(source.matrix);
      mesh.matrixAutoUpdate = false;
      source.parent!.add(mesh);
      return { mesh, source, data };
    });
    if (id !== 'makeup-neutral')
      applyFaceHairFit(
        hair,
        [...cards, ...strands.map(s => s.mesh)],
        JSON.parse(readFileSync(dir + 'hair-fit.json', 'utf8')),
      );
    root.add(hair);
    root.updateMatrixWorld(true);
    const restMatrix = hair.matrix.clone();
    cage.prepare(HEAD_CENTRE.clone().applyMatrix4(restMatrix));
    expect(cage.hits).toBe(HAIR_SKULL_FIT.columns * (HAIR_SKULL_FIT.rows + 1));
    const binding = new HairSkullBinding(root, cards, strands, cage);
    const frames = [...cards, ...strands.map(s => s.mesh)].map(m => {
      const n = m.geometry.getAttribute('normal'),
        t = m.geometry.getAttribute('tangent'),
        v = new THREE.Vector3(),
        w = new THREE.Vector3();
      return Array.from({ length: n.count }, (_, i) => {
        v.fromBufferAttribute(n, i);
        return [v.length(), t ? v.dot(w.fromBufferAttribute(t, i)) : 0];
      });
    });
    const immutable = cards.map(m => ({
      uv: new Float32Array(m.geometry.getAttribute('uv').array),
      index: m.geometry.index!.array.slice(),
      morphs: m.geometry.morphAttributes.position!.map(a => new Float32Array(a.array)),
    }));
    cage.update(new THREE.Matrix4());
    binding.apply();
    const all = [...cards, ...strands.map(s => s.mesh)],
      neutral = all.map(m =>
        ['position', 'normal', 'tangent']
          .filter(n => m.geometry.hasAttribute(n))
          .map(n => [n, m.geometry.getAttribute(n).array.slice()] as const),
      );
    let maximum = 0;
    for (const sign of [-1, 1]) {
      const profile = withFaceParameter(
        withFaceParameter(withFaceParameter(neutralFaceProfile(), 'templeWidth', sign), 'faceWidth', sign),
        'headWidth',
        sign,
      );
      avatar.setFaceProfile(profile);
      cage.update(avatar['shape']!.hairMatrix(profile));
      binding.apply();
      for (let j = 0; j < cards.length; j++) {
        const p = cards[j]!.geometry.getAttribute('position'),
          rest = neutral[j]![0]![1];
        for (let i = 0; i < p.array.length; i++) maximum = Math.max(maximum, Math.abs(p.array[i]! - rest[i]!));
      }
    }
    expect(maximum).toBeGreaterThan(0.0005);
    expect(binding.stats.maximumOffset).toBeLessThan(0.03);
    for (let repeat = 0; repeat < 3; repeat++) {
      avatar.setFaceProfile(neutralFaceProfile());
      cage.update(new THREE.Matrix4());
      binding.apply();
      all.forEach((m, j) =>
        neutral[j]!.forEach(([name, values]) =>
          expect(sameBits(values, m.geometry.getAttribute(name).array), `${m.name}: ${name}, retour ${repeat}`).toBe(
            true,
          ),
        ),
      );
      if (repeat < 2) {
        const profile = withFaceParameter(neutralFaceProfile(), 'templeWidth', 0.8);
        avatar.setFaceProfile(profile);
        cage.update(new THREE.Matrix4());
        binding.apply();
      }
    }
    cards.forEach((m, j) => {
      expect(sameBits(immutable[j]!.uv, m.geometry.getAttribute('uv').array)).toBe(true);
      expect(sameBits(immutable[j]!.index, m.geometry.index!.array)).toBe(true);
      m.geometry.morphAttributes.position!.forEach((a, k) =>
        expect(sameBits(immutable[j]!.morphs[k]!, a.array)).toBe(true),
      );
    });
    let frameError = 0;
    for (let meshIndex = 0; meshIndex < all.length; meshIndex++) {
      const m = all[meshIndex]!;
      const n = m.geometry.getAttribute('normal'),
        t = m.geometry.getAttribute('tangent');
      for (let i = 0; i < n.count; i++) {
        const normal = new THREE.Vector3().fromBufferAttribute(n, i);
        frameError = Math.max(frameError, Math.abs(normal.length() - frames[meshIndex]![i]![0]!));
        if (t)
          frameError = Math.max(
            frameError,
            Math.abs(normal.dot(new THREE.Vector3().fromBufferAttribute(t, i)) - frames[meshIndex]![i]![1]!),
          );
      }
    }
    expect(frameError).toBeLessThan(0.001);
    console.log(JSON.stringify({ face: id, ...binding.stats, maximumLocalChange: maximum }));
    binding.dispose();
    cage.dispose();
    avatar.dispose();
  });
});

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { isMetaHumanFace } from '../apps/web-studio/src/metahuman-faces';
import { parseFaceHairFit } from '../apps/web-studio/src/face-hair-fit';
import { BROW_STYLES, parseBrowFit } from '../apps/web-studio/src/brows';

const ADDED = ['aera', 'asha', 'ada', 'tuya'] as const;
const directory = (id: string) => `apps/web-studio/public/assets/avatars/${id}/`;
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const manifests = ADDED.map(id => json(directory(id) + 'manifest.json'));

async function geometry(id: string) {
  const manifest = json(directory(id) + 'manifest.json'),
    bytes = readFileSync(directory(id) + manifest.geometry);
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
  const meshes: THREE.Mesh[] = [];
  scene.traverse(object => {
    if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
  });
  const skin = meshes.find(mesh => (mesh.material as THREE.Material).userData.makeupSurface === 'skin')!;
  const uv0 = skin.geometry.getAttribute('uv'),
    uv1 = skin.geometry.getAttribute('uv1');
  const signature = new Map<string, Set<string>>();
  for (let i = 0; i < uv0.count; i++) {
    const key = `${uv0.getX(i)},${uv0.getY(i)}`;
    if (!signature.has(key)) signature.set(key, new Set());
    signature.get(key)!.add(`${uv1.getX(i)},${uv1.getY(i)}`);
  }
  return {
    meshes,
    skin,
    signature,
    dispose: () =>
      meshes.forEach(mesh => {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }),
  };
}

let reference: Map<string, Set<string>>;
beforeAll(async () => {
  const neutral = await geometry('makeup-neutral');
  reference = neutral.signature;
  neutral.dispose();
});

it('propose quatre géométries et quatre peaux Epic distinctes', () => {
  expect(ADDED.every(isMetaHumanFace)).toBe(true);
  expect(new Set(manifests.map(manifest => manifest.sha256)).size).toBe(4);
  expect(new Set(manifests.map(manifest => manifest.textures.skinColor.sha256)).size).toBe(4);
});

describe.each(ADDED)('Assets du visage %s', id => {
  const root = directory(id),
    manifest = json(root + 'manifest.json');
  it('charge les fichiers vérifiés avec la convention de peau qualifiée', () => {
    const entries = [
      { ...manifest, file: manifest.geometry },
      ...Object.values(manifest.textures),
      manifest.eyeDetails,
      manifest.thumbnail,
    ] as { file: string; bytes: number; sha256: string }[];
    const failures: string[] = [];
    for (const entry of entries) {
      const bytes = readFileSync(root + entry.file);
      if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256) failures.push(entry.file);
    }
    expect(failures).toEqual([]);
    expect(manifest.label).toBe(id[0]!.toUpperCase() + id.slice(1));
    expect(manifest.skinDetail.normalScale).toEqual([1, -1]);
    expect(manifest.textures.skinColor.colorSpace).toBe('srgb');
    expect(manifest.textures.skinNormal.colorSpace).toBe('linear');
    expect(manifest.textures.skinSurface.colorSpace).toBe('linear');
    expect(manifest.eyeDetails.model).toBe('eye-surround-v1');
    expect(manifest.canonicalV).toBe('one-minus-gltf-v');
  });

  it('conserve la correspondance UV0 → UV1 et les tangentes sur sa propre géométrie', async () => {
    const result = await geometry(id);
    try {
      let differing = 0;
      for (const [key, values] of result.signature) {
        if (JSON.stringify([...values].sort()) !== JSON.stringify([...(reference.get(key) ?? [])].sort())) differing++;
      }
      expect(result.signature.size).toBe(reference.size);
      expect(differing).toBe(0);
      expect(result.skin.geometry.getAttribute('tangent').count).toBe(
        result.skin.geometry.getAttribute('position').count,
      );
      expect(result.meshes.reduce((sum, mesh) => sum + mesh.geometry.index!.count / 3, 0)).toBe(59426);
    } finally {
      result.dispose();
    }
  });

  it('possède un ajustement de coiffure et les quinze styles de sourcils pour son GLB', () => {
    expect(parseFaceHairFit(json(root + 'hair-fit.json'), manifest.sha256).model).toBe('face-hair-fit-v1');
    const shared = json(directory('brows') + 'manifest.json'),
      fitted = json(root + 'brows/brows.json');
    const failures: string[] = [];
    for (const style of BROW_STYLES) {
      if (style.id === 'none') continue;
      const cards = shared.styles[style.id];
      const entry = parseBrowFit(fitted, manifest.sha256, style.id, cards.files[cards.geometry].sha256);
      const bytes = readFileSync(root + 'brows/' + entry.file);
      if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256) failures.push(style.id);
    }
    expect(failures).toEqual([]);
  });

  it('dispose du cou et des cils liés à sa géométrie', () => {
    const neck = json(root + 'neck-mapping.json'),
      lashes = json(root + 'eyelashes.json');
    expect(neck.geometrySha256).toBe(manifest.sha256);
    expect(lashes.geometrySha256).toBe(manifest.sha256);
    expect(lashes.model).toBe('epic-eyelash-cards-v1');
    expect(lashes.triangles).toBe(1722);
    const failures: string[] = [];
    for (const entry of [neck, lashes.geometry, lashes.texture]) {
      const bytes = readFileSync(root + entry.file);
      if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256) failures.push(entry.file);
    }
    const uv = readFileSync(root + neck.file);
    let valid = 0;
    for (let i = 0; i < uv.length; i += 8) if (uv.readFloatLE(i) >= 0) valid++;
    expect(valid).toBe(1590);
    expect(failures).toEqual([]);
  });
});

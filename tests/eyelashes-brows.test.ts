import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { landmarkUV, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { parseEyelashes, type EyelashMetadata } from '../apps/web-studio/src/eyelashes';
import { BROW_STYLES, isBrowStyle, parseBrowFit, type BrowCardStyle } from '../apps/web-studio/src/brows';

const root = 'apps/web-studio/public/assets/avatars/';
const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
const lashes = (patch: Partial<EyelashMetadata> = {}): EyelashMetadata => ({ model: 'epic-eyelash-cards-v1', geometrySha256: 'abc', uvSet: 0,
  coverage: 'texture alpha', colorSpace: 'srgb', uvConvention: 'gltf-flipY-false', geometry: { file: 'eyelashes.0123456789ab.glb', sha256: 'x', bytes: 1 },
  texture: { file: 'eyelashes.0123456789ab.png', sha256: 'y', bytes: 1 }, ...patch });

it('refuse des cils préparés pour un autre GLB ou mal nommés', () => {
  expect(parseEyelashes(lashes(), 'abc').uvSet).toBe(0);
  expect(() => parseEyelashes(lashes(), 'other')).toThrow();
  expect(() => parseEyelashes(lashes({ uvSet: 1 }), 'abc')).toThrow();
  expect(() => parseEyelashes(lashes({ geometry: { file: '../head.glb', sha256: 'x', bytes: 1 } }), 'abc')).toThrow();
});

it('refuse des sourcils ajustés pour un autre GLB, d’autres cartes ou tronqués', () => {
  const fit = { model: 'epic-brow-cards-v1', geometrySha256: 'abc', encoding: 'float32-xyz-metres',
    styles: { natural: { file: 'natural.0123456789ab.bin', sha256: 'f', bytes: 24, vertices: 2, geometrySha256: 'cards' } } };
  expect(parseBrowFit(fit, 'abc', 'natural', 'cards').vertices).toBe(2);
  expect(() => parseBrowFit(fit, 'other', 'natural', 'cards')).toThrow();
  expect(() => parseBrowFit(fit, 'abc', 'natural', 'other')).toThrow();
  expect(() => parseBrowFit(fit, 'abc', 'thick', 'cards')).toThrow();
  expect(() => parseBrowFit({ ...fit, styles: { natural: { ...fit.styles.natural, bytes: 12 } } }, 'abc', 'natural', 'cards')).toThrow();
  expect(isBrowStyle('none')).toBe(true); expect(isBrowStyle('../x')).toBe(false);
});

it('accompagne chaque visage de cils et de sourcils cohérents avec son GLB et les cartes partagées', () => {
  const cards = JSON.parse(readFileSync(root + 'brows/manifest.json', 'utf8'));
  expect(Object.keys(cards.styles).sort()).toEqual(BROW_STYLES.filter(style => style.id !== 'none').map(style => style.id).sort());
  for (const [style, entry] of Object.entries<{ geometry: string; files: Record<string, { sha256: string }> }>(cards.styles)) {
    for (const [file, { sha256 }] of Object.entries(entry.files)) expect(sha(root + 'brows/' + file), `${style}/${file}`).toBe(sha256);
  }
  for (const { id } of METAHUMAN_FACES) {
    const manifest = JSON.parse(readFileSync(`${root}${id}/manifest.json`, 'utf8'));
    const lash = parseEyelashes(JSON.parse(readFileSync(`${root}${id}/eyelashes.json`, 'utf8')), manifest.sha256);
    expect(sha(`${root}${id}/${lash.geometry.file}`)).toBe(lash.geometry.sha256);
    expect(sha(`${root}${id}/${lash.texture.file}`)).toBe(lash.texture.sha256);
    const fit = JSON.parse(readFileSync(`${root}${id}/brows/brows.json`, 'utf8'));
    for (const style of Object.keys(cards.styles) as BrowCardStyle[]) {
      const entry = parseBrowFit(fit, manifest.sha256, style, cards.styles[style].files[cards.styles[style].geometry].sha256);
      expect(sha(`${root}${id}/brows/${entry.file}`)).toBe(entry.sha256);
    }
  }
});

it('pose chaque style de sourcils sur l’arcade de chaque visage', async () => {
  const face = parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
  const cards = JSON.parse(readFileSync(root + 'brows/manifest.json', 'utf8'));
  for (const { id } of METAHUMAN_FACES) {
    const manifest = JSON.parse(readFileSync(`${root}${id}/manifest.json`, 'utf8')), fit = JSON.parse(readFileSync(`${root}${id}/brows/brows.json`, 'utf8'));
    const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(readFileSync(`${root}${id}/${manifest.geometry}`)).buffer, '');
    scene.updateMatrixWorld(true);
    let skin: THREE.Mesh | null = null;
    scene.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh && (mesh.material as THREE.Material).userData.makeupSurface === 'skin') skin = mesh; });
    const uv1 = skin!.geometry.getAttribute('uv1'), position = skin!.geometry.getAttribute('position');
    const at = (landmark: number) => {
      const { u, v } = landmarkUV(face, landmark);
      let best = 0, distance = Infinity;
      for (let i = 0; i < uv1.count; i++) { const d = (uv1.getX(i) - u) ** 2 + (1 - uv1.getY(i) - v) ** 2; if (d < distance) { distance = d; best = i; } }
      return new THREE.Vector3().fromBufferAttribute(position, best).applyMatrix4(skin!.matrixWorld);
    };
    // Brow landmarks (upper lines) and the upper eyelid creases below them.
    const brow = [70, 63, 105, 66, 107, 300, 293, 334, 296, 336].map(at), lids = [159, 386].map(at);
    const centre = brow.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(brow.length);
    for (const style of Object.keys(cards.styles)) {
      const values = new Float32Array(new Uint8Array(readFileSync(`${root}${id}/brows/${fit.styles[style].file}`)).buffer);
      const mean = new THREE.Vector3();
      for (let i = 0; i < values.length; i += 3) mean.add(new THREE.Vector3(values[i], values[i + 1], values[i + 2]));
      mean.divideScalar(values.length / 3);
      expect(mean.distanceTo(centre), `${id}/${style}`).toBeLessThan(.012);
      expect(mean.y, `${id}/${style}`).toBeGreaterThan(Math.max(...lids.map(p => p.y)));
    }
  }
});

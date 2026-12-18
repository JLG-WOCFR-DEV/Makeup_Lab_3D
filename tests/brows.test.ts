import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three/webgpu';
import { afterEach, expect, it, vi } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { landmarkUV, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import {
  AvatarBrows,
  BROW_STYLES,
  isBrowStyle,
  isBrowTint,
  loadBrows,
  parseBrowFit,
  parseBrowManifest,
  preferredBrows,
  preferredBrowTint,
  rememberBrows,
  rememberBrowTint,
  setBrowTint,
  verifyBrowBytes,
  type BrowCardStyle,
} from '../apps/web-studio/src/brows';
import {
  createHairMaterial,
  HAIR_LAYER,
  HAIR_TINTS,
  HairNodeMaterial,
  setHairTint,
} from '../apps/web-studio/src/hair-shading';
import { sameBits } from './same-bits';

const root = 'apps/web-studio/public/assets/avatars/';
const readJSON = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const rawCards = () => readJSON(root + 'brows/manifest.json');
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const arrayBuffer = (path: string) => new Uint8Array(readFileSync(path)).buffer;
const cards = () => parseBrowManifest(rawCards());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setHairTint('brown');
  setBrowTint('hair', 'brown');
});

it('refuse les conventions, chemins, tailles et hashes incompatibles avant le chargement', () => {
  expect(Object.keys(cards().styles)).toHaveLength(15);
  for (const field of ['version', 'atlasLayout', 'textureColorSpace', 'uvConvention', 'geometry']) {
    const invalid = rawCards();
    invalid[field] = 'incorrect';
    expect(() => parseBrowManifest(invalid), field).toThrow();
  }
  const path = rawCards();
  path.styles.natural.attribute = '../skin.png';
  expect(() => parseBrowManifest(path)).toThrow();
  const bytes = rawCards();
  bytes.styles.natural.files['natural.glb'].bytes = -1;
  expect(() => parseBrowManifest(bytes)).toThrow();
  const checksum = rawCards();
  checksum.styles.natural.files['natural.glb'].sha256 = 'wrong';
  expect(() => parseBrowManifest(checksum)).toThrow();
  const extra = rawCards();
  extra.styles.none = extra.styles.natural;
  expect(() => parseBrowManifest(extra)).toThrow();
  expect(isBrowStyle('none')).toBe(true);
  expect(isBrowStyle('../x')).toBe(false);
  expect(isBrowTint('hair')).toBe(true);
  expect(isBrowTint('blond')).toBe(true);
  expect(isBrowTint('green')).toBe(false);
});

it('refuse des ajustements pour un autre GLB, des cartes différentes ou des sommets tronqués', () => {
  const raw = readJSON(root + 'makeup-neutral/brows/brows.json'),
    head = raw.geometrySha256;
  const cardHash = cards().styles.natural!.files['natural.glb']!.sha256;
  expect(parseBrowFit(raw, head, 'natural', cardHash).vertices).toBeGreaterThan(0);
  expect(() => parseBrowFit(raw, 'f'.repeat(64), 'natural', cardHash)).toThrow();
  expect(() => parseBrowFit(raw, head, 'natural', 'f'.repeat(64))).toThrow();
  const change = (patch: object) => ({ ...raw, styles: { natural: { ...raw.styles.natural, ...patch } } });
  for (const patch of [
    { bytes: 12 },
    { vertices: -1 },
    { vertices: 3.5 },
    { file: '../head.bin' },
    { sha256: 'f'.repeat(64) },
  ]) {
    expect(() => parseBrowFit(change(patch), head, 'natural', cardHash)).toThrow();
  }
});

it('vérifie les octets réels, y compris les textures et le GLB', async () => {
  const bytes = arrayBuffer(root + 'brows/natural.glb'),
    expected = cards().styles.natural!.files['natural.glb']!;
  expect(await verifyBrowBytes(bytes, expected)).toBe(bytes);
  const modified = bytes.slice(0);
  new Uint8Array(modified)[100]! ^= 1;
  await expect(verifyBrowBytes(modified, expected)).rejects.toThrow('modifiés');
  await expect(verifyBrowBytes(bytes.slice(0, -4), expected)).rejects.toThrow('incomplets');
});

it('retrouve les quinze styles et les ajustements des neuf visages avec leurs tailles et hashes', async () => {
  const manifest = cards();
  expect(Object.keys(manifest.styles).sort()).toEqual(
    BROW_STYLES.filter(style => style.id !== 'none')
      .map(style => style.id)
      .sort(),
  );
  const vertexCounts = new Map<string, number>();
  for (const [style, entry] of Object.entries(manifest.styles)) {
    for (const [file, expected] of Object.entries(entry.files)) {
      const bytes = readFileSync(root + 'brows/' + file);
      expect({ bytes: bytes.byteLength, sha256: hash(bytes) }, `${style}/${file}`).toEqual(expected);
    }
    const { scene } = await new GLTFLoader().parseAsync(arrayBuffer(root + 'brows/' + entry.geometry), '');
    let count = 0;
    scene.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        count += mesh.geometry.getAttribute('position').count;
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
    });
    vertexCounts.set(style, count);
  }
  for (const { id } of METAHUMAN_FACES) {
    const head = readJSON(`${root}${id}/manifest.json`),
      fit = readJSON(`${root}${id}/brows/brows.json`);
    for (const style of Object.keys(manifest.styles) as BrowCardStyle[]) {
      const entry = manifest.styles[style]!;
      const prepared = parseBrowFit(fit, head.sha256, style, entry.files[entry.geometry]!.sha256);
      const bytes = readFileSync(`${root}${id}/brows/${prepared.file}`);
      expect(
        { bytes: bytes.byteLength, sha256: hash(bytes), vertices: vertexCounts.get(style) },
        `${id}/${style}`,
      ).toEqual({ bytes: prepared.bytes, sha256: prepared.sha256, vertices: prepared.vertices });
      expect(new Float32Array(new Uint8Array(bytes).buffer).every(Number.isFinite)).toBe(true);
    }
  }
});

it('pose chaque style au-dessus des paupières sur les cinq visages', async () => {
  const face = parseCanonicalOBJ(
    readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  for (const { id } of METAHUMAN_FACES) {
    const manifest = readJSON(`${root}${id}/manifest.json`),
      fit = readJSON(`${root}${id}/brows/brows.json`);
    const { scene } = await new GLTFLoader().parseAsync(arrayBuffer(`${root}${id}/${manifest.geometry}`), '');
    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse(object => {
      if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
    });
    const skin = meshes.find(mesh => (mesh.material as THREE.Material).userData.makeupSurface === 'skin')!;
    const uv1 = skin.geometry.getAttribute('uv1'),
      position = skin.geometry.getAttribute('position');
    const at = (landmark: number) => {
      const { u, v } = landmarkUV(face, landmark);
      let best = 0,
        distance = Infinity;
      for (let i = 0; i < uv1.count; i++) {
        const d = (uv1.getX(i) - u) ** 2 + (1 - uv1.getY(i) - v) ** 2;
        if (d < distance) {
          distance = d;
          best = i;
        }
      }
      return new THREE.Vector3().fromBufferAttribute(position, best).applyMatrix4(skin.matrixWorld);
    };
    const brow = [70, 63, 105, 66, 107, 300, 293, 334, 296, 336].map(at),
      lids = [159, 386].map(at);
    const centre = brow.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(brow.length);
    for (const style of Object.keys(cards().styles)) {
      const values = new Float32Array(arrayBuffer(`${root}${id}/brows/${fit.styles[style].file}`)),
        mean = new THREE.Vector3();
      for (let i = 0; i < values.length; i += 3) mean.add(new THREE.Vector3(values[i], values[i + 1], values[i + 2]));
      mean.divideScalar(values.length / 3);
      expect(mean.distanceTo(centre), `${id}/${style}`).toBeLessThan(0.012);
      expect(mean.y, `${id}/${style}`).toBeGreaterThan(Math.max(...lids.map(p => p.y)));
    }
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
});

function floatUniforms(node: THREE.Node) {
  const uniforms = new Set<THREE.UniformNode<'float', number>>();
  node.traverse(child => {
    const uniform = child as THREE.UniformNode<'float', number>;
    if (uniform.isUniformNode && typeof uniform.value === 'number') uniforms.add(uniform);
  });
  return [...uniforms];
}
it('isole la teinte des sourcils, conserve le picking de peau et libère les ressources une seule fois', () => {
  const attribute = new THREE.Texture(),
    tangent = new THREE.Texture(),
    brows = new AvatarBrows('natural', attribute, tangent, 0);
  const geometry = new THREE.PlaneGeometry();
  geometry.computeTangents();
  const positions = Float32Array.from(geometry.getAttribute('position').array);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  brows.add(mesh);
  brows.root.updateMatrixWorld(true);
  const material = mesh.material as unknown as HairNodeMaterial,
    hair = createHairMaterial(attribute, tangent);
  expect(material.filterReflections).toBe(false);
  expect(hair.filterReflections).toBe(true);
  const browUniforms = floatUniforms(material.absorptionNode),
    hairUniforms = floatUniforms(hair.absorptionNode);
  expect(browUniforms).toHaveLength(2);
  expect(hairUniforms).toHaveLength(3); // Deux pigments et le filtrage d'atlas v5, propre aux cheveux.
  expect(browUniforms.some(node => hairUniforms.includes(node))).toBe(false);
  setBrowTint('blond', 'black');
  setHairTint('black');
  expect(browUniforms.map(node => node.value).sort()).toEqual([0.12, 0.25]);
  expect(hairUniforms.map(node => node.value).sort()).toEqual([0.3, 1, 4]);
  setBrowTint('hair', 'brown');
  expect(browUniforms.map(node => node.value).sort()).toEqual([0.75, 1]);
  expect(floatUniforms(material.widthNode)).toHaveLength(0);
  expect(material.roughnessNode).toBeNull();
  expect(material.roughness).toBe(0.5);
  expect(material).toBeInstanceOf(HairNodeMaterial);
  expect(material.alphaToCoverage).toBe(true);
  expect(mesh.layers.isEnabled(HAIR_LAYER)).toBe(false);
  expect(mesh.castShadow).toBe(false);
  expect(
    new THREE.Raycaster(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)).intersectObject(brows.root, true),
  ).toHaveLength(0);
  expect(sameBits(positions, geometry.getAttribute('position').array)).toBe(true);
  const dispose = [geometry, material, attribute, tangent].map(item => vi.spyOn(item, 'dispose'));
  brows.dispose();
  brows.dispose();
  for (const spy of dispose) expect(spy).toHaveBeenCalledTimes(1);
  hair.dispose();
});

it('valide les préférences locales sans écrire le look', () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  expect(preferredBrows()).toBe('natural');
  expect(preferredBrowTint()).toBe('hair');
  rememberBrows('thick');
  rememberBrowTint('auburn');
  expect(preferredBrows()).toBe('thick');
  expect(preferredBrowTint()).toBe('auburn');
  values.set('makeup-lab.brows.v1', 'invalid');
  values.set('makeup-lab.brow-tint.v1', 'invalid');
  expect(preferredBrows()).toBe('natural');
  expect(preferredBrowTint()).toBe('hair');
  expect(HAIR_TINTS).toHaveLength(7);
});

it('libère le GLB et la texture tardive si l’autre décodage échoue', async () => {
  vi.stubGlobal(
    'fetch',
    async (url: string) => new Response(new Uint8Array(readFileSync('apps/web-studio/public' + url))),
  );
  const scene = new THREE.Group(),
    geometry = new THREE.PlaneGeometry(),
    material = new THREE.MeshBasicMaterial();
  scene.add(new THREE.Mesh(geometry, material));
  const geometryDispose = vi.spyOn(geometry, 'dispose'),
    materialDispose = vi.spyOn(material, 'dispose');
  vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockResolvedValue({ scene } as unknown as Awaited<
    ReturnType<GLTFLoader['parseAsync']>
  >);
  const textures: THREE.Texture[] = [];
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_url, onLoad, _progress, onError) => {
    const texture = new THREE.Texture<HTMLImageElement>();
    textures.push(texture);
    vi.spyOn(texture, 'dispose');
    if (textures.length === 1) queueMicrotask(() => onError?.(new Error('decode failed')));
    else setTimeout(() => onLoad?.(texture), 5);
    return texture;
  });
  const head = readJSON(root + 'makeup-neutral/manifest.json');
  await expect(loadBrows('/assets/avatars/makeup-neutral/', head.sha256, 'natural')).rejects.toThrow('Décodage');
  expect(geometryDispose).toHaveBeenCalledTimes(1);
  expect(materialDispose).toHaveBeenCalledTimes(1);
  expect(textures).toHaveLength(2);
  for (const texture of textures) expect(texture.dispose).toHaveBeenCalledTimes(1);
});

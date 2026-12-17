import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { BrowMapping } from '../apps/web-studio/src/brow-mapping';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { sameBits } from './same-bits';
const root = 'apps/web-studio/public/assets/avatars/';
const readJSON = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const arrayBuffer = (path: string) => new Uint8Array(readFileSync(path)).buffer;
const face = parseCanonicalOBJ(
  readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
);

/** Décode uniquement les PNG RGBA8 non entrelacés des atlas locaux. */
function decodePNG(path: string) {
  const file = readFileSync(path);
  let offset = 8,
    width = 0,
    height = 0;
  const chunks: Buffer[] = [];
  while (offset < file.length) {
    const length = file.readUInt32BE(offset),
      type = file.toString('ascii', offset + 4, offset + 8),
      body = file.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      if (body[8] !== 8 || body[9] !== 6 || body[12] !== 0) throw new Error('PNG RGBA8 attendu.');
    } else if (type === 'IDAT') chunks.push(body);
    offset += length + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks)),
    stride = width * 4,
    pixels = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!,
      line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)),
      out = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? pixels[out + x - 4]! : 0,
        b = y ? pixels[out - stride + x]! : 0,
        c = x >= 4 && y ? pixels[out - stride + x - 4]! : 0;
      const p = a + b - c,
        pa = Math.abs(p - a),
        pb = Math.abs(p - b),
        pc = Math.abs(p - c);
      const predictor =
        filter === 0
          ? 0
          : filter === 1
            ? a
            : filter === 2
              ? b
              : filter === 3
                ? (a + b) >> 1
                : pa <= pb && pa <= pc
                  ? a
                  : pb <= pc
                    ? b
                    : c;
      pixels[out + x] = (line[x]! + predictor) & 255;
    }
  }
  return { width, height, pixels };
}

// Lot 20261217 : Denses, Clairsemés et Droits épais dépassent la bande des sourcils (Denses 0,39 et Clairsemés 0,44 de
// leurs sommets dedans avec ce fit v1) ; leur gel passe par brow-mapping-v2 (browCosmeticUV, contrôlé dans brow-fit).
// Le placement des autres styles reste exigé tel quel.
const WIDER_THAN_BAND = new Set(['dense', 'scraggly', 'flat-thick']);

it.each(METAHUMAN_FACES)(
  '$id : projette les fits de chaque style sur la peau neutre, UV stables après déformation',
  async ({ id }) => {
    const classify = regionClassifier(face, 'p1-regions-v3'),
      measured: Record<string, { covered: number; distance: number }> = {};
    const manifest = readJSON(`${root}${id}/manifest.json`),
      fit = readJSON(`${root}${id}/brows/brows.json`);
    const { scene } = await new GLTFLoader().parseAsync(arrayBuffer(`${root}${id}/${manifest.geometry}`), '');
    const meshes: THREE.Mesh[] = [];
    scene.traverse(object => {
      if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
    });
    const skin = meshes.find(mesh => (mesh.material as THREE.Material).userData.makeupSurface === 'skin')!;
    const mapper = new BrowMapping(scene, skin, face);
    for (const [style, value] of Object.entries(fit.styles)) {
      const entry = value as { file: string },
        positions = new Float32Array(arrayBuffer(`${root}${id}/brows/${entry.file}`));
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mesh = new THREE.Mesh(geometry),
        maxDistance = mapper.bind([mesh]);
      const uv = geometry.getAttribute('browCanonicalUV');
      let covered = 0;
      for (let i = 0; i < uv.count; i++) if (classify({ u: uv.getX(i), v: uv.getY(i) })?.endsWith('Eyebrow')) covered++;
      measured[`${id}/${style}`] = { covered: covered / uv.count, distance: maxDistance };
      expect(Number.isFinite(maxDistance)).toBe(true);
      if (!WIDER_THAN_BAND.has(style)) expect(covered / uv.count, `${id}/${style}`).toBeGreaterThan(0.5);
      const before = Float32Array.from(uv.array),
        cosmetic = Float32Array.from(geometry.getAttribute('browCosmeticUV').array),
        skinPositions = skin.geometry.getAttribute('position');
      const neutral = Float32Array.from(skinPositions.array);
      for (let i = 0; i < skinPositions.count; i++) skinPositions.setY(i, skinPositions.getY(i) + 0.02);
      mapper.bind([mesh]);
      expect(sameBits(before, geometry.getAttribute('browCanonicalUV').array)).toBe(true);
      expect(sameBits(cosmetic, geometry.getAttribute('browCosmeticUV').array)).toBe(true);
      skinPositions.array.set(neutral);
      geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    console.info('brow-cosmetics-v1, mapping 30 fits :', JSON.stringify(measured));
  },
);

it.each(['natural', 'fine', 'thin', 'arch', 'full', 'thick'])(
  '%s : mesure les fibres visibles, pondérées par leur couverture Epic',
  async style => {
    const manifest = readJSON(`${root}makeup-neutral/manifest.json`),
      fit = readJSON(`${root}makeup-neutral/brows/brows.json`);
    const { scene } = await new GLTFLoader().parseAsync(arrayBuffer(`${root}makeup-neutral/${manifest.geometry}`), '');
    const meshes: THREE.Mesh[] = [];
    scene.traverse(object => {
      if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
    });
    const skin = meshes.find(mesh => (mesh.material as THREE.Material).userData.makeupSurface === 'skin')!;
    const mapper = new BrowMapping(scene, skin, face),
      classify = regionClassifier(face, 'p1-regions-v3');
    const measured: Record<string, number> = {};
    const loaded = await new GLTFLoader().parseAsync(arrayBuffer(`${root}brows/${style}.glb`), '');
    const image = await decodePNG(`${root}brows/${style}-attribute.png`),
      fitted = new Float32Array(arrayBuffer(`${root}makeup-neutral/brows/${fit.styles[style].file}`));
    let covered = 0,
      total = 0,
      offset = 0;
    const cards: THREE.Mesh[] = [];
    loaded.scene.traverse(object => {
      if ((object as THREE.Mesh).isMesh) cards.push(object as THREE.Mesh);
    });
    for (const mesh of cards) {
      const geometry = mesh.geometry,
        positions = geometry.getAttribute('position'),
        textureUV = geometry.getAttribute('uv'),
        index = geometry.index!;
      positions.array.set(fitted.subarray(offset, offset + positions.count * 3));
      offset += positions.count * 3;
      mapper.bind([mesh]);
      const canonicalUV = geometry.getAttribute('browCanonicalUV');
      for (let i = 0; i < index.count; i += 3) {
        const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
        const vertices = ids.map(id => new THREE.Vector3().fromBufferAttribute(positions, id));
        const area = new THREE.Triangle(vertices[0]!, vertices[1]!, vertices[2]!).getArea();
        for (let row = 0; row < 5; row++)
          for (let col = 0; col < 5 - row; col++) {
            const weights = [(row + 1 / 3) / 5, (col + 1 / 3) / 5, 1 - (row + col + 2 / 3) / 5];
            const at = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, c: number) =>
              ids.reduce((sum, id, k) => sum + attribute.getComponent(id, c) * weights[k]!, 0);
            const x = Math.min(image.width - 1, Math.max(0, Math.floor(at(textureUV, 0) * image.width))),
              y = Math.min(image.height - 1, Math.max(0, Math.floor(at(textureUV, 1) * image.height)));
            const weight = (image.pixels[(y * image.width + x) * 4]! / 255) * area;
            total += weight;
            if (classify({ u: at(canonicalUV, 0), v: at(canonicalUV, 1) })?.endsWith('Eyebrow')) covered += weight;
          }
      }
      geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    measured[style] = covered / total;
    expect(total).toBeGreaterThan(0);
    expect(covered / total, style).toBeGreaterThan(style === 'natural' ? 0.96 : 0.7);
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    console.info('brow-cosmetics-v1, aire couverte alpha :', JSON.stringify(measured));
  },
);

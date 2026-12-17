import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import {
  BROW_FIT_V2,
  BROW_FIT_V3,
  parseBrowFit,
  parseBrowManifest,
  type BrowCardStyle,
} from '../apps/web-studio/src/brows';
import { parseCanonicalOBJ, regionClassifier } from '../packages/face-canonical/src/model';
import { BrowMapping } from '../apps/web-studio/src/brow-mapping';

/** brow-fit-v2/v3 : racines des cartes posées sur la peau, relief borné, poils allongés ; la v1 reste lisible.
 * v3 pose la rangée de V natif minimal, celle que le coiffage tient fixe. */
const root = 'apps/web-studio/public/assets/avatars/';
const readJSON = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const buffer = (path: string) => new Uint8Array(readFileSync(path)).buffer;
const manifest = parseBrowManifest(readJSON(root + 'brows/manifest.json'));
const styles = Object.keys(manifest.styles) as BrowCardStyle[];

it.each(['v2', 'v3'] as const)('chaque visage a un ajustement %s complet, intègre et distinct du v1', version => {
  for (const { id } of METAHUMAN_FACES) {
    const head = readJSON(`${root}${id}/manifest.json`),
      v1 = readJSON(`${root}${id}/brows/brows.json`),
      v2 = readJSON(`${root}${id}/brows/brows.${version}.json`);
    expect(v2.fit).toEqual(version === 'v2' ? BROW_FIT_V2 : BROW_FIT_V3);
    expect(v1.fit).toBeUndefined();
    for (const style of styles) {
      const cardHash = manifest.styles[style]!.files[`${style}.glb`]!.sha256,
        entry = parseBrowFit(v2, head.sha256, style, cardHash);
      const bytes = new Uint8Array(readFileSync(`${root}${id}/brows/${entry.file}`));
      expect(createHash('sha256').update(bytes).digest('hex'), `${id}/${style}`).toBe(entry.sha256);
      expect(entry.vertices).toBe(parseBrowFit(v1, head.sha256, style, cardHash).vertices);
      expect(entry.file).not.toBe(v1.styles[style].file);
    }
  }
  const unknown = { ...readJSON(`${root}makeup-neutral/brows/brows.v2.json`), fit: { ...BROW_FIT_V2, maxMm: 3 } };
  const head = readJSON(`${root}makeup-neutral/manifest.json`);
  expect(() =>
    parseBrowFit(unknown, head.sha256, 'natural', manifest.styles.natural!.files['natural.glb']!.sha256),
  ).toThrow();
});

it('sur MakeupNeutral, la rangée racine de chaque carte touche la peau (v3) et les pointes restent sous 1,2 mm', async () => {
  const head = readJSON(`${root}makeup-neutral/manifest.json`);
  const { scene } = await new GLTFLoader().parseAsync(buffer(`${root}makeup-neutral/${head.geometry}`), '');
  scene.updateMatrixWorld(true);
  let skin: THREE.Mesh | undefined;
  scene.traverse(object => {
    if (
      (object as THREE.Mesh).isMesh &&
      ((object as THREE.Mesh).material as THREE.Material).userData.makeupSurface === 'skin'
    )
      skin = object as THREE.Mesh;
  });
  const position = skin!.geometry.getAttribute('position'),
    index = skin!.geometry.index!;
  const points = Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin!.matrixWorld),
  );
  const report: Record<string, unknown> = {};
  for (const style of ['natural', 'full'] as const) {
    const gltf = await new GLTFLoader().parseAsync(buffer(`${root}brows/${style}.glb`), '');
    // Rangée racine de chaque carte : V natif minimal, comme fiber-groom.
    const rootRows: number[][] = [];
    let base = 0;
    gltf.scene.traverse(object => {
      if (!(object as THREE.Mesh).isMesh) return;
      const geometry = (object as THREE.Mesh).geometry,
        count = geometry.getAttribute('position').count,
        ids = geometry.index!,
        native = geometry.getAttribute('uv');
      const parent = Array.from({ length: count }, (_, i) => i),
        find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
      for (let k = 0; k < ids.count; k += 3) {
        const a = find(ids.getX(k));
        parent[find(ids.getX(k + 1))] = a;
        parent[find(ids.getX(k + 2))] = a;
      }
      const groups = new Map<number, number[]>();
      for (let i = 0; i < count; i++) {
        const r = find(i);
        if (!groups.has(r)) groups.set(r, []);
        groups.get(r)!.push(i);
      }
      for (const card of groups.values()) {
        const low = Math.min(...card.map(i => native.getY(i))),
          high = Math.max(...card.map(i => native.getY(i)));
        if (high - low < 1e-6) continue;
        rootRows.push(card.filter(i => (native.getY(i) - low) / (high - low) < 0.001).map(i => base + i));
      }
      base += count;
    });
    const distances = (file: string) => {
      const fitted = new Float32Array(readFileSync(`${root}makeup-neutral/brows/${file}`).buffer.slice(0));
      const centre = new THREE.Vector3();
      for (let i = 0; i < fitted.length; i += 3) centre.add(new THREE.Vector3(fitted[i], fitted[i + 1], fitted[i + 2]));
      centre.divideScalar(fitted.length / 3);
      const near: THREE.Triangle[] = [];
      for (let k = 0; k < index.count; k += 3) {
        const a = points[index.getX(k)]!,
          b = points[index.getX(k + 1)]!,
          c = points[index.getX(k + 2)]!;
        if (a.distanceTo(centre) < 0.08) near.push(new THREE.Triangle(a, b, c));
      }
      const target = new THREE.Vector3(),
        p = new THREE.Vector3();
      return Array.from({ length: fitted.length / 3 }, (_, i) => {
        p.set(fitted[i * 3]!, fitted[i * 3 + 1]!, fitted[i * 3 + 2]!);
        let best = Infinity;
        for (const t of near) {
          t.closestPointToPoint(p, target);
          best = Math.min(best, target.distanceTo(p));
        }
        return best * 1000;
      });
    };
    const file = (version: string) => readJSON(`${root}makeup-neutral/brows/brows${version}.json`).styles[style].file;
    const floating = (h: number[]) => rootRows.filter(row => Math.max(...row.map(i => h[i]!)) > 0.4).length;
    const [h1, h2, h3] = ['', '.v2', '.v3'].map(version => distances(file(version)));
    report[style] = { cards: rootRows.length, v1: floating(h1!), v2: floating(h2!), v3: floating(h3!) };
    // v1 : nappe à 2,5 mm ; v2 : racine = sommet le plus bas, parfois loin de la rangée racine ; v3 : la rangée racine elle-même.
    expect(floating(h1!), style).toBeGreaterThan(rootRows.length * 0.9);
    expect(floating(h3!), style).toBe(0);
    expect(Math.max(...h3!), style).toBeLessThan(BROW_FIT_V3.maxMm + 0.05);
  }
  console.info('brow-fit, rangées racines à plus de 0,4 mm :', JSON.stringify(report));
}, 180_000);

// Lot 20261217 : ces trois grooms Epic dépassent la bande des sourcils (0,41 à 0,46 de leurs sommets dedans) ; leur gel
// passe par brow-mapping-v2 (test suivant). Le placement des douze autres styles reste exigé tel quel.
const WIDER_THAN_BAND = new Set<BrowCardStyle>(['dense', 'scraggly', 'flat-thick']);

it('la v3 couvre plus de la moitié des sommets dans la bande des sourcils du masque v8 des études neuves', async () => {
  const face = parseCanonicalOBJ(
    readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const classify = regionClassifier(face, 'p1-regions-v8');
  for (const { id } of METAHUMAN_FACES.slice(0, 2)) {
    const head = readJSON(`${root}${id}/manifest.json`),
      fit = readJSON(`${root}${id}/brows/brows.v3.json`);
    const { scene } = await new GLTFLoader().parseAsync(buffer(`${root}${id}/${head.geometry}`), '');
    const meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    const skin = meshes.find(m => (m.material as THREE.Material).userData.makeupSurface === 'skin')!,
      mapper = new BrowMapping(scene, skin, face);
    for (const style of styles.filter(style => !WIDER_THAN_BAND.has(style))) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(buffer(`${root}${id}/brows/${fit.styles[style].file}`)), 3),
      );
      mapper.bind([new THREE.Mesh(geometry)]);
      const uv = geometry.getAttribute('browCanonicalUV');
      let covered = 0;
      for (let i = 0; i < uv.count; i++) if (classify({ u: uv.getX(i), v: uv.getY(i) })?.endsWith('Eyebrow')) covered++;
      expect(covered / uv.count, `${id}/${style}`).toBeGreaterThan(0.5);
      geometry.dispose();
    }
  }
}, 300_000);

it('brow-mapping-v2 rattache au gel les poils hors bande des quinze styles, sans toucher browCanonicalUV', async () => {
  const face = parseCanonicalOBJ(
    readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const classify = regionClassifier(face, 'p1-regions-v8'),
    inBand = (u: number, v: number) => !!classify({ u, v })?.endsWith('Eyebrow');
  const report: Record<string, string> = {};
  for (const { id } of METAHUMAN_FACES) {
    const head = readJSON(`${root}${id}/manifest.json`),
      fit = readJSON(`${root}${id}/brows/brows.v3.json`);
    const { scene } = await new GLTFLoader().parseAsync(buffer(`${root}${id}/${head.geometry}`), '');
    const meshes: THREE.Mesh[] = [];
    scene.traverse(o => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    const skin = meshes.find(m => (m.material as THREE.Material).userData.makeupSurface === 'skin')!,
      mapper = new BrowMapping(scene, skin, face);
    for (const style of styles) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(buffer(`${root}${id}/brows/${fit.styles[style].file}`)), 3),
      );
      mapper.bind([new THREE.Mesh(geometry)]);
      const canonical = geometry.getAttribute('browCanonicalUV'),
        cosmetic = geometry.getAttribute('browCosmeticUV'),
        { model, snapped, unreached } = geometry.userData.browMapping;
      expect(model).toBe('brow-mapping-v2');
      let before = 0,
        after = 0,
        moved = 0;
      for (let i = 0; i < canonical.count; i++) {
        const inside = inBand(canonical.getX(i), canonical.getY(i));
        if (inside) before++;
        if (inBand(cosmetic.getX(i), cosmetic.getY(i))) after++;
        // Un sommet déjà dans la bande garde exactement son point.
        if (inside) expect(cosmetic.getX(i) === canonical.getX(i) && cosmetic.getY(i) === canonical.getY(i)).toBe(true);
        else moved++;
      }
      expect(snapped + unreached, `${id}/${style}`).toBe(moved);
      // Seuil proposé (17 décembre) : au moins 99 % des sommets lisent le gel dans la bande.
      expect(after / canonical.count, `${id}/${style}`).toBeGreaterThanOrEqual(0.99);
      if (id === 'makeup-neutral')
        report[style] =
          `${(before / canonical.count).toFixed(2)} → ${(after / canonical.count).toFixed(4)} (${unreached})`;
      geometry.dispose();
    }
  }
  console.info('brow-mapping-v2, part des sommets dans la bande (neutre) :', JSON.stringify(report));
}, 600_000);

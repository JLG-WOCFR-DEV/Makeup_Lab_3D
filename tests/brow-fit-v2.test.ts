import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { BROW_FIT_V2, parseBrowFit, parseBrowManifest, type BrowCardStyle } from '../apps/web-studio/src/brows';

/** brow-fit-v2 : racines des cartes posées sur la peau, relief borné, poils allongés ; la v1 reste lisible. */
const root = 'apps/web-studio/public/assets/avatars/';
const readJSON = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const buffer = (path: string) => new Uint8Array(readFileSync(path)).buffer;
const manifest = parseBrowManifest(readJSON(root + 'brows/manifest.json'));
const styles = Object.keys(manifest.styles) as BrowCardStyle[];

it('chaque visage a un ajustement v2 complet, intègre et distinct du v1', () => {
  for (const { id } of METAHUMAN_FACES) {
    const head = readJSON(`${root}${id}/manifest.json`), v1 = readJSON(`${root}${id}/brows/brows.json`), v2 = readJSON(`${root}${id}/brows/brows.v2.json`);
    expect(v2.fit).toEqual(BROW_FIT_V2); expect(v1.fit).toBeUndefined();
    for (const style of styles) {
      const cardHash = manifest.styles[style]!.files[`${style}.glb`]!.sha256, entry = parseBrowFit(v2, head.sha256, style, cardHash);
      const bytes = new Uint8Array(readFileSync(`${root}${id}/brows/${entry.file}`));
      expect(createHash('sha256').update(bytes).digest('hex'), `${id}/${style}`).toBe(entry.sha256);
      expect(entry.vertices).toBe(parseBrowFit(v1, head.sha256, style, cardHash).vertices);
      expect(entry.file).not.toBe(v1.styles[style].file);
    }
  }
  const unknown = { ...readJSON(`${root}makeup-neutral/brows/brows.v2.json`), fit: { ...BROW_FIT_V2, maxMm: 3 } };
  const head = readJSON(`${root}makeup-neutral/manifest.json`);
  expect(() => parseBrowFit(unknown, head.sha256, 'natural', manifest.styles.natural!.files['natural.glb']!.sha256)).toThrow();
});

it('sur MakeupNeutral, chaque carte touche la peau et ses pointes restent sous 1,2 mm (la v1 flottait à 2,5 mm)', async () => {
  const head = readJSON(`${root}makeup-neutral/manifest.json`);
  const { scene } = await new GLTFLoader().parseAsync(buffer(`${root}makeup-neutral/${head.geometry}`), '');
  scene.updateMatrixWorld(true);
  let skin: THREE.Mesh | undefined;
  scene.traverse(object => { if ((object as THREE.Mesh).isMesh && ((object as THREE.Mesh).material as THREE.Material).userData.makeupSurface === 'skin') skin = object as THREE.Mesh; });
  const position = skin!.geometry.getAttribute('position'), index = skin!.geometry.index!;
  const points = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(skin!.matrixWorld));
  for (const style of ['natural', 'full'] as const) {
    const cardsFile = buffer(`${root}brows/${style}.glb`);
    const gltf = await new GLTFLoader().parseAsync(cardsFile, '');
    const cards: number[][] = [];
    let base = 0;
    gltf.scene.traverse(object => {
      if (!(object as THREE.Mesh).isMesh) return;
      const geometry = (object as THREE.Mesh).geometry, count = geometry.getAttribute('position').count, ids = geometry.index!;
      const parent = Array.from({ length: count }, (_, i) => i), find = (i: number): number => parent[i] === i ? i : (parent[i] = find(parent[i]!));
      for (let k = 0; k < ids.count; k += 3) { const a = find(ids.getX(k)); parent[find(ids.getX(k + 1))] = a; parent[find(ids.getX(k + 2))] = a; }
      const groups = new Map<number, number[]>();
      for (let i = 0; i < count; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r)!.push(base + i); }
      cards.push(...groups.values()); base += count;
    });
    const heightsOf = (file: string) => {
      const fitted = new Float32Array(readFileSync(`${root}makeup-neutral/brows/${file}`).buffer.slice(0));
      const centre = new THREE.Vector3(); for (let i = 0; i < fitted.length; i += 3) centre.add(new THREE.Vector3(fitted[i], fitted[i + 1], fitted[i + 2]));
      centre.divideScalar(fitted.length / 3);
      const near: THREE.Triangle[] = [];
      for (let k = 0; k < index.count; k += 3) {
        const a = points[index.getX(k)]!, b = points[index.getX(k + 1)]!, c = points[index.getX(k + 2)]!;
        if (a.distanceTo(centre) < .08) near.push(new THREE.Triangle(a, b, c));
      }
      const target = new THREE.Vector3(), p = new THREE.Vector3();
      return Array.from({ length: fitted.length / 3 }, (_, i) => {
        p.set(fitted[i * 3]!, fitted[i * 3 + 1]!, fitted[i * 3 + 2]!);
        let best = Infinity; for (const t of near) { t.closestPointToPoint(p, target); best = Math.min(best, target.distanceTo(p)); }
        return best * 1000;
      });
    };
    const v1 = readJSON(`${root}makeup-neutral/brows/brows.json`).styles[style].file, v2 = readJSON(`${root}makeup-neutral/brows/brows.v2.json`).styles[style].file;
    const h1 = heightsOf(v1), h2 = heightsOf(v2);
    const roots = (h: number[]) => cards.map(card => Math.min(...card.map(i => h[i]!))).sort((a, b) => a - b);
    const r1 = roots(h1), r2 = roots(h2), median = (a: number[]) => a[a.length >> 1]!;
    // La distance au maillage voisin peut être un peu inférieure à la hauteur le long de la normale du triangle lié.
    expect(median(r2), style).toBeLessThan(.15); expect(r2.at(-1)!, style).toBeLessThan(.4);
    expect(median(r1), style).toBeGreaterThan(1.5);
    expect(Math.max(...h2), style).toBeLessThan(BROW_FIT_V2.maxMm + .05);
  }
}, 120_000);

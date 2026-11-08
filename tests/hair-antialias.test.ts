import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarHair, HAIR_STYLES } from '../apps/web-studio/src/avatar-hair';
import { prepareHairCoverage, stableHairCoverage } from '../apps/web-studio/src/hair-antialias';
import { sameBits } from './same-bits';

it('préserve la couverture moyenne, les vides et les fibres sous-pixel sans bruit temporel', () => {
  let worst = 0, monotone = true;
  for (const f of [0, .001, .005, .02, .1, .3, .5, .7, .9, .98, .999, 1]) {
    let sum = 0;
    for (let i = 0; i < 4096; i++) {
      const seed = (i + .5) / 4096, alpha = stableHairCoverage(f, seed);
      sum += alpha; monotone &&= alpha <= stableHairCoverage(Math.min(1, f + .001), seed);
    }
    worst = Math.max(worst, Math.abs(sum / 4096 - f));
  }
  expect(worst).toBeLessThan(1e-6); expect(monotone).toBe(true);
  expect(stableHairCoverage(0, 0)).toBe(0); expect(stableHairCoverage(1, 1)).toBe(1);
});

it('la couverture stable laisse le pinceau traverser une carte devenue invisible, sans changer v3', () => {
  const g = new THREE.PlaneGeometry(2, 2); g.computeTangents();
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
  const hair = new AvatarHair('bob', mesh, new THREE.Texture(), new THREE.Texture(), { width: 1, height: 1, red: new Uint8Array([30]) });
  g.getAttribute('hairCoverageSeed').array.fill(.99); hair.root.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1));
  hair.setShading('hair-shading-v4'); expect(ray.intersectObject(hair.root, true)).toHaveLength(0);
  g.getAttribute('hairCoverageSeed').array.fill(.01); expect(ray.intersectObject(hair.root, true).length).toBeGreaterThan(0);
  hair.setShading('hair-shading-v3'); expect(ray.intersectObject(hair.root, true).length).toBeGreaterThan(0);
  hair.dispose();
});

// Le nom du GLB vient du manifeste : une coupe dérivée ou un lot récent porte un nom haché.
const geometry = (id: string) => (JSON.parse(readFileSync('apps/web-studio/public/assets/avatars/makeup-neutral/hair/manifest.json', 'utf8')) as { styles: Record<string, { geometry: string }> }).styles[id]!.geometry;
it.each(HAIR_STYLES.filter(s => s.id !== 'none'))('$id : seuil constant par carte, indépendant des UV partagés, géométrie immuable', async ({ id }) => {
  const bytes = await readFile(`apps/web-studio/public/assets/avatars/makeup-neutral/hair/${geometry(id)}`);
  const scene = (await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')).scene;
  let mismatches = 0, seeds = 0;
  scene.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const g = object.geometry, p = g.getAttribute('position'), uv = g.getAttribute('uv'), index = g.index!;
    const before = [p.array.slice(), uv.array.slice(), index.array.slice()];
    prepareHairCoverage(g); const s = g.getAttribute('hairCoverageSeed');
    for (let i = 0; i < index.count; i += 3) {
      const a = s.getX(index.getX(i)), b = s.getX(index.getX(i + 1)), c = s.getX(index.getX(i + 2));
      if (a !== b || b !== c || !(a > 0 && a < 1)) mismatches++;
    }
    seeds += new Set(s.array).size;
    prepareHairCoverage(g); expect(g.getAttribute('hairCoverageSeed')).toBe(s);
    expect(sameBits(p.array, before[0]!)).toBe(true); expect(sameBits(uv.array, before[1]!)).toBe(true); expect(sameBits(index.array, before[2]!)).toBe(true);
    g.dispose();
  });
  expect(mismatches).toBe(0); expect(seeds).toBeGreaterThan(100);
});

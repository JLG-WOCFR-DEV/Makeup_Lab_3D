import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { buildEyelashFibres, EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import {
  EYELASH_STYLES,
  eyelashSettings,
  type EyelashSettings,
  type EyelashRow,
} from '../apps/web-studio/src/eyelash-styles';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';

const attributes = ['position', 'normal', 'uv', 'lashAtlasUV', 'makeupUV'];
async function source(id: string) {
  const dir = `apps/web-studio/public/assets/avatars/${id}/`,
    meta = JSON.parse(readFileSync(dir + 'eyelashes.json', 'utf8'));
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(readFileSync(dir + meta.geometry.file)).buffer,
    '',
  );
  scene.updateMatrixWorld(true);
  let mesh!: THREE.Mesh;
  scene.traverse(o => {
    if (o instanceof THREE.Mesh) mesh = o;
  });
  bindLashMakeupUV(mesh);
  return mesh;
}
function digest(geometry: THREE.BufferGeometry, row?: EyelashRow) {
  const hash = createHash('sha256'),
    stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides;
  for (const name of attributes) {
    const a = geometry.getAttribute(name),
      bytes = a.itemSize * 4;
    if (!row) hash.update(new Uint8Array(a.array.buffer, a.array.byteOffset, a.array.byteLength));
    else
      for (let first = 0; first < a.count; first += stride) {
        if (!!geometry.userData.eyelashRows[first / stride] === (row === 'upper'))
          hash.update(new Uint8Array(a.array.buffer, a.array.byteOffset + first * bytes, stride * bytes));
      }
  }
  return hash.digest('hex');
}

it('les styles mémorisés communs v3 gardent exactement leur géométrie après migration', async () => {
  const legacy = JSON.parse(readFileSync('benchmarks/2026-11-04-cils-styles-legacy.json', 'utf8')) as {
    cases: { face: string; settings: EyelashSettings; sha256: string }[];
  };
  const failures: string[] = [];
  for (const { id } of METAHUMAN_FACES) {
    const mesh = await source(id);
    for (const entry of legacy.cases.filter(entry => entry.face === id)) {
      const geometry = buildEyelashFibres(mesh, undefined, entry.settings);
      if (digest(geometry) !== entry.sha256) failures.push(`${id}/${entry.settings.style}`);
      geometry.dispose();
    }
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  expect(failures).toEqual([]);
});

it.each(METAHUMAN_FACES)('$id : six styles effectifs sur chaque rangée, autre rangée inchangée', async ({ id }) => {
  const mesh = await source(id),
    base = buildEyelashFibres(mesh),
    failures: string[] = [];
  const original = { upper: digest(base, 'upper'), lower: digest(base, 'lower') };
  for (const row of ['upper', 'lower'] as const)
    for (const { id: style } of EYELASH_STYLES) {
      const opposite = row === 'upper' ? 'lower' : 'upper';
      const geometry = buildEyelashFibres(mesh, undefined, { [row]: { style } });
      if (digest(geometry, opposite) !== original[opposite]) failures.push(`${row}/${style}: autre rangée changée`);
      if (style !== 'natural' && digest(geometry, row) === original[row])
        failures.push(`${row}/${style}: style inactif`);
      for (const name of attributes)
        if (!geometry.getAttribute(name).array.every(Number.isFinite))
          failures.push(`${row}/${style}/${name}: valeur invalide`);
      geometry.dispose();
    }
  expect(failures).toEqual([]);
  base.dispose();
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});

it('les choix et proportions de chaque rangée restent indépendants à la normalisation', () => {
  const old = eyelashSettings({ style: 'volume', upper: { length: 1.3 }, lower: { length: 0.7 } });
  expect(old.upper.style).toBe('volume');
  expect(old.lower.style).toBe('natural');
  const next = eyelashSettings({ ...old, lower: { ...old.lower, style: 'short' } });
  expect(next.upper).toEqual(old.upper);
  expect(next.lower.length).toBe(0.7);
  expect(next.lower.style).toBe('short');
  const invalid = eyelashSettings(JSON.parse('{"upper":{"style":"unknown"},"lower":{"style":42}}'));
  expect(invalid.upper.style).toBe('natural');
  expect(invalid.lower.style).toBe('natural');
});

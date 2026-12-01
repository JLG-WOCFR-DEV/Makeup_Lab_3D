import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, expect, it, vi } from 'vitest';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { buildEyelashFibres, EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import {
  DEFAULT_EYELASH_ROW,
  eyelashSettings,
  type EyelashRow,
  type EyelashRowSettings,
} from '../apps/web-studio/src/eyelash-styles';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { preferredEyelashes, rememberEyelashes } from '../apps/web-studio/src/render-preferences';
import { sameBits } from './same-bits';

afterEach(() => vi.unstubAllGlobals());
it('relit les valeurs communes, puis mémorise les deux rangées sans toucher au look', () => {
  const key = 'makeup-lab.eyelashes.v1';
  const legacy = { style: 'cat-eye', length: 1.2, thickness: 0.8, density: 1.4, curl: 1.65 } as const;
  const values = new Map([
    [key, JSON.stringify(legacy)],
    ['legacy-look', 'preserved'],
  ]);
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => values.set(name, value),
  });
  const settings = eyelashSettings(preferredEyelashes());
  const row = { length: 1.2, thickness: 0.8, density: 1.4, curl: 1.65 };
  expect(settings).toEqual({
    upper: { style: 'cat-eye', color: 'native', colorIntensity: 1, ...row },
    lower: { style: 'natural', color: 'native', colorIntensity: 1, ...row },
  });
  expect(values.get(key)).toBe(JSON.stringify(legacy));
  settings.lower = {
    style: 'short',
    color: 'native',
    colorIntensity: 1,
    length: 0.6,
    thickness: 0.7,
    density: 0.5,
    curl: 0,
  };
  rememberEyelashes(settings);
  expect(preferredEyelashes()).toEqual(settings);
  expect(values.get('legacy-look')).toBe('preserved');
  expect(eyelashSettings({ length: 1.2 }).upper.curl).toBe(1);
  const corrupt = eyelashSettings({ upper: { length: NaN, thickness: 8, density: -0.5, curl: Infinity } });
  expect(corrupt.upper).toEqual({
    style: 'natural',
    color: 'native',
    colorIntensity: 1,
    length: 1,
    thickness: 1.6,
    density: 0.5,
    curl: 1,
  });
  expect(corrupt.lower).toEqual({ style: 'natural', color: 'native', colorIntensity: 1, ...DEFAULT_EYELASH_ROW });
});

// Signature complète de chaque tube : l'autre rangée reste exacte même si la densité décale ses indices.
function strands(geometry: THREE.BufferGeometry) {
  const stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides;
  const p = geometry.getAttribute('position');
  return Array.from({ length: p.count / stride }, (_, strand) => {
    const start = strand * stride,
      hash = createHash('sha256');
    for (const name of ['position', 'normal', 'uv', 'lashAtlasUV', 'makeupUV']) {
      const attr = geometry.getAttribute(name),
        array = attr.array as Float32Array;
      hash.update(
        new Uint8Array(array.buffer, array.byteOffset + start * attr.itemSize * 4, stride * attr.itemSize * 4),
      );
    }
    return { hash: hash.digest('hex'), row: geometry.userData.eyelashRows[strand] ? 'upper' : 'lower' };
  });
}

it.each(METAHUMAN_FACES)('$id : chacun des huit réglages conserve exactement la rangée opposée', async ({ id }) => {
  const directory = `apps/web-studio/public/assets/avatars/${id}/`;
  const meta = JSON.parse(readFileSync(directory + 'eyelashes.json', 'utf8'));
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(readFileSync(directory + meta.geometry.file)).buffer,
    '',
  );
  scene.updateMatrixWorld(true);
  let mesh!: THREE.Mesh;
  scene.traverse(object => {
    if (object instanceof THREE.Mesh) mesh = object;
  });
  bindLashMakeupUV(mesh);
  const base = buildEyelashFibres(mesh),
    originals = strands(base),
    failures: string[] = [];
  const edits: EyelashRowSettings = { length: 1.5, thickness: 1.6, density: 1.8, curl: 0 };
  for (const row of ['upper', 'lower'] as EyelashRow[])
    for (const key of Object.keys(edits) as (keyof EyelashRowSettings)[]) {
      const geometry = buildEyelashFibres(mesh, undefined, { style: 'natural', [row]: { [key]: edits[key] } });
      const hashes = new Set(
        strands(geometry)
          .filter(strand => strand.row !== row)
          .map(strand => strand.hash),
      );
      const editedHashes = new Set(
        strands(geometry)
          .filter(strand => strand.row === row)
          .map(strand => strand.hash),
      );
      const opposite = row === 'upper' ? 'lower' : 'upper';
      if (!originals.filter(strand => strand.row === opposite).every(strand => hashes.has(strand.hash)))
        failures.push(`${row}.${key}: autre rangée modifiée`);
      if (geometry.userData.eyelashes[opposite] !== base.userData.eyelashes[opposite])
        failures.push(`${row}.${key}: quantité opposée modifiée`);
      if (key === 'density') {
        if (geometry.userData.eyelashes[row] <= base.userData.eyelashes[row])
          failures.push(`${row}.${key}: densité inactive`);
      } else {
        if (originals.filter(strand => strand.row === row).every(strand => editedHashes.has(strand.hash)))
          failures.push(`${row}.${key}: réglage inactif`);
        if (!sameBits(base.getAttribute('makeupUV').array, geometry.getAttribute('makeupUV').array))
          failures.push(`${row}.${key}: UV modifiés`);
      }
      geometry.dispose();
    }
  expect(failures).toEqual([]);
  base.dispose();
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});

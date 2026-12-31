import { readFile } from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareHairCoverage } from '../apps/web-studio/src/hair-antialias';
import {
  HAIR_ROOTS,
  HAIR_TINTS_V13,
  hairColorAbsorption,
  hairColorForTint,
  hairColorSettings,
  hairRootAbsorption,
} from '../apps/web-studio/src/hair-color';
import { inheritHairLocks, prepareHairLocks } from '../apps/web-studio/src/hair-locks';
import {
  decodeRootDistance,
  hairRootDistances,
  inheritHairRoots,
  prepareHairRoots,
} from '../apps/web-studio/src/hair-roots';
import { HEAD_CENTRE, scalpGap } from '../apps/web-studio/src/hair-motion';
import { simpleDialConfig } from '../apps/web-studio/src/render-detail';
import { preferredHairColor, rememberHairColor } from '../apps/web-studio/src/render-preferences';

/** Reprise d’un Mac très chargé (PATIENT, vitest.config.ts) : seul le délai change, jamais les seuils. */
const LIMIT = process.env.PATIENT ? 180_000 : 30_000;

afterEach(() => vi.unstubAllGlobals());

/** Carte verticale de `rows` rangées qui part du sommet du crâne, `lift` au-dessus de la peau. */
function card(rows: number, step: number, lift: number, flip = false) {
  const top = new THREE.Vector3(0, HEAD_CENTRE.y + 0.2, HEAD_CENTRE.z),
    start = top.y - scalpGap(top) + lift,
    positions: number[] = [],
    uvs: number[] = [],
    index: number[] = [];
  for (let r = 0; r < rows; r++)
    for (const x of [-0.004, 0.004]) {
      positions.push(x, start + r * step, HEAD_CENTRE.z);
      uvs.push(x < 0 ? 0 : 1, flip ? 1 - r / (rows - 1) : r / (rows - 1));
    }
  for (let r = 0; r < rows - 1; r++) {
    const a = r * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  prepareHairCoverage(geometry);
  const mesh = new THREE.Mesh(geometry);
  mesh.updateMatrixWorld(true);
  return mesh;
}

describe('hair-root-v1', () => {
  it('mesure la distance le long de la carte, depuis son écart au crâne', () => {
    const distances = hairRootDistances(card(8, 0.015, 0.003));
    for (let r = 0; r < 8; r++)
      for (const k of [0, 1]) expect(distances[r * 2 + k]!, `rangée ${r}`).toBeCloseTo(0.003 + r * 0.015, 3);
    // Une couche qui commence à 60 mm du crâne ne montre pas de fausse racine.
    expect(Math.min(...hairRootDistances(card(4, 0.015, 0.06)))).toBeGreaterThan(0.059);
  });
  it('retrouve la racine des fragments dont le sens est inversé', () => {
    const mesh = card(6, 0.015, 0.002, true);
    expect(hairRootDistances(mesh)[0]!).toBeGreaterThan(0.07);
    expect(hairRootDistances(mesh, true)[0]!).toBeCloseTo(0.002 * HAIR_ROOTS.fragmentPath, 3);
  });
  it('n’écrit que le canal libre des mèches et le transmet aux fibres au point exact de la carte', () => {
    const mesh = card(8, 0.015, 0.003);
    prepareHairLocks(mesh);
    const lock = mesh.geometry.getAttribute('hairLock').array as Int8Array,
      before = lock.slice();
    prepareHairRoots(mesh);
    let others = 0;
    lock.forEach((value, i) => (others += i % 4 !== 3 && value !== before[i] ? 1 : 0));
    expect(others).toBe(0);
    const step = HAIR_ROOTS.range / 254;
    for (let r = 0; r < 8; r++)
      expect(Math.abs(decodeRootDistance(lock[r * 8 + 3]!) - (0.003 + r * 0.015))).toBeLessThan(step);
    const fibres = new THREE.BufferGeometry();
    fibres.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6 * 3), 3));
    const binding = {
      indices: new Uint32Array([0, 1, 2, 4, 5, 6]),
      weights: new Float32Array([0.5, 0, 0.5, 0.5, 0.5, 0]),
    };
    inheritHairLocks(fibres, mesh.geometry, binding.indices, 3);
    inheritHairRoots(fibres, mesh.geometry, binding, 3);
    const w = (i: number) => decodeRootDistance((fibres.getAttribute('hairLock').array as Int8Array)[i * 4 + 3]!);
    expect(w(0)).toBeCloseTo(0.003 + 0.0075, 2);
    expect(w(3)).toBeCloseTo(0.003 + 0.03, 2);
    expect(w(0)).toBe(w(2));
  });
  it('reste désactivé par défaut, y compris pour une préférence enregistrée avant ce réglage', () => {
    const old = { tint: 'blond', melanin: 0.2, redness: 0.4, dye: '#aa3366', dyeAmount: 0.5 } as const,
      settings = hairColorSettings(old);
    expect(settings).toMatchObject({ ...old, rootLength: 0, rootTint: 'brown', rootFade: 20 });
    expect(hairColorSettings({ rootLength: 900, rootFade: 0, rootTint: 'vert' as never })).toMatchObject({
      rootLength: HAIR_ROOTS.length.max,
      rootFade: HAIR_ROOTS.fade.min,
      rootTint: 'brown',
    });
    expect(hairColorSettings({ rootLength: NaN }).rootLength).toBe(0);
  });
  it('garde les racines au changement de teinte, sans les colorer, et les mémorise', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    const blond = hairColorSettings(
        { rootTint: 'chestnut', rootLength: 35, rootFade: 12, dye: '#ff00aa', dyeAmount: 1 },
        'blond',
      ),
      platinum = hairColorForTint(blond, 'platinum');
    expect(platinum).toMatchObject({ tint: 'platinum', rootTint: 'chestnut', rootLength: 35, rootFade: 12 });
    const natural = hairColorAbsorption(hairColorSettings(null, 'chestnut'));
    expect(hairRootAbsorption(platinum)).toEqual({ eumelanin: natural.eumelanin, pheomelanin: natural.pheomelanin });
    rememberHairColor(platinum);
    expect(preferredHairColor('platinum')).toEqual(platinum);
    expect(hairColorSettings(null, 'platinum').rootLength).toBe(0);
    expect(Object.keys(HAIR_TINTS_V13)).toContain(platinum.rootTint);
  });
  it('montre longueur et couleur en mode Simple, le fondu en mode Avancé', () => {
    const { Cheveux } = simpleDialConfig({
      Cheveux: { 'Racines · longueur en mm': [0], 'Racines · couleur': [0], 'Racines · fondu en mm': [0] },
    });
    expect(Object.keys(Cheveux)).toEqual(['Racines · longueur en mm', 'Racines · couleur']);
  });
  it('couvre le crâne de chaque coupe installée, sans fausse racine loin de la tête', { timeout: LIMIT }, async () => {
    const root = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair/',
      manifest = JSON.parse(await readFile(root + 'manifest.json', 'utf8')) as {
        styles: Record<string, { geometry: string }>;
      },
      point = new THREE.Vector3(),
      timings: string[] = [];
    for (const [style, { geometry }] of Object.entries(manifest.styles)) {
      const bytes = await readFile(root + geometry),
        { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
      scene.updateMatrixWorld(true);
      let near = 0,
        far = 0,
        vertices = 0,
        elapsed = 0;
      scene.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        const started = performance.now(),
          distances = hairRootDistances(mesh, style === 'long-messy');
        elapsed += performance.now() - started;
        const position = mesh.geometry.getAttribute('position');
        distances.forEach((distance, i) => {
          if (!Number.isFinite(distance) || distance < 0) throw new Error(`${style} : distance invalide`);
          point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          vertices++;
          if (distance < 0.03) near++;
          // Un point à 30 mm de sa racine le long du cheveu ne peut pas être à plus de 30 mm de la peau.
          const gap = scalpGap(point);
          if (distance < 0.03 && gap !== Infinity && gap > 0.031) far++;
        });
      });
      expect(near / vertices, style).toBeGreaterThan(0.05);
      expect(far, style).toBe(0);
      timings.push(
        `${style} ${vertices} sommets, ${elapsed.toFixed(0)} ms, racine 30 mm ${((100 * near) / vertices).toFixed(0)} %, loin ${far}`,
      );
    }
    if (process.env.ROOT_TIMINGS) console.log(timings.join('\n'));
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  EAR_LIGHT,
  earSkin,
  fitSkull,
  localThickness,
  measureEars,
  passedThrough,
  pastSkull,
} from '../apps/web-studio/src/ear-light';
import { preferredEarLight, rememberEarLight } from '../apps/web-studio/src/render-preferences';
import { SkinNodeMaterial } from '../apps/web-studio/src/skin-shading';
import { weldSkin } from '../apps/web-studio/src/skin-translucency';
import { STORAGE_KEYS } from '../apps/web-studio/src/storage-keys';

const thicknessOf = (geometry: THREE.BufferGeometry) => {
  const { points, directions } = weldSkin(geometry, new THREE.Matrix4()),
    flat = (list: THREE.Vector3[]) => Float64Array.from(list.flatMap(v => v.toArray()));
  return {
    points,
    values: localThickness(
      { points: flat(points), normals: flat(directions) },
      points.map((_, i) => i),
    ),
  };
};
const median = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1]!;

describe('ear-light-v1', () => {
  it('garde ses constantes : les modifier exige un nouveau modèle', () => {
    expect(EAR_LIGHT).toEqual({
      model: 'ear-light-v1',
      reference: 2.5,
      least: 2,
      length: [2.6, 0.9, 0.6],
      trust: [10, 14],
      sameSide: 0.5,
      skull: [0.9, 1.04],
    });
  });
  it('mesure le diamètre d’une boule et l’épaisseur d’une plaque', () => {
    for (const value of thicknessOf(new THREE.SphereGeometry(3, 32, 24)).values) expect(value).toBeCloseTo(6, 3);
    const { points, values } = thicknessOf(new THREE.BoxGeometry(30, 4, 30, 30, 4, 30));
    // Loin du bord, seule l'autre face limite la boule.
    points.forEach((p, i) => {
      if (Math.abs(p.x) < 10 && Math.abs(p.z) < 10) expect(values[i]).toBeCloseTo(4, 5);
    });
  });
  it('laisse passer autant qu’avant à l’épaisseur de référence, puis de moins en moins et de plus en plus rouge', () => {
    expect(passedThrough(EAR_LIGHT.reference)).toEqual([1, 1, 1]);
    expect(passedThrough(0.5)).toEqual(passedThrough(EAR_LIGHT.least));
    for (const [thin, thick] of [
      [2.5, 3.5],
      [3.5, 6],
      [6, 10],
    ] as const) {
      const a = passedThrough(thin),
        b = passedThrough(thick);
      a.forEach((v, c) => expect(b[c]).toBeLessThan(v));
      expect(b[1]! / b[0]!).toBeLessThan(a[1]! / a[0]!);
    }
  });
  it('trouve sur un vrai visage un haut d’oreille fin, un lobe épais et le crâne entre une oreille et l’autre côté', async () => {
    const directory = 'apps/web-studio/public/assets/avatars/makeup-neutral/',
      manifest = JSON.parse(readFileSync(directory + 'manifest.json', 'utf8')),
      { scene } = await new GLTFLoader().parseAsync(
        new Uint8Array(readFileSync(directory + manifest.geometry)).buffer,
        '',
      );
    scene.updateMatrixWorld(true);
    let mesh!: THREE.Mesh;
    scene.traverse(object => {
      const one = object as THREE.Mesh;
      if (one.isMesh && (one.material as THREE.Material).userData.makeupSurface === 'skin') mesh = one;
    });
    const millimetres = new THREE.Matrix4().makeScale(1000, 1000, 1000).multiply(mesh.matrixWorld),
      skin = earSkin(mesh.geometry, millimetres),
      measured = measureEars(skin),
      skull = fitSkull(mesh.geometry, millimetres, skin, measured);
    expect(measured.ears).toHaveLength(2);
    // Les doubles des coutures UV partagent leur mesure ; loin des oreilles, aucune.
    expect(skin.groups).toHaveLength(mesh.geometry.getAttribute('position').count);
    expect(skin.groups.filter(group => group < 0).length).toBeGreaterThan(skin.groups.length * 0.75);
    for (const [k, ear] of measured.ears.entries()) {
      const at = (i: number) => [0, 1, 2].map(c => skin.points[i * 3 + c]!),
        low = at(skin.lobes[k]!)[1]!,
        zone = (from: number, to: number) =>
          median(ear.filter(i => at(i)[1]! - low >= from && at(i)[1]! - low < to).map(i => measured.thickness[i]!));
      expect(zone(42, 60)).toBeLessThan(4.5);
      expect(zone(-10, 4)).toBeGreaterThan(5.5);
      const outer = ear.reduce((a, b) => (Math.abs(at(b)[0]!) > Math.abs(at(a)[0]!) ? b : a)),
        side = Math.sign(at(outer)[0]!);
      expect(pastSkull(skull, at(outer), [side, 0, 0])).toBe(1);
      expect(pastSkull(skull, at(outer), [-side, 0, 0])).toBe(0);
      expect(pastSkull(skull, at(outer), [0, 0, 1])).toBe(1);
    }
  });
  it('se commute sur le matériau sans rien laisser derrière', () => {
    const material = new SkinNodeMaterial(),
      through = {} as NonNullable<SkinNodeMaterial['skinThrough']>;
    expect(material.setThrough(null)).toBe(false);
    expect(material.setThrough(through)).toBe(true);
    expect(material.setThrough(through)).toBe(false);
    expect(material.setThrough(null)).toBe(true);
    expect(material.skinThrough).toBeNull();
  });
  it('reste éteint par défaut et garde le choix', () => {
    expect(STORAGE_KEYS['makeup-lab.ear-light.v1']).toEqual({ owner: 'render-preferences.ts', kind: 'preference' });
    const kept = new Map<string, string>(),
      before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => kept.set(key, value),
        removeItem: (key: string) => kept.delete(key),
      },
    });
    try {
      expect(preferredEarLight()).toBe('off');
      rememberEarLight('ear-light-v1');
      expect(preferredEarLight()).toBe('ear-light-v1');
    } finally {
      if (before) Object.defineProperty(globalThis, 'localStorage', before);
      else delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });
});

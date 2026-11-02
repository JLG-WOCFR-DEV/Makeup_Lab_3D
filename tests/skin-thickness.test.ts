import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { landmarkUV, parseCanonicalOBJ } from '../packages/face-canonical/src/model';
import { METAHUMAN_FACES } from '../apps/web-studio/src/metahuman-faces';
import { SKIN_THICKNESS, SKIN_TRANSMISSION, decodeSkinThickness, parseSkinThickness, type SkinThicknessMetadata } from '../apps/web-studio/src/skin-thickness';

const root = 'apps/web-studio/public/assets/avatars/';
const meta = (patch: Partial<SkinThicknessMetadata> = {}): SkinThicknessMetadata => ({ model: 'skin-thickness-v1', geometrySha256: 'abc', vertices: 3,
  file: 'skin-thickness.0123456789ab.bin', sha256: 'f', encoding: 'uint8', unit: 'mm', step: .1, max: 25.5, ...patch });

it('refuse une épaisseur calculée pour un autre GLB, tronquée ou mal nommée', () => {
  expect(parseSkinThickness(meta(), 'abc', 3).vertices).toBe(3);
  expect(() => parseSkinThickness(meta(), 'other', 3)).toThrow();
  expect(() => parseSkinThickness(meta(), 'abc', 4)).toThrow();
  expect(() => parseSkinThickness(meta({ file: '../x.bin' }), 'abc', 3)).toThrow();
  expect(() => parseSkinThickness(meta({ step: .2 }), 'abc', 3)).toThrow();
  expect([...decodeSkinThickness(new Uint8Array([0, 35, 255]), meta())]).toEqual([0, 3.5, 25.5].map(v => Math.fround(v)));
  expect(() => decodeSkinThickness(new Uint8Array(2), meta())).toThrow();
  // Red crosses tissue furthest, blue the least.
  const [r, g, b] = SKIN_THICKNESS.meanFreePathMm;
  expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b);
});

it('accompagne chaque visage d’une épaisseur cohérente avec son GLB', () => {
  for (const { id } of METAHUMAN_FACES) {
    const manifest = JSON.parse(readFileSync(`${root}${id}/manifest.json`, 'utf8'));
    const value = JSON.parse(readFileSync(`${root}${id}/skin-thickness.json`, 'utf8'));
    const bytes = readFileSync(`${root}${id}/${value.file}`);
    const parsed = parseSkinThickness(value, manifest.sha256, value.vertices);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(parsed.sha256);
    expect(bytes.length).toBe(parsed.vertices);
  }
});

it('rend les oreilles et les ailes du nez minces, pas les paupières, les lèvres ni les joues', async () => {
  const directory = `${root}makeup-neutral/`;
  const manifest = JSON.parse(readFileSync(directory + 'manifest.json', 'utf8')), value = JSON.parse(readFileSync(directory + 'skin-thickness.json', 'utf8'));
  const thickness = decodeSkinThickness(readFileSync(directory + value.file), value);
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(readFileSync(directory + manifest.geometry)).buffer, '');
  scene.updateMatrixWorld(true);
  let skin: THREE.Mesh | null = null;
  scene.traverse(object => { const mesh = object as THREE.Mesh; if (mesh.isMesh && (mesh.material as THREE.Material).userData.makeupSurface === 'skin') skin = mesh; });
  const geometry = skin!.geometry, uv1 = geometry.getAttribute('uv1'), position = geometry.getAttribute('position');
  expect(thickness.length).toBe(position.count);
  const face = parseCanonicalOBJ(readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'));
  /** Median thickness of the mapped vertices within `radius` (canonical UV) of a landmark; the GLB stores glTF V. */
  const near = (id: number, radius = .012) => {
    const { u, v } = landmarkUV(face, id), list: number[] = [];
    for (let i = 0; i < uv1.count; i++) if (Math.hypot(uv1.getX(i) - u, 1 - uv1.getY(i) - v) < radius) list.push(thickness[i]!);
    expect(list.length).toBeGreaterThan(0);
    return list.sort((a, b) => a - b)[list.length >> 1]!;
  };
  // Upper eyelids (159, 386): backed by the eyeball. Lips (0, 17), cheeks (117, 346).
  for (const id of [159, 386, 0, 17, 117, 346]) expect(near(id)).toBeGreaterThan(8);
  // Nasal alae (115, 344): about five millimetres.
  for (const id of [115, 344]) expect(near(id, .008)).toBeLessThan(7);
  // Ears lie outside the canonical mapping: beside the head at eye height (MakeupNeutral, metres).
  let ear = 0, lateral = 0;
  const point = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(skin!.matrixWorld);
    if (point.y < 1.57 || point.y > 1.64 || Math.abs(point.x) < .065 || point.z > .03) continue;
    lateral++; if (thickness[i]! < 6) ear++;
  }
  expect(ear / lateral).toBeGreaterThan(.2);
});

it('sépare les surfaces de cavité (< 1 mm) des parties minces réelles (≥ 2 mm) sur chaque visage', () => {
  // skin-transmission-v1 fades its slab between these bounds: almost no vertex may fall inside.
  const [from, to] = SKIN_TRANSMISSION.thinFadeMm;
  for (const { id } of METAHUMAN_FACES) {
    const value = JSON.parse(readFileSync(`${root}${id}/skin-thickness.json`, 'utf8'));
    const thickness = decodeSkinThickness(readFileSync(`${root}${id}/${value.file}`), value);
    let cavity = 0, between = 0, thin = 0;
    for (const t of thickness) { if (t < from) cavity++; else if (t < to) between++; else if (t <= 7) thin++; }
    expect(cavity).toBeGreaterThan(300);
    expect(thin).toBeGreaterThan(1000);
    expect(between / thickness.length).toBeLessThan(.002);
  }
});

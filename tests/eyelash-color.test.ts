import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, expect, it, vi } from 'vitest';
import {
  EYELASH_COLORS,
  eyelashColor,
  eyelashColorUniforms,
  setEyelashColors,
} from '../apps/web-studio/src/eyelash-color';
import { eyelashGeometryKey, eyelashSettings, eyelashSettingsKey } from '../apps/web-studio/src/eyelash-styles';
import { preferredEyelashes, rememberEyelashes } from '../apps/web-studio/src/render-preferences';
import { EyelashController } from '../apps/web-studio/src/eyelash-controller';
import { buildEyelashFibres, rememberEyelashSource, EYELASH_FIBRES } from '../apps/web-studio/src/eyelash-fibres';
import { bindLashMakeupUV } from '../apps/web-studio/src/eyelashes';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';

afterEach(() => vi.unstubAllGlobals());
it('borne et mémorise les intensités séparées, sans changer les clés de géométrie', () => {
  const values = new Map([['makeup-lab.eyelashes.v1', '{"upper":{"color":"#274fa4"},"lower":{"color":"#79533b"}}']]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  const old = eyelashSettings(preferredEyelashes());
  expect(old.upper.colorIntensity).toBe(1);
  expect(old.lower.colorIntensity).toBe(1);
  const next = eyelashSettings({
    ...old,
    upper: { ...old.upper, colorIntensity: 0.25 },
    lower: { ...old.lower, colorIntensity: 0.7 },
  });
  rememberEyelashes(next);
  expect(preferredEyelashes()).toEqual(next);
  expect(eyelashGeometryKey(next)).toBe(eyelashGeometryKey(old));
  expect(eyelashSettingsKey(next)).not.toBe(eyelashSettingsKey(old));
  expect(eyelashSettings({ upper: { colorIntensity: -2 }, lower: { colorIntensity: 8 } }).upper.colorIntensity).toBe(0);
  expect(eyelashSettings({ lower: { colorIntensity: 8 } }).lower.colorIntensity).toBe(1);
  expect(
    eyelashSettings({ upper: { colorIntensity: NaN }, lower: { colorIntensity: Infinity } }).upper.colorIntensity,
  ).toBe(1);
  const mesh = new THREE.Mesh();
  setEyelashColors(mesh, next);
  const state = eyelashColorUniforms(mesh),
    lower = state.lower.value.clone(),
    rgb = state.upper.value.toArray().slice(0, 3);
  expect(state.upper.value.w).toBe(0.25);
  expect(state.lower.value.w).toBe(0.7);
  setEyelashColors(mesh, { ...next, upper: { ...next.upper, colorIntensity: 0 } });
  expect(state.upper.value.w).toBe(0);
  expect(state.upper.value.toArray().slice(0, 3)).toEqual(rgb);
  expect(state.lower.value.equals(lower)).toBe(true);
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});
it('migre sans réécrire, valide et conserve les deux couleurs indépendantes', () => {
  const key = 'makeup-lab.eyelashes.v1',
    old = { upper: { style: 'volume', length: 1.2 }, lower: { style: 'short', length: 0.8 } };
  const values = new Map([
    [key, JSON.stringify(old)],
    ['legacy-look', 'preserved'],
  ]);
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => values.set(name, value),
  });
  const settings = eyelashSettings(preferredEyelashes());
  expect(settings.upper.color).toBe('native');
  expect(settings.lower.color).toBe('native');
  expect(values.get(key)).toBe(JSON.stringify(old));
  const next = eyelashSettings({
    ...settings,
    upper: { ...settings.upper, color: '#274FA4' },
    lower: { ...settings.lower, color: '#79533b' },
  });
  rememberEyelashes(next);
  expect(preferredEyelashes()).toEqual(next);
  expect(values.get('legacy-look')).toBe('preserved');
  expect(eyelashGeometryKey(settings)).toBe(eyelashGeometryKey(next));
  expect(eyelashSettingsKey(settings)).not.toBe(eyelashSettingsKey(next));
  expect(next.upper.color).toBe('#274fa4');
  for (const invalid of [null, 42, '#xyzxyz', 'url(x)', '#12345600', {}, 'red'])
    expect(eyelashColor(invalid)).toBe('native');
});

it('isole les uniformes par maillage, convertit sRGB en linéaire et restitue le natif', () => {
  const a = new THREE.Mesh(),
    b = new THREE.Mesh();
  for (const { value } of EYELASH_COLORS) {
    const settings = eyelashSettings({ upper: { color: value }, lower: { color: '#79533b' } });
    setEyelashColors(a, settings);
    const state = eyelashColorUniforms(a),
      expected = new THREE.Color(value === 'native' ? '#000000' : value);
    expect(state.upper.value.x).toBe(expected.r);
    expect(state.upper.value.w).toBe(value === 'native' ? 0 : 1);
    expect(state.lower.value.w).toBe(1);
  }
  setEyelashColors(b, eyelashSettings({ lower: { color: '#ffffff' } }));
  expect(eyelashColorUniforms(b)).not.toBe(eyelashColorUniforms(a));
  expect(eyelashColorUniforms(a).lower.value.x).not.toBe(1);
  setEyelashColors(a, eyelashSettings());
  expect(eyelashColorUniforms(a).upper.value.w).toBe(0);
  expect(eyelashColorUniforms(a).lower.value.w).toBe(0);
  a.geometry.dispose();
  (a.material as THREE.Material).dispose();
  b.geometry.dispose();
  (b.material as THREE.Material).dispose();
});

it('la couleur conserve la géométrie vivante et suit une reconstruction de style', async () => {
  const dir = 'apps/web-studio/public/assets/avatars/makeup-neutral/',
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
  rememberEyelashSource(mesh);
  mesh.geometry = buildEyelashFibres(mesh);
  const geometry = mesh.geometry,
    positions = geometry.getAttribute('position').array;
  const face = parseCanonicalOBJ(
    readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const controller = new EyelashController(scene, face, () => {
    throw new Error('La couleur ne doit pas reconstruire la morphologie.');
  });
  controller.onGeometry = vi.fn();
  const next = eyelashSettings({ upper: { color: '#274fa4' }, lower: { color: '#79533b' } });
  controller.setSettings(next);
  expect(mesh.geometry).toBe(geometry);
  expect(mesh.geometry.getAttribute('position').array).toBe(positions);
  expect(controller.onGeometry).not.toHaveBeenCalled();
  controller.setSettings({
    ...next,
    upper: { ...next.upper, colorIntensity: 0.3 },
    lower: { ...next.lower, colorIntensity: 0.8 },
  });
  expect(mesh.geometry).toBe(geometry);
  expect(controller.onGeometry).not.toHaveBeenCalled();
  expect(eyelashColorUniforms(mesh).upper.value.w).toBe(0.3);
  expect(eyelashColorUniforms(mesh).lower.value.w).toBe(0.8);
  const rows = geometry.getAttribute('lashRow'),
    stride = (EYELASH_FIBRES.sections + 1) * EYELASH_FIBRES.sides;
  let errors = 0;
  for (let i = 0; i < rows.count; i++)
    if (rows.getX(i) !== geometry.userData.eyelashRows[Math.floor(i / stride)]) errors++;
  expect(errors).toBe(0);
  controller.setSettings({ ...next, upper: { ...next.upper, style: 'volume' } });
  expect(mesh.geometry).not.toBe(geometry);
  expect(controller.onGeometry).toHaveBeenCalledOnce();
  expect(mesh.geometry.userData.eyelashes.settings.lower.color).toBe('#79533b');
  expect(eyelashColorUniforms(mesh).upper.value.w).toBe(1);
  controller.dispose();
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
});

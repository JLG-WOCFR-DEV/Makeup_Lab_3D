import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { AvatarSurface } from '../apps/web-studio/src/avatar-surface';
import {
  AvatarHair,
  HAIR_STYLES,
  HairLibrary,
  isHairStyle,
  type CardStyle,
  type HairManifest,
} from '../apps/web-studio/src/avatar-hair';
import { parseCanonicalOBJ } from '../packages/face-canonical/src/model';

const manifest = {
  version: 1,
  model: 'epic-hair-cards-v1',
  atlasLayout: 'compact',
  textureColorSpace: 'linear',
  uvConvention: 'gltf-flipY-false',
  styles: Object.fromEntries(
    HAIR_STYLES.filter(style => style.id !== 'none').map(style => [style.id, { geometry: `${style.id}.glb` }]),
  ),
} as unknown as HairManifest;

function fakeHair(style: CardStyle) {
  const geometry = new THREE.PlaneGeometry(0.02, 0.08, 1, 4);
  geometry.translate(0, 1.7, 0.1);
  geometry.computeTangents();
  const hair = new AvatarHair(
    style,
    new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()),
    new THREE.Texture(),
    new THREE.Texture(),
    { width: 1, height: 1, red: new Uint8Array([255]) },
    10,
  );
  const fake = Object.assign(hair, { disposed: false }),
    dispose = hair.dispose.bind(hair);
  fake.dispose = () => {
    fake.disposed = true;
    dispose();
  };
  return fake;
}
type FakeHair = ReturnType<typeof fakeHair>;

/** Loads resolve when the test says so, in any order. */
function deferredLoader() {
  const jobs: { style: CardStyle; resolve: (hair: FakeHair) => void; reject: (error: Error) => void }[] = [];
  const made: FakeHair[] = [];
  const loader = (style: CardStyle) =>
    new Promise<AvatarHair>((resolve, reject) => jobs.push({ style, resolve, reject }));
  const finish = async (style: CardStyle) => {
    const job = jobs.splice(
      jobs.findIndex(entry => entry.style === style),
      1,
    )[0]!;
    const hair = fakeHair(style);
    made.push(hair);
    job.resolve(hair);
    await new Promise(resolve => setTimeout(resolve, 0));
    return hair;
  };
  return { jobs, made, loader, finish };
}

function metahuman(library: HairLibrary) {
  const skin = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshPhysicalNodeMaterial());
  skin.geometry.setAttribute('uv1', skin.geometry.getAttribute('uv').clone());
  const root = new THREE.Group();
  root.add(skin);
  const face = parseCanonicalOBJ(
    readFileSync('apps/web-studio/public/assets/canonical/canonical_face_model.obj', 'utf8'),
  );
  const surface = new AvatarSurface('metahuman', root, skin, face, 100, [], library);
  // Ce fichier teste le chargement : l'adaptation au crâne exige une vraie peau, couverte par avatar-surface.test.ts.
  vi.spyOn(surface as unknown as { updateHairShape(): void }, 'updateHairShape').mockImplementation(() => {});
  return surface;
}

it('garde les anciennes préférences et propose au moins douze nouvelles coupes', () => {
  for (const legacy of ['bob', 'waves', 'bun', 'none']) expect(isHairStyle(legacy)).toBe(true);
  expect(isHairStyle('mohawk')).toBe(false);
  expect(HAIR_STYLES.length - 4).toBeGreaterThanOrEqual(12);
  expect(new Set(HAIR_STYLES.map(style => style.id)).size).toBe(HAIR_STYLES.length);
});

it('charge à la demande, une seule fois par coupe, dans un cache LRU borné', async () => {
  const { jobs, made, loader, finish } = deferredLoader();
  const library = new HairLibrary(manifest, 2, loader);
  const first = library.load('pixie'),
    again = library.load('pixie');
  expect(jobs).toHaveLength(1);
  await finish('pixie');
  expect(await first).toBe(await again);
  for (const style of ['coils', 'bob'] as const) {
    void library.load(style);
    await finish(style);
  }
  expect(library.cached).toEqual(['pixie', 'coils', 'bob']);
  library.get('pixie');
  library.trim('bob');
  // The least recently used style goes, never the visible one.
  expect(library.cached).toEqual(['bob', 'pixie']);
  expect(made.find(hair => hair.style === 'coils')!.disposed).toBe(true);
  expect(library.bytes).toBe(20);
  await expect(library.load('none' as CardStyle)).rejects.toThrow();
  library.dispose();
  expect(made.every(hair => hair.disposed)).toBe(true);
});

it('garde la coiffure visible pendant un chargement et n’affiche que la dernière demande', async () => {
  const { jobs, made, loader, finish } = deferredLoader();
  const library = new HairLibrary(manifest, 3, loader);
  const surface = metahuman(library);
  let notified = 0;
  surface.onHairChange = () => notified++;
  const shown = surface.setHair('bob');
  await finish('bob');
  await shown;
  expect(surface.hairError).toBeNull();
  expect(surface.hairStyle).toBe('bob');
  expect(surface.hairLoading).toBe(false);
  expect(notified).toBe(1);
  const hairRoots = () =>
    surface.root.children.filter(child => child.name.startsWith('MakeupNeutral_hair_')).map(child => child.name);

  // Three quick requests: the first loads, the second is skipped, the last is shown.
  const settled = surface.setHair('long-straight');
  void surface.setHair('pixie');
  void surface.setHair('long-afro');
  expect(surface.hairLoading).toBe(true);
  expect(hairRoots()).toEqual(['MakeupNeutral_hair_bob']);
  await finish('long-straight');
  expect(hairRoots()).toEqual(['MakeupNeutral_hair_bob']);
  expect(jobs.map(job => job.style)).toEqual(['long-afro']);
  await finish('long-afro');
  await settled;
  expect(hairRoots()).toEqual(['MakeupNeutral_hair_long-afro']);
  expect(surface.hairLoading).toBe(false);

  // A cached style is immediate; "none" hides without loading.
  await surface.setHair('bob');
  expect(hairRoots()).toEqual(['MakeupNeutral_hair_bob']);
  await surface.setHair('none');
  expect(hairRoots()).toEqual([]);
  expect(surface.hairTriangles).toBe(0);

  // A failure is reported and leaves the previous choice on screen.
  await surface.setHair('bob');
  const failed = surface.setHair('coils');
  jobs.find(job => job.style === 'coils')!.reject(new Error('réseau'));
  await failed;
  expect(surface.hairError).toBe('réseau');
  expect(surface.hairStyle).toBe('bob');

  // Released with the avatar, including a load that ends afterwards.
  void surface.setHair('ponytail');
  surface.dispose();
  const late = await finish('ponytail');
  expect(late.disposed).toBe(true);
  expect(made.every(hair => hair.disposed)).toBe(true);
});

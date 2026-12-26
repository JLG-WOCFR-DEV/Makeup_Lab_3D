import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three/webgpu';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppearanceArrival } from '../apps/web-studio/src/appearance-arrival';
import { AvatarHair } from '../apps/web-studio/src/avatar-hair';
import { BrowController } from '../apps/web-studio/src/brow-controller';
import type { AvatarBrows } from '../apps/web-studio/src/brows';
import { FaceMotionRig } from '../apps/web-studio/src/face-motion-rig';
import type { FaceShape } from '../apps/web-studio/src/face-shape';
import { HairPicker } from '../apps/web-studio/src/hair-picking';
import { arrivingParts } from '../apps/web-studio/src/StartupProgress';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';
import { sameBits } from './same-bits';

afterEach(() => vi.restoreAllMocks());
const HAIR = 'apps/web-studio/public/assets/avatars/makeup-neutral/hair/';
const bob = async () => {
  const { styles } = JSON.parse(await readFile(`${HAIR}manifest.json`, 'utf8')) as {
    styles: Record<string, { geometry: string }>;
  };
  const file = new Uint8Array(await readFile(HAIR + styles.bob!.geometry));
  const { scene } = await new GLTFLoader().parseAsync(file.buffer, '');
  scene.updateMatrixWorld(true);
  return scene;
};
/** Suite reproductible dans [-1, 1]. */
const random = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2 ** 31 - 1;
};

describe('startup-early-brush-v1 : même résultat, préparé par tranches', () => {
  it('chaque poil suit exactement le même sommet de peau que par une recherche exhaustive', () => {
    const next = random(7),
      count = 1500,
      skin = new THREE.Mesh(
        new THREE.BufferGeometry().setAttribute(
          'position',
          new THREE.BufferAttribute(
            Float32Array.from({ length: count * 3 }, () => next() * 0.08),
            3,
          ),
        ),
      ),
      field = Float32Array.from({ length: count * 3 }, () => next()),
      follower = new THREE.Mesh(
        new THREE.BufferGeometry().setAttribute(
          'position',
          new THREE.BufferAttribute(
            Float32Array.from({ length: 900 }, () => next() * 0.09),
            3,
          ),
        ),
      ),
      group = new THREE.Group();
    group.scale.setScalar(1.3);
    group.position.set(-2, 5, 1);
    group.add(skin, follower);
    group.updateMatrixWorld(true);
    const lists: { channel: string; position: Float32Array }[][] = [];
    FaceMotionRig.prototype.bindFollowers.call(
      {
        skinDelta: { mesh: skin, fields: new Map([['browRaise', field]]) },
        followers: new Map(),
        install: (_: THREE.Mesh, list: (typeof lists)[number]) => lists.push(list),
        apply() {},
      } as unknown as FaceMotionRig,
      [follower],
    );
    const at = (mesh: THREE.Mesh, i: number) =>
      new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), i).applyMatrix4(mesh.matrixWorld);
    const world = Array.from({ length: count }, (_, i) => at(skin, i));
    const position = lists[0]![0]!.position;
    let followed = 0;
    for (let i = 0; i < 300; i++) {
      const p = at(follower, i),
        order = world.map((s, id) => [Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z), id] as const);
      const [distance, id] = order.reduce((a, b) => (b[0] < a[0] ? b : a));
      const got = position.subarray(i * 3, i * 3 + 3);
      // Portée de suivi : 18 mm, à l'échelle du groupe.
      expect(got.some(v => v !== 0)).toBe(distance < 0.018 * 1.3);
      if (distance >= 0.018 * 1.3) continue;
      followed++;
      // Même repère d'un maillage à l'autre : la déformation est recopiée telle quelle.
      for (let axis = 0; axis < 3; axis++) expect(got[axis]).toBeCloseTo(field[id * 3 + axis]!, 5);
    }
    expect(followed).toBeGreaterThan(50);
  });

  it('la visée attend le premier rayon, puis touche comme avant, même après un changement de forme', () => {
    const geometry = new THREE.SphereGeometry(1, 24, 16),
      build = vi.spyOn(HairPicker.prototype as unknown as { build(): void }, 'build'),
      picker = new HairPicker(geometry),
      mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.updateMatrixWorld(true);
    const cast = () => {
      const ray = new THREE.Raycaster(new THREE.Vector3(0.12, 0.2, 5), new THREE.Vector3(0, 0, -1)),
        ours: THREE.Intersection[] = [],
        theirs: THREE.Intersection[] = [];
      picker.raycast(mesh, ray, ours);
      THREE.Mesh.prototype.raycast.call(mesh, ray, theirs);
      const sort = (hits: THREE.Intersection[]) => hits.map(hit => hit.distance).sort((a, b) => a - b);
      expect(ours.length).toBeGreaterThan(0);
      expect(sort(ours)).toEqual(sort(theirs));
    };
    picker.rebuild();
    picker.rebuild(0.1);
    expect(build).not.toHaveBeenCalled();
    cast();
    expect(build).toHaveBeenCalledTimes(1);
    picker.prepare();
    cast();
    expect(build).toHaveBeenCalledTimes(1);
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    position.array.forEach((value, i) => (position.array[i] = value * 1.2));
    position.needsUpdate = true;
    geometry.computeBoundingSphere();
    cast();
    expect(build).toHaveBeenCalledTimes(2);
  });

  it('une coupe montée par tranches est identique, au bit près, à une coupe montée d’un bloc', async () => {
    const make = async (staged: boolean) =>
      new AvatarHair(
        'bob',
        await bob(),
        new THREE.Texture(),
        new THREE.Texture(),
        { width: 1, height: 1, red: new Uint8Array([255]) },
        0,
        null,
        staged,
      );
    const whole = await make(false),
      sliced = await make(true),
      pace = vi.fn(async () => {});
    await sliced.assembled(pace);
    expect(pace.mock.calls.length).toBeGreaterThan(1);
    const parts = (hair: AvatarHair) => {
      const list: THREE.Mesh[] = [];
      hair.root.traverse(object => (object as THREE.Mesh).isMesh && list.push(object as THREE.Mesh));
      return list;
    };
    const [a, b] = [parts(whole), parts(sliced)];
    expect(b.map(mesh => [mesh.name, mesh.visible, mesh.layers.mask])).toEqual(
      a.map(mesh => [mesh.name, mesh.visible, mesh.layers.mask]),
    );
    expect(sliced.triangles).toBe(whole.triangles);
    for (const [i, mesh] of a.entries())
      for (const [name, attribute] of Object.entries(mesh.geometry.attributes))
        expect(
          sameBits(
            (attribute as THREE.BufferAttribute).array,
            (b[i]!.geometry.getAttribute(name) as THREE.BufferAttribute).array,
          ),
        ).toBe(true);
    whole.dispose();
    sliced.dispose();
  });

  const cards = (style: string) => {
    const root = new THREE.Group(),
      dispose = vi.fn(() => root.removeFromParent());
    return { style, root, meshes: [], triangles: 1, bytes: 1, dispose } as unknown as AvatarBrows;
  };
  it('les sourcils restent masqués pendant leur préparation, puis paraissent avec la forme du moment', async () => {
    const root = new THREE.Group(),
      natural = cards('natural'),
      apply = vi.fn(),
      shape = { apply, bytes: 1 } as unknown as FaceShape;
    let compiled!: () => void;
    const arrival: AppearanceArrival = {
      pace: async () => {},
      compile: vi.fn(() => new Promise<void>(resolve => (compiled = resolve))),
      shown: vi.fn(() => expect(natural.root.visible).toBe(true)),
    };
    const control = new BrowController(
      root,
      async () => natural,
      () => shape,
    );
    control.arrival = arrival;
    const job = control.setStyle('natural');
    await vi.waitFor(() => expect(arrival.compile).toHaveBeenCalledWith(natural.root));
    expect(root.children).toEqual([natural.root]);
    expect(natural.root.visible).toBe(false);
    const profile = { ...neutralFaceProfile() };
    control.setProfile(profile);
    compiled();
    await job;
    expect(arrival.shown).toHaveBeenCalledOnce();
    expect(apply).toHaveBeenLastCalledWith(profile);
    control.dispose();
  });
  it('un autre choix pendant la préparation remplace les sourcils sans jamais les montrer', async () => {
    const root = new THREE.Group(),
      natural = cards('natural'),
      full = cards('full'),
      seen: boolean[] = [];
    const control = new BrowController(
      root,
      async style => (style === 'natural' ? natural : full),
      () => ({ apply() {}, bytes: 1 }) as unknown as FaceShape,
    );
    control.arrival = {
      pace: async () => {},
      compile: async node => {
        if (node === natural.root) control.setStyle('full');
      },
      shown: () => seen.push(natural.root.visible),
    };
    await control.setStyle('natural');
    expect(control.style).toBe('full');
    expect(seen).toEqual([false]);
    expect(natural.dispose).toHaveBeenCalledOnce();
    expect(root.children).toEqual([full.root]);
    control.dispose();
  });
  it('nomme ce qui arrive encore, et rien quand le pinceau n’est pas prêt ou que tout est là', () => {
    const phase = {
      completingStartup: true,
      interactive: true,
      hairLoading: true,
      browLoading: true,
      skinLoading: true,
    };
    expect(arrivingParts(phase)).toBe('Coiffure et sourcils');
    expect(arrivingParts({ ...phase, browLoading: false })).toBe('Coiffure');
    expect(arrivingParts({ ...phase, hairLoading: false })).toBe('Sourcils');
    expect(arrivingParts({ ...phase, interactive: false })).toBeNull();
    expect(arrivingParts({ ...phase, completingStartup: false })).toBe('Grain de peau');
    expect(arrivingParts({ ...phase, completingStartup: false, skinLoading: false })).toBeNull();
  });
});

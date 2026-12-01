import * as THREE from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { BrowController } from '../apps/web-studio/src/brow-controller';
import type { AvatarBrows, BrowCardStyle } from '../apps/web-studio/src/brows';
import type { FaceShape } from '../apps/web-studio/src/face-shape';
import { neutralFaceProfile } from '../packages/domain/src/face-profile';

function cards(style: BrowCardStyle) {
  const root = new THREE.Group(),
    dispose = vi.fn(() => root.removeFromParent());
  return { style, root, meshes: [], triangles: 12, bytes: 24, dispose } as unknown as AvatarBrows;
}
const deferred = <T>() => {
  let resolve!: (v: T) => void, reject!: (e: Error) => void;
  const promise = new Promise<T>((r, j) => {
    resolve = r;
    reject = j;
  });
  return { promise, resolve, reject };
};
const shape = () => ({ apply: vi.fn(), bytes: 1 }) as unknown as FaceShape;

it('ne montre pas une requête dépassée et libère ses ressources', async () => {
  const first = deferred<AvatarBrows>(),
    natural = cards('natural'),
    full = cards('full');
  const root = new THREE.Group(),
    load = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(full);
  const control = new BrowController(root, load, shape);
  const job = control.setStyle('natural');
  await Promise.resolve();
  control.setStyle('full');
  first.resolve(natural);
  await job;
  expect(control.style).toBe('full');
  expect(natural.dispose).toHaveBeenCalledOnce();
  expect(root.children).toEqual([full.root]);
  expect(control.loading).toBe(false);
  control.dispose();
  expect(full.dispose).toHaveBeenCalledOnce();
});

it('une erreur périmée ne remplace pas la dernière demande', async () => {
  const first = deferred<AvatarBrows>(),
    full = cards('full');
  const load = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(full);
  const control = new BrowController(new THREE.Group(), load, shape);
  const job = control.setStyle('natural');
  await Promise.resolve();
  control.setStyle('full');
  first.reject(new Error('ancien chargement'));
  await job;
  expect(control.style).toBe('full');
  expect(control.error).toBeNull();
  control.dispose();
});

it('ne perd pas une demande reçue entre la fin du chargement et la résolution du job', async () => {
  const first = deferred<AvatarBrows>(),
    natural = cards('natural'),
    full = cards('full');
  const load = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValueOnce(full);
  const control = new BrowController(new THREE.Group(), load, shape);
  const initial = control.setStyle('natural');
  await Promise.resolve();
  first.resolve(natural);
  await Promise.resolve(); // run has displayed natural; its public promise has not settled yet.
  const next = control.setStyle('full');
  await Promise.all([initial, next]);
  expect(control.style).toBe('full');
  expect(control.loading).toBe(false);
  expect(load).toHaveBeenCalledTimes(2);
  expect(natural.dispose).toHaveBeenCalledOnce();
  control.dispose();
  expect(full.dispose).toHaveBeenCalledOnce();
});

it('retire immédiatement les sourcils et permet de les réafficher après Sans sourcils', async () => {
  const natural = cards('natural'),
    full = cards('full'),
    load = vi.fn().mockResolvedValueOnce(natural).mockResolvedValueOnce(full);
  const control = new BrowController(new THREE.Group(), load, shape);
  await control.setStyle('natural');
  await control.setStyle('none');
  await control.setStyle('full');
  expect(control.style).toBe('full');
  expect(control.loading).toBe(false);
  control.dispose();
});

it('conserve le style précédent sur échec et applique le profil courant au style suivant', async () => {
  const natural = cards('natural'),
    full = cards('full'),
    shapes: FaceShape[] = [];
  const load = vi
    .fn()
    .mockResolvedValueOnce(natural)
    .mockRejectedValueOnce(new Error('indisponible'))
    .mockResolvedValueOnce(full);
  const control = new BrowController(new THREE.Group(), load, () => {
    const s = shape();
    shapes.push(s);
    return s;
  });
  await control.setStyle('natural');
  await control.setStyle('full');
  expect(control.style).toBe('natural');
  expect(control.error).toBe('indisponible');
  const profile = neutralFaceProfile();
  profile.parameters.eyeSpacing = 0.5;
  control.setProfile(profile);
  await control.setStyle('full');
  expect(shapes[1]!.apply).toHaveBeenCalledWith(profile);
  expect(control.error).toBeNull();
  control.dispose();
});

it('libère un résultat arrivé après la destruction et annule un chargement vers Sans sourcils', async () => {
  for (const destroy of [false, true]) {
    const pending = deferred<AvatarBrows>(),
      natural = cards('natural'),
      root = new THREE.Group();
    const control = new BrowController(root, () => pending.promise, shape);
    const job = control.setStyle('natural');
    await Promise.resolve();
    if (destroy) control.dispose();
    else control.setStyle('none');
    pending.resolve(natural);
    await job;
    expect(control.style).toBe('none');
    expect(root.children).toHaveLength(0);
    expect(natural.dispose).toHaveBeenCalledOnce();
  }
});

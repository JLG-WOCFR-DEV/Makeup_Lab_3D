import { loadAllJewelry } from '../apps/web-studio/src/jewelry-import';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { sameBits } from './same-bits';
import * as THREE from 'three/webgpu';
import { importedPendant, IMPORTED_JEWELRY, unpackJewelry } from '../apps/web-studio/src/jewelry-import';
import { AvatarJewelry } from '../apps/web-studio/src/avatar-jewelry';
import { jewelrySettings } from '../apps/web-studio/src/jewelry';
import source from '../apps/web-studio/src/data/grab3d-earrings.json';
// Parcours synchrones : toutes les géométries sont lues d'abord.
await loadAllJewelry();

it('jewelry-pack-v1 : rend les nombres de la source, zéros négatifs compris', async () => {
  const folder = 'apps/web-studio/src/data/',
    names = (await readdir(folder)).filter(name => /^(atelier|grab3d)-.*\.json$/.test(name));
  expect(names.length).toBe(8);
  for (const name of names) {
    const [kept, packed] = await Promise.all(
      [name, `packed/${name}`].map(async file => JSON.parse(await readFile(folder + file, 'utf8'))),
    );
    const read = unpackJewelry(packed);
    for (const part of ['attachment', 'pendant'] as const) {
      for (const field of ['position', 'normal', 'uv', 'index'] as const)
        expect(sameBits(Float64Array.from(read[part][field]), Float64Array.from(kept[part][field]))).toBe(true);
      expect([read[part].groups, read[part].roles]).toEqual([kept[part].groups, kept[part].roles]);
    }
    expect({ ...read, attachment: 0, pendant: 0 }).toEqual({ ...kept, attachment: 0, pendant: 0 });
  }
});

it('conserve la provenance et les groupes de matériaux du fichier CC0', async () => {
  expect(IMPORTED_JEWELRY.license).toBe('CC0-1.0');
  expect(IMPORTED_JEWELRY.source).toBe('https://grab3d.com/models/props/earrings/');
  expect(
    createHash('sha256')
      .update(await readFile('assets-source/jewelry/grab3d-earrings/earrings.glb'))
      .digest('hex'),
  ).toBe(source.sourceSha256);
  const parts = importedPendant();
  expect(parts.attachment.index!.count / 3 + parts.pendant.index!.count / 3).toBe(5328);
  for (const g of [parts.attachment, parts.pendant]) {
    expect(g.groups.reduce((sum, group) => sum + group.count, 0)).toBe(g.index!.count);
    expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    expect(g.boundingSphere!.radius).toBeLessThan(0.025);
    g.dispose();
  }
});

it.each([
  'grab3d-drop',
  'atelier-pear',
  'atelier-crossover',
  'atelier-links',
  'atelier-blossom',
  'atelier-fan',
  'atelier-twist',
  'atelier-pearl-chain',
] as const)('%s : change seulement le métal, partage les pierres puis libère tous les matériaux', style => {
  // UV de la boîte : des attaches existent sans charger les assets Epic.
  const root = new THREE.Group(),
    skin = new THREE.Mesh(new THREE.BoxGeometry());
  root.add(skin);
  const jewelry = new AvatarJewelry(root, skin),
    base = jewelrySettings({ ...jewelrySettings(), slots: { leftLobe1: style, rightLobe1: style } });
  jewelry.set(base);
  const left = jewelry.root.children[0] as THREE.Mesh,
    pendant = left.children[0] as THREE.Mesh;
  const initial = [...(left.material as THREE.Material[]), ...(pendant.material as THREE.Material[])];
  const materials = new Set(initial);
  const gold = initial.find(m => (m as THREE.MeshPhysicalNodeMaterial).metalness === 1)!;
  const accents = initial.filter(m => m !== gold);
  jewelry.set(jewelrySettings({ ...base, individual: { leftLobe1: { metal: 'rose', size: 1.5 } } }));
  const changed = [...(left.material as THREE.Material[]), ...(pendant.material as THREE.Material[])];
  expect(changed.filter(m => (m as THREE.MeshPhysicalNodeMaterial).metalness === 0)).toEqual(accents);
  expect(changed.filter(m => (m as THREE.MeshPhysicalNodeMaterial).metalness === 1).every(m => m !== gold)).toBe(true);
  expect(left.scale.x).toBe(1.5);
  expect((jewelry.root.children[1] as THREE.Mesh).scale.x).toBe(1);
  changed.forEach(m => materials.add(m));
  let disposed = 0;
  materials.forEach(m => m.addEventListener('dispose', () => disposed++));
  pendant.visible = false;
  expect(
    new THREE.Raycaster(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)).intersectObject(pendant),
  ).toHaveLength(0);
  jewelry.dispose();
  jewelry.dispose();
  expect(disposed).toBe(materials.size);
  skin.geometry.dispose();
  (skin.material as THREE.Material).dispose();
});

it.each([
  'atelier-pear',
  'atelier-crossover',
  'atelier-links',
  'atelier-blossom',
  'atelier-fan',
  'atelier-twist',
  'atelier-pearl-chain',
] as const)('%s : géométrie Blender valide, facettes distinctes et animation sélective', style => {
  const parts = importedPendant(style)!;
  expect(parts.animated).toBe(
    style === 'atelier-pear' ||
      style === 'atelier-links' ||
      style === 'atelier-fan' ||
      style === 'atelier-twist' ||
      style === 'atelier-pearl-chain',
  );
  expect(parts.pendant.userData.jewelryRoles).toEqual(
    style === 'atelier-pearl-chain'
      ? ['metal', 'pearl']
      : style === 'atelier-twist' || style === 'atelier-links' || style === 'atelier-fan'
        ? ['metal']
        : style === 'atelier-blossom'
          ? ['metal', 'crystal', 'rose-crystal', 'amethyst']
          : ['metal', 'crystal'],
  );
  expect(parts.attachment.userData.jewelryRoles).toEqual(['metal']);
  for (const g of [parts.attachment, parts.pendant]) {
    expect(g.groups.reduce((sum, group) => sum + group.count, 0)).toBe(g.index!.count);
    expect(Array.from(g.index!.array).every(i => i >= 0 && i < g.getAttribute('position').count)).toBe(true);
    expect(Array.from(g.getAttribute('position').array).every(Number.isFinite)).toBe(true);
    const n = g.getAttribute('normal');
    let error = 0;
    for (let i = 0; i < n.count; i++)
      error = Math.max(error, Math.abs(new THREE.Vector3().fromBufferAttribute(n, i).length() - 1));
    expect(error).toBeLessThan(2e-6);
    expect(g.boundingSphere!.radius).toBeLessThan(0.025);
    g.dispose();
  }
});

it.each([
  ['atelier-pear', 'atelier-crossover'],
  ['atelier-links', 'atelier-blossom'],
  ['atelier-fan', 'atelier-blossom'],
] as const)('garde %s animé et %s rigide sans déplacer les deux attaches', (animated, rigid) => {
  const root = new THREE.Group(),
    skin = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1));
  root.add(skin);
  const jewelry = new AvatarJewelry(root, skin);
  jewelry.set(jewelrySettings({ ...jewelrySettings(), slots: { leftLobe1: animated, rightLobe1: rigid } }));
  const [left, right] = jewelry.root.children as THREE.Mesh[];
  const fixed = JSON.stringify([left!.matrixWorld.toArray(), right!.matrixWorld.toArray()]);
  const pear = left!.children[0]!,
    hoop = right!.children[0]!,
    pose = hoop.quaternion.clone(),
    initial = pear.quaternion.clone();
  jewelry.animate(1);
  expect(hoop.quaternion.equals(pose)).toBe(true);
  // jewelry-pendulum-v5 : à l'équilibre contre ce plan infini, la pendante peut rester immobile. Elle reste articulée :
  // une tête penchée la laisse pendre (orientation monde presque inchangée) alors que le corps rigide suit la tête.
  const pearWorld = pear.getWorldQuaternion(new THREE.Quaternion()),
    hoopWorld = hoop.getWorldQuaternion(new THREE.Quaternion());
  root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.5);
  root.updateMatrixWorld(true);
  jewelry.update(true);
  jewelry.animate(2);
  expect(pear.getWorldQuaternion(new THREE.Quaternion()).angleTo(pearWorld)).toBeLessThan(0.25);
  expect(hoop.getWorldQuaternion(new THREE.Quaternion()).angleTo(hoopWorld)).toBeGreaterThan(0.49);
  root.quaternion.identity();
  root.updateMatrixWorld(true);
  jewelry.update(true);
  void initial;
  expect(JSON.stringify([left!.matrixWorld.toArray(), right!.matrixWorld.toArray()])).toBe(fixed);
  jewelry.dispose();
  skin.geometry.dispose();
  (skin.material as THREE.Material).dispose();
});

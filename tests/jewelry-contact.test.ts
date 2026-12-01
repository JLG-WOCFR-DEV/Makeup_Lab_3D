import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { JewelryCollision, pendantProbes, JEWELRY_CONTACT_V2 } from '../apps/web-studio/src/jewelry-collision';
import { JEWELRY_SWING_LIMIT } from '../apps/web-studio/src/jewelry-physics';
import { pendantGeometry } from '../apps/web-studio/src/jewelry-earrings';

it('écarte une pendante du cou sans déplacer son pivot et certifie toute son enveloppe', () => {
  const root = new THREE.Group(),
    skin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.03));
  skin.position.set(0, -0.04, -0.016);
  root.add(skin);
  const carrier = new THREE.Mesh(),
    parts = pendantGeometry('leftLobe1', 'drop')!;
  const pendant = new THREE.Mesh(parts.pendant);
  carrier.add(pendant);
  root.add(carrier);
  pendant.position.copy(parts.pivot);
  root.updateMatrixWorld(true);
  const contact = new JewelryCollision(),
    probes = pendantProbes(parts.pendant);
  contact.rebuild(root, skin, null, [new THREE.Vector3()]);
  const fit = contact.fit(root, carrier, pendant, probes);
  expect(fit.blocked).toBe(false);
  expect(contact.clear(probes, carrier.matrix, pendant.position, 1, fit.rotation, fit.gain)).toBe(true);
  expect(carrier.position.length()).toBe(0);
  expect(pendant.position.equals(parts.pivot)).toBe(true);
  skin.geometry.dispose();
  parts.attachment.dispose();
  parts.pendant.dispose();
  contact.dispose();
});

it('évite une carte de cheveux et détecte un espace totalement fermé', () => {
  const root = new THREE.Group(),
    skin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.05, 0.03));
  skin.position.set(0, -0.03, -0.03);
  root.add(skin);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.04));
  card.position.set(0, -0.03, 0.001);
  root.add(card);
  const carrier = new THREE.Mesh(),
    parts = pendantGeometry('leftLobe1', 'bar-drop')!;
  const pendant = new THREE.Mesh(parts.pendant);
  carrier.add(pendant);
  root.add(carrier);
  pendant.position.copy(parts.pivot);
  root.updateMatrixWorld(true);
  const contact = new JewelryCollision(),
    probes = pendantProbes(parts.pendant);
  contact.rebuild(root, skin, { root, cards: [card] }, [new THREE.Vector3()]);
  const fit = contact.fit(root, carrier, pendant, probes);
  expect(fit.blocked).toBe(false);
  expect(fit.tiltDegrees).toBeGreaterThan(0);
  expect(contact.clear(probes, carrier.matrix, pendant.position, 1, fit.rotation, fit.gain)).toBe(true);
  skin.geometry.dispose();
  skin.geometry = new THREE.BoxGeometry(0.2, 0.2, 0.2);
  skin.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  contact.rebuild(root, skin, null, [new THREE.Vector3()]);
  expect(contact.fit(root, carrier, pendant, probes).blocked).toBe(true);
  skin.geometry.dispose();
  card.geometry.dispose();
  parts.attachment.dispose();
  parts.pendant.dispose();
  contact.dispose();
});

it('englobe les flexions signées des cheveux et le décollement des fibres', () => {
  const root = new THREE.Group(),
    skin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
  skin.position.x = 1;
  root.add(skin);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.05));
  root.add(card);
  const p = card.geometry.getAttribute('position');
  card.geometry.morphTargetsRelative = true;
  card.geometry.morphAttributes.position = [
    new THREE.Float32BufferAttribute(Array.from({ length: p.count }, () => [0, 0, 0.003]).flat(), 3),
  ];
  root.updateMatrixWorld(true);
  const contact = new JewelryCollision();
  contact.rebuild(root, skin, { root, cards: [card] }, [new THREE.Vector3()]);
  const clearAt = (z: number) =>
    contact.clear(
      [{ centre: new THREE.Vector3(0, 0, z), radius: 0 }],
      new THREE.Matrix4(),
      new THREE.Vector3(),
      1,
      new THREE.Quaternion(),
      0,
    );
  expect(clearAt(0.0048)).toBe(false);
  expect(clearAt(-0.0048)).toBe(false);
  expect(clearAt(0.006)).toBe(true);
  contact.dispose();
  skin.geometry.dispose();
  card.geometry.dispose();
});

it('présente le profil d’un bijou entre deux mèches sans translater son attache', () => {
  const root = new THREE.Group(),
    skin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.01));
  skin.position.z = -0.04;
  root.add(skin);
  const cards = [-1, 1].map(sign => {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.08));
    card.rotation.y = Math.PI / 2;
    card.position.set(sign * 0.006, -0.02, 0);
    root.add(card);
    return card;
  });
  const carrier = new THREE.Mesh(),
    geometry = new THREE.BoxGeometry(0.018, 0.025, 0.0006).translate(0, -0.018, 0);
  const pendant = new THREE.Mesh(geometry);
  carrier.add(pendant);
  root.add(carrier);
  root.updateMatrixWorld(true);
  const collision = new JewelryCollision(),
    probes = pendantProbes(geometry);
  collision.rebuild(root, skin, { root, cards }, [new THREE.Vector3()]);
  const pose = collision.fit(root, carrier, pendant, probes);
  expect(pose.blocked).toBe(false);
  expect(collision.clear(probes, carrier.matrix, pendant.position, 1, pose.rotation, pose.gain)).toBe(true);
  expect(Math.abs(new THREE.Vector3(0, 0, 1).applyQuaternion(pose.rotation).x)).toBeGreaterThan(0.8);
  expect(carrier.position.length() + pendant.position.length()).toBe(0);
  collision.dispose();
  geometry.dispose();
  skin.geometry.dispose();
  cards.forEach(c => c.geometry.dispose());
});

it('ne traite pas les trous transparents de l’atlas comme un obstacle solide', () => {
  const root = new THREE.Group(),
    skin = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
  skin.position.x = 1;
  root.add(skin);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.05));
  root.add(card);
  root.updateMatrixWorld(true);
  const collision = new JewelryCollision(),
    probe = [{ centre: new THREE.Vector3(), radius: 0.001 }];
  collision.rebuild(
    root,
    skin,
    { root, cards: [card], coverageMask: { width: 2, height: 2, red: new Uint8Array(4) } },
    [new THREE.Vector3()],
  );
  expect(collision.clear(probe, new THREE.Matrix4(), new THREE.Vector3(), 1, new THREE.Quaternion(), 0)).toBe(true);
  collision.rebuild(
    root,
    skin,
    { root, cards: [card], coverageMask: { width: 2, height: 2, red: new Uint8Array(4).fill(255) } },
    [new THREE.Vector3()],
  );
  expect(collision.clear(probe, new THREE.Matrix4(), new THREE.Vector3(), 1, new THREE.Quaternion(), 0)).toBe(false);
  collision.dispose();
  skin.geometry.dispose();
  card.geometry.dispose();
});

it('garde un balancement tangent entre des racines fixes lorsque le cône isotrope est fermé', () => {
  const root = new THREE.Group(),
    slabs = [-1, 1].map(sign => new THREE.BoxGeometry(0.04, 0.04, 0.01).translate(0, 0, sign * 0.006));
  const skin = new THREE.Mesh(mergeGeometries(slabs)!);
  slabs.forEach(g => g.dispose());
  root.add(skin);
  const cards = [-1, 1].map(sign => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.04));
    mesh.position.z = sign * 0.00086;
    root.add(mesh);
    return mesh;
  });
  const carrier = new THREE.Mesh(),
    pendant = new THREE.Mesh();
  carrier.add(pendant);
  root.add(carrier);
  root.updateMatrixWorld(true);
  const probes = [{ centre: new THREE.Vector3(0, -0.004, 0), radius: 0.0005 }],
    collision = new JewelryCollision();
  collision.rebuild(root, skin, { root, cards }, [new THREE.Vector3()]);
  const previous = collision.fit(root, carrier, pendant, probes, true, JEWELRY_CONTACT_V2),
    fit = collision.fit(root, carrier, pendant, probes);
  expect(previous.gain).toBe(0);
  expect(fit.swing).toBeDefined();
  const swing = fit.swing!,
    axis = new THREE.Vector3(swing.axis[0], 0, swing.axis[1]),
    q = new THREE.Quaternion();
  expect(swing.max - swing.min).toBeGreaterThan(JEWELRY_SWING_LIMIT);
  let depth = 0;
  for (let i = 0; i <= 200; i++) {
    q.setFromAxisAngle(axis, swing.min + ((swing.max - swing.min) * i) / 200).premultiply(fit.rotation);
    const contact = collision.measure(probes, carrier.matrix, pendant.position, 1, q);
    depth = Math.max(depth, contact.skin, contact.root, contact.hairSurface);
  }
  expect(depth).toBe(0);
  expect(carrier.position.length() + pendant.position.length()).toBe(0);
  expect(cards.map(card => card.position.z)).toEqual([-0.00086, 0.00086]);
  collision.dispose();
  skin.geometry.dispose();
  cards.forEach(card => card.geometry.dispose());
});

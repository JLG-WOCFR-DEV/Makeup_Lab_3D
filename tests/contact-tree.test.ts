import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { CLOSEST, closestOnTriangle } from '../apps/web-studio/src/contact-tree';
import { JewelryCollision, pendantProbes } from '../apps/web-studio/src/jewelry-collision';

describe('contact-tree', () => {
  it('rend les mêmes bits que le point le plus proche de Three, dans toutes les régions', () => {
    let seed = 7;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 2 ** 32 - 0.5;
    };
    const t = new Float64Array(15),
      target = new THREE.Vector3();
    let wrong = 0;
    for (let i = 0; i < 40000; i++) {
      const v = () => new THREE.Vector3(random(), random(), random()).multiplyScalar(i % 3 ? 0.01 : 1);
      const a = v(),
        b = v(),
        c = i % 50 ? v() : b.clone(),
        p = i % 7 ? v().multiplyScalar(2) : a.clone().lerp(b, random() + 0.5);
      new THREE.Triangle(a, b, c).closestPointToPoint(p, target);
      t.set([
        ...a.toArray(),
        ...b.toArray(),
        ...c.toArray(),
        b.x - a.x,
        b.y - a.y,
        b.z - a.z,
        c.x - a.x,
        c.y - a.y,
        c.z - a.z,
      ]);
      closestOnTriangle(t, 0, p.x, p.y, p.z);
      if (!Object.is(CLOSEST[0], target.x) || !Object.is(CLOSEST[1], target.y) || !Object.is(CLOSEST[2], target.z))
        wrong++;
    }
    expect(wrong).toBe(0);
  });

  it('une pose réutilisée vaut toujours celle d’une recherche neuve, y compris après avoir bougé la peau, la monture ou les mèches', () => {
    const root = new THREE.Group(),
      skin = new THREE.Mesh(new THREE.SphereGeometry(0.05, 40, 30)),
      card = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.05, 4, 6));
    card.position.set(0.062, -0.02, 0);
    card.rotation.y = 1.3;
    const carrier = new THREE.Mesh(),
      pendant = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 8).translate(0, -0.012, 0));
    carrier.position.set(0.0535, 0, 0);
    carrier.add(pendant);
    root.add(skin, card, carrier);
    root.updateMatrixWorld(true);
    const probes = pendantProbes(pendant.geometry),
      hair = { root, cards: [card] },
      anchors = [new THREE.Vector3(0.05, 0, 0)],
      kept = new JewelryCollision();
    const gravity = new THREE.Quaternion(),
      seen = new Set<string>();
    const check = () => {
      root.updateMatrixWorld(true);
      kept.rebuild(root, skin, hair, anchors);
      const neuf = new JewelryCollision();
      neuf.rebuild(root, skin, hair, anchors);
      const a = kept.fit(root, carrier, pendant, probes, true, undefined, gravity),
        b = neuf.fit(root, carrier, pendant, probes, true, undefined, gravity);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      seen.add(JSON.stringify(a));
      return a;
    };
    check();
    check();
    expect(seen.size).toBe(1);
    const first = check();
    first.rotation.set(9, 9, 9, 9);
    check();
    carrier.position.x = 0.052;
    check();
    const p = skin.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * 1.03);
    check();
    const q = card.geometry.getAttribute('position');
    for (let i = 0; i < q.count; i++) q.setZ(i, q.getZ(i) + 0.004);
    check();
    card.position.x = 0.057;
    check();
    gravity.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.2);
    check();
    expect(seen.size).toBeGreaterThan(3);
  });
});

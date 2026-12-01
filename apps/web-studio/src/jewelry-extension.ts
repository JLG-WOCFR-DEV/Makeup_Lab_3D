import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { JEWELRY_SLOTS, type JewelrySlot, type JewelryStyle } from './jewelry';

/** face-jewelry-extension-v1 : mètres natifs, pièces rigides, coefficients additifs. */
export function extensionRotation(slot: JewelrySlot) {
  const angle = slot.endsWith('Eyebrow') ? ((slot.startsWith('left') ? -1 : 1) * Math.PI) / 9 : 0;
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle);
}
export function extensionGeometry(
  slot: JewelrySlot,
  style: Exclude<JewelryStyle, 'none'>,
): THREE.BufferGeometry | null {
  const kind = JEWELRY_SLOTS.find(value => value.id === slot)?.kind;
  if (!kind || kind === 'lobe' || kind === 'nostril' || kind === 'septum') return null;
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'eyebrow') {
    const half = 0.0035,
      depth = 0.0006;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, -half, depth),
      new THREE.Vector3(0, 0, -0.004),
      new THREE.Vector3(0, half, depth),
    );
    parts.push(new THREE.TubeGeometry(curve, 24, 0.00045, 10, false));
    for (const y of [-half, half])
      parts.push(
        style === 'curved-spikes'
          ? new THREE.ConeGeometry(0.0011, 0.0022, 16).rotateX(Math.PI / 2).translate(0, y, depth + 0.0006)
          : new THREE.SphereGeometry(0.0011, 20, 12).translate(0, y, depth),
      );
  } else if (style === 'hoop') {
    const radius = kind === 'helix' ? 0.0035 : kind === 'tragus' ? 0.0028 : slot === 'labret' ? 0.006 : 0.0045;
    const ring = new THREE.TorusGeometry(radius, 0.00045, 10, 72).rotateY(Math.PI / 2);
    // Les anneaux des lèvres remontent vers le bord libre ; les créoles pendent depuis le cartilage.
    ring.translate(0, (kind === 'lip' ? 1 : -1) * radius, 0);
    parts.push(ring);
  } else {
    const radius = kind === 'helix' || kind === 'tragus' ? 0.001 : 0.0011;
    parts.push(
      style === 'disc'
        ? new THREE.CylinderGeometry(radius, radius, 0.0006, 24).rotateX(Math.PI / 2).translate(0, 0, 0.0002)
        : new THREE.SphereGeometry(radius, 20, 12).translate(0, 0, radius * 0.65),
    );
    parts.push(new THREE.CylinderGeometry(0.00035, 0.00035, 0.003, 12).rotateX(Math.PI / 2).translate(0, 0, -0.001));
  }
  const geometry = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

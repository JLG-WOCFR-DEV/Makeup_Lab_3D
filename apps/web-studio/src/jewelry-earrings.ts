import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { JewelrySlot, JewelryStyle } from './jewelry';

/** ear-jewelry-v1. Dimensions et sommets historiques, en mètres natifs. */
function partsFor(style: JewelryStyle) {
  const parts: THREE.BufferGeometry[] = [];
  if (style === 'large-hoop') {
    parts.push(new THREE.TorusGeometry(.014, .00075, 12, 96).rotateY(Math.PI / 2).translate(0, -.014, 0));
  } else {
    parts.push(new THREE.SphereGeometry(.0011, 20, 12).translate(0, 0, .0007));
    parts.push(new THREE.CylinderGeometry(.0003, .0003, .004, 12).rotateX(Math.PI / 2).translate(0, 0, -.0015));
    parts.push(new THREE.TorusGeometry(.0012, .0003, 8, 24).rotateY(Math.PI / 2).translate(0, -.002, .0007));
    if (style === 'drop') {
      const curve = new THREE.CurvePath<THREE.Vector3>();
      const point = (x: number, y: number) => new THREE.Vector3(x, y, .0007);
      curve.add(new THREE.CubicBezierCurve3(point(0, -.0027), point(.001, -.005), point(.005, -.011), point(.005, -.016)));
      curve.add(new THREE.CubicBezierCurve3(point(.005, -.016), point(.005, -.023), point(-.005, -.023), point(-.005, -.016)));
      curve.add(new THREE.CubicBezierCurve3(point(-.005, -.016), point(-.005, -.011), point(-.001, -.005), point(0, -.0027)));
      parts.push(new THREE.TubeGeometry(curve, 96, .00055, 10, true));
    } else {
      parts.push(new THREE.TorusGeometry(.0012, .0003, 8, 24).translate(0, -.004, .0007));
      parts.push(new THREE.CylinderGeometry(.00065, .00065, .016, 16).translate(0, -.0132, .0007));
      for (const y of [-.0052, -.0212]) parts.push(new THREE.SphereGeometry(.00065, 16, 10).translate(0, y, .0007));
    }
  }
  return parts;
}
function merge(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts)!; parts.forEach(part => part.dispose());
  geometry.computeBoundingBox(); geometry.computeBoundingSphere(); return geometry;
}

export function earringGeometry(slot: JewelrySlot, style: JewelryStyle): THREE.BufferGeometry | null {
  if (!slot.includes('Lobe') || !['large-hoop', 'drop', 'bar-drop'].includes(style)) return null;
  return merge(partsFor(style));
}

/** La puce, la tige et le premier anneau sont fixes. Seule la partie suspendue pivote. */
export function pendantGeometry(slot: JewelrySlot, style: JewelryStyle) {
  if (!slot.includes('Lobe') || (style !== 'drop' && style !== 'bar-drop')) return null;
  const parts = partsFor(style), pivot = new THREE.Vector3(0, -.0027, .0007);
  const attachment = merge(parts.slice(0, 3)), pendant = merge(parts.slice(3));
  pendant.translate(-pivot.x, -pivot.y, -pivot.z);
  return { attachment, pendant, pivot };
}

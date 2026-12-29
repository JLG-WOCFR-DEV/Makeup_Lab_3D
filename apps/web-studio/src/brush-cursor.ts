import type { SkinFootprint } from '../../../packages/domain/src/skin-width';
import { OUTER_SKIN, outerSkinRadius } from '../../../packages/domain/src/outer-skin';
import { paintUVAttribute } from './surface-picking';
import * as THREE from 'three/webgpu';
import { contactWeight, type ContactBrush } from '../../../packages/domain/src/brush-contact';

export function cursorTexture(brush?: ContactBrush) {
  const size = 96,
    bytes = new Uint8Array(size * size * 4);
  const weight = (x: number, y: number) => (brush ? contactWeight(brush, x, y) : Math.max(0, 1 - x * x - y * y));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5 - size / 2) / (size / 2),
        v = (y + 0.5 - size / 2) / (size / 2),
        value = weight(u, v);
      const edge =
        value > 0.005 &&
        [
          [0.045, 0],
          [-0.045, 0],
          [0, 0.045],
          [0, -0.045],
        ].some(([a, b]) => weight(u + a!, v + b!) <= 0.005);
      // Contour seul : aucune teinte au centre, où l’on juge le dépôt.
      bytes.set([255, 255, 255, edge ? 255 : 0], (y * size + x) * 4);
    }
  const texture = new THREE.DataTexture(bytes, size, size);
  texture.needsUpdate = true;
  return texture;
}

/** Local UV Jacobian: orientation and size follow the painted atlas, also after face morphs. */
export function placeBrushCursor(
  cursor: THREE.Mesh,
  hit: THREE.Intersection,
  canonical: boolean,
  radius: number,
  angle: number,
  /** brush-contact-v4 : ovale de l'atlas du prochain geste. */
  footprint: SkinFootprint = [1, 0, 1],
) {
  if (!(hit.object instanceof THREE.Mesh) || !hit.face) {
    cursor.visible = false;
    return;
  }
  const mapping = paintUVAttribute(hit, canonical);
  if (!mapping) {
    cursor.visible = false;
    return;
  }
  if (mapping.outer) radius = outerSkinRadius(radius) / OUTER_SKIN.size;
  else if (mapping.name === 'neckUV' || mapping.name === 'neckSeamUV') radius = Math.max(0.002, radius * 0.22);
  const geometry = hit.object.geometry,
    uv = geometry.getAttribute(mapping.name),
    positions = geometry.getAttribute('position');
  if (!uv) {
    cursor.visible = false;
    return;
  }
  const ids = [hit.face.a, hit.face.b, hit.face.c];
  const points = ids.map(id =>
    new THREE.Vector3().fromBufferAttribute(positions, id).applyMatrix4(hit.object.matrixWorld),
  );
  const us = ids.map(id => uv.getX(id)),
    vs = ids.map(id => (mapping.invertV || mapping.outer ? 1 - uv.getY(id) : uv.getY(id)));
  const du1 = us[1]! - us[0]!,
    du2 = us[2]! - us[0]!,
    dv1 = vs[1]! - vs[0]!,
    dv2 = vs[2]! - vs[0]!,
    det = du1 * dv2 - du2 * dv1;
  if (Math.abs(det) < 1e-10) {
    cursor.visible = false;
    return;
  }
  const a = points[1]!.sub(points[0]!),
    b = points[2]!.sub(points[0]!);
  const u = a
    .clone()
    .multiplyScalar(dv2)
    .addScaledVector(b, -dv1)
    .multiplyScalar(radius / det);
  const v = b
    .clone()
    .multiplyScalar(du1)
    .addScaledVector(a, -du2)
    .multiplyScalar(radius / det);
  const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const [uu, cross, vv] = footprint,
    x = u.clone().multiplyScalar(uu).addScaledVector(v, cross),
    y = v.clone().multiplyScalar(vv).addScaledVector(u, cross);
  cursor.matrixAutoUpdate = false;
  cursor.matrix.makeBasis(
    x.clone().multiplyScalar(c).addScaledVector(y, s),
    y.clone().multiplyScalar(c).addScaledVector(x, -s),
    normal,
  );
  cursor.matrix.setPosition(hit.point.clone().addScaledVector(normal, 0.035));
  cursor.matrixWorldNeedsUpdate = true;
}

const MIRROR_X = new THREE.Matrix4().makeScale(-1, 1, 1);
const mirrorInvRoot = new THREE.Matrix4();
const mirrorTemp = new THREE.Matrix4();

/** Place le second curseur en miroir sagittal (axe X local du visage) en O(1), sans raycast supplémentaire. */
export function placeMirrorCursor(mirror: THREE.Mesh, cursor: THREE.Mesh, root: THREE.Object3D) {
  root.updateMatrixWorld(false);
  mirrorInvRoot.copy(root.matrixWorld).invert();
  mirror.matrixAutoUpdate = false;
  // Réflexion X dans le repère local du visage : conserve la taille, la tangente et la normale côté opposé.
  mirrorTemp.copy(mirrorInvRoot).multiply(cursor.matrix);
  mirror.matrix.copy(root.matrixWorld).multiply(MIRROR_X).multiply(mirrorTemp);
  mirror.matrixWorldNeedsUpdate = true;
}

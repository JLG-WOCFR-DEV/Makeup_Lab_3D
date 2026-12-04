import * as THREE from 'three/webgpu';
import { HAIR_PROFILE_GRID as profile } from './hair-scalp-radii';
import { SCALP_POLAR, SCALP_RADII, headPolar, headRadius, profileSample, HEAD_CENTRE } from './hair-motion';

/**
 * face-hair-fit-v1 (scripts/prepare-face-hair-fit.mjs): the cards stay fitted to
 * MakeupNeutral. A preset face carries a similarity transform (neutral → face) and the
 * residual radial gap between both scalps, sampled on the neutral profile grid.
 */
export interface FaceHairFit {
  model: 'face-hair-fit-v1';
  sha256: string;
  transform: number[];
  columns: number;
  rows: number;
  maxPolar: number;
  clearanceMetres: number;
  radialOffsetMetres: number[];
}
/** Largest push out of the scalp, as in scripts/prepare-hair-cards.py. */
const MAX_CLEARANCE = 0.03;

export function parseFaceHairFit(value: unknown, geometrySha256: string): FaceHairFit {
  const fit = value as FaceHairFit;
  if (
    fit?.model !== 'face-hair-fit-v1' ||
    fit.sha256 !== geometrySha256 ||
    fit.transform?.length !== 16 ||
    fit.columns !== profile.columns ||
    fit.rows !== profile.rows ||
    fit.maxPolar !== profile.maxPolar ||
    fit.radialOffsetMetres?.length !== SCALP_RADII.length ||
    ![...fit.transform, ...fit.radialOffsetMetres, fit.clearanceMetres].every(Number.isFinite)
  ) {
    throw new Error('Ajustement des coiffures incompatible avec ce visage.');
  }
  return fit;
}

/**
 * Moves every vertex along its head direction by the residual scalp gap, then out of the
 * face scalp where it would cross it. Morph targets are relative bends: they stay valid.
 * The root receives the similarity transform. Returns the number of vertices pushed out.
 */
export function applyFaceHairFit(root: THREE.Object3D, meshes: THREE.Mesh[], fit: FaceHairFit) {
  root.updateMatrixWorld(true);
  const point = new THREE.Vector3(),
    direction = new THREE.Vector3(),
    inverse = new THREE.Matrix4();
  let pushed = 0;
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    inverse.copy(mesh.matrixWorld).invert();
    let shift = 0;
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      direction.subVectors(point, HEAD_CENTRE).normalize();
      const offset = profileSample(fit.radialOffsetMetres, point);
      point.addScaledVector(direction, offset);
      let moved = Math.abs(offset);
      if (point.y > 1.6 && headPolar(point) < SCALP_POLAR) {
        const clearance = Math.min(
          MAX_CLEARANCE,
          Math.max(
            0,
            profileSample(SCALP_RADII, point) +
              profileSample(fit.radialOffsetMetres, point) +
              fit.clearanceMetres -
              headRadius(point),
          ),
        );
        if (clearance > 0) {
          point.addScaledVector(direction, clearance);
          pushed++;
          moved += clearance;
        }
      }
      point.applyMatrix4(inverse);
      position.setXYZ(i, point.x, point.y, point.z);
      shift = Math.max(shift, moved);
    }
    position.needsUpdate = true;
    // The bounds already include the signed bend envelope (hair-motion.ts): widen them by the fit.
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const local = shift * inverse.getMaxScaleOnAxis();
    mesh.geometry.boundingBox!.expandByScalar(local);
    mesh.geometry.boundingSphere = mesh.geometry.boundingBox!.getBoundingSphere(new THREE.Sphere());
  }
  root.matrix.fromArray(fit.transform);
  root.matrixAutoUpdate = false;
  root.updateMatrixWorld(true);
  return pushed;
}

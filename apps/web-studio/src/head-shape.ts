import * as THREE from 'three/webgpu';
import { faceParameter, type FaceProfile } from '../../../packages/domain/src/face-profile';

/** Coefficients v3 : les champs historiques de FaceShape restent strictement inchangés. */
export const HEAD_SHAPE = { model: 'local-face-shape-v3', width: .10, height: .08, depth: .10, centreDepth: .30,
  neckStart: -.30, neckEnd: -.08, temple: .018, cheekbone: .015, chinWidth: .18, chinLength: .020, chinProjection: .018, noseProjection: .018, noseTip: .012 } as const;

export function headScale(profile: FaceProfile) {
  return new THREE.Vector3(1 + HEAD_SHAPE.width * faceParameter(profile, 'headWidth'),
    1 + HEAD_SHAPE.height * faceParameter(profile, 'headHeight'), 1 + HEAD_SHAPE.depth * faceParameter(profile, 'headDepth'));
}
/** Même transformation autour du crâne pour les cartes, fibres et morph targets de cheveux. */
export function headMatrix(profile: FaceProfile, centre: THREE.Vector3) {
  const scale = headScale(profile);
  return new THREE.Matrix4().makeScale(scale.x, scale.y, scale.z).setPosition(centre.clone().multiply(new THREE.Vector3(1, 1, 1).sub(scale)));
}

/** hair-strands-v0 : ruban orienté caméra et couverture sous le pixel, sur le matériau de fibres hair-shading-v17. */
import * as THREE from 'three/webgpu';
import {
  attribute,
  cameraProjectionMatrix,
  cameraWorldMatrix,
  float,
  max,
  mix,
  modelViewMatrix,
  modelWorldMatrixInverse,
  positionLocal,
  screenSize,
  select,
  smoothstep,
  uniform,
  uv,
  varying,
  vec3,
  vec4,
} from 'three/tsl';

export const STRANDS = {
  model: 'hair-strands-v0',
  /** Largeur en mètres pour `reference` mèches : environ 100 000 cheveux de 0,07 mm, regroupés par cinq. */
  width: 0.00035,
  reference: 20_000,
  /** Largeur minimale à l'écran. En dessous, une part des mèches s'efface pour garder la même couverture. */
  minPixels: 1.5,
  root: 0.6,
  tip: 0.35,
} as const;

export const strandWidth = uniform(STRANDS.width);
export const strandMinPixels = uniform(STRANDS.minPixels);

/** Part du ruban minimal réellement couverte par la mèche : 1 dès que sa vraie largeur atteint `minPixels`. */
function build() {
  const along = uv().x,
    projection = cameraProjectionMatrix as unknown as {
      element(i: number): THREE.Node<'vec4'>;
    },
    tangent = attribute('tangent', 'vec4') as unknown as THREE.Node<'vec4'>;
  // Caméra d'ombre orthographique : largeur réelle, sans élargissement, sinon la masse s'épaissirait dans la carte.
  const perspective = projection.element(2).w.abs().greaterThan(0.5);
  const viewPosition = modelViewMatrix.mul(vec4(positionLocal, 1)).xyz,
    axis = modelViewMatrix.mul(vec4(tangent.xyz, 0)).xyz.normalize(),
    toward = select(perspective, viewPosition, vec3(0, 0, -1)).normalize();
  const side = axis.cross(toward).normalize();
  const scale = modelViewMatrix.mul(vec4(1, 0, 0, 0)).xyz.length();
  const profile = mix(float(STRANDS.root), float(1), smoothstep(0, 0.08, along)).mul(
    mix(float(1), float(STRANDS.tip), smoothstep(0.55, 1, along)),
  );
  const width = strandWidth.mul(profile).mul(scale),
    pixel = viewPosition.z.negate().mul(2).div(projection.element(1).y.mul(screenSize.y)),
    least = select(perspective, pixel.mul(strandMinPixels), float(0)),
    drawn = max(width, least);
  const offset = side.mul(drawn.mul(0.5)).mul(tangent.w.sign());
  const position = positionLocal.add(modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(offset, 0))).xyz);
  const ratio = varying(width.div(drawn)) as unknown as THREE.Node<'float'>;
  // Seuil stable par mèche : ni bruit d'écran ni changement d'une image à l'autre à vue fixe.
  const threshold = uv().y.mul(7919.37).fract().mul(0.9).add(0.05);
  const coverage = select(ratio.greaterThan(0.999), float(1), ratio.sub(threshold).div(0.12).add(0.5).clamp());
  return { position, coverage };
}

export function applyStrandNodes(material: THREE.NodeMaterial) {
  const { position, coverage } = build();
  material.positionNode = position as unknown as THREE.Node<'vec3'>;
  material.opacityNode = coverage as unknown as THREE.Node<'float'>;
  material.alphaToCoverage = true;
  return material;
}

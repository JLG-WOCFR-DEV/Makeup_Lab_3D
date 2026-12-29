/**
 * pearl-luster-v1 (OP-22) : matière des perles, sur les bijoux et les perles posées sur la peau.
 *
 * Trois traits d'une vraie perle, d'après l'idée relevée dans Lace Glove (aucun code repris) :
 * - un corps crème, plus profond au bord, où la lumière a traversé plus de nacre ;
 * - une teinte qui glisse du rose, de face, au vert, au bord : interférence d'une plaquette de nacre, dont le trajet
 *   optique raccourcit quand le regard rase la surface ;
 * - un reflet large, venu des couches profondes, sous le reflet net de la surface.
 *
 * Calcul seul : ni texture, ni attribut. Chargé à la demande, éteint par défaut, hors look et hors projet.
 */
import * as THREE from 'three/webgpu';
import { cos, float, mix, normalView, positionViewDirection, vec3 } from 'three/tsl';

export const PEARL_LUSTER = {
  model: 'pearl-luster-v1',
  /** Corps de face et au bord. */
  body: '#f3ebdf',
  deep: '#d3c9b4',
  /** Aplomb du dégradé vers le bord. */
  depth: 2.2,
  /** Plaquette d'aragonite : indice et épaisseur, en nanomètres. */
  index: 1.6,
  plate: 426,
  /** Longueurs d'onde du rouge, du vert et du bleu, en nanomètres. */
  waves: [650, 545, 450],
  /** Part de la teinte dans la couleur du corps et dans ses reflets. */
  tint: 0.064,
  glow: 0.7,
  /** Reflet large des couches profondes, puis reflet net de la surface. */
  ior: 1.66,
  roughness: 0.42,
  clearcoat: 1,
  clearcoatRoughness: 0.07,
} as const;
const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** Teinte d'interférence, à luminance nulle : positive là où la nacre renforce la couleur. `facing` : 1 de face, 0 au bord. */
export function nacreTint(facing: number): [number, number, number] {
  const { index, plate, waves } = PEARL_LUSTER,
    path = 2 * index * plate * Math.sqrt(1 - (1 - facing * facing) / index ** 2),
    [r, g, b] = waves.map(wave => 0.5 + 0.5 * Math.cos((2 * Math.PI * path) / wave)) as [number, number, number],
    luma = r * LUMA[0] + g * LUMA[1] + b * LUMA[2];
  return [r - luma, g - luma, b - luma];
}

export function pearlLusterMaterial() {
  const p = PEARL_LUSTER,
    material = new THREE.MeshPhysicalNodeMaterial({
      color: p.body,
      metalness: 0,
      roughness: p.roughness,
      ior: p.ior,
      clearcoat: p.clearcoat,
      clearcoatRoughness: p.clearcoatRoughness,
    });
  material.name = p.model;
  const body = new THREE.Color(p.body),
    deep = new THREE.Color(p.deep),
    facing = normalView.dot(positionViewDirection).clamp(0, 1).toVar(),
    path = facing
      .mul(facing)
      .oneMinus()
      .div(p.index ** 2)
      .oneMinus()
      .sqrt()
      .mul(2 * p.index * p.plate * 2 * Math.PI),
    waves = cos(vec3(path.div(p.waves[0]), path.div(p.waves[1]), path.div(p.waves[2])))
      .mul(0.5)
      .add(0.5)
      .toVar(),
    tint = waves.sub(waves.dot(vec3(...LUMA))).toVar();
  material.colorNode = mix(
    vec3(body.r, body.g, body.b),
    vec3(deep.r, deep.g, deep.b),
    facing.oneMinus().pow(p.depth),
  ).mul(tint.mul(p.tint).add(1));
  material.specularColorNode = tint.mul(p.glow).add(1).max(float(0));
  return material;
}

/**
 * wet-film-v1 : filtrage analytique de la rugosité GGX et de la normale du film brillant (gloss, baume,
 * fini humide) à partir de la variance écran des normales, adapté de Cookiebubba/Overclock.js
 * (`engine/src/wet-film.js`, licence MIT).
 *
 * 0 texture, 0 attribut, 0 passe ajoutée :
 * - lorsque `gloss <= 0` (peau nue ou maquillage mat), la force vaut 0 → rugosité exacte `0,08` et 0/255 d'écart ;
 * - sous un film gloss/humide, les micro-reliefs plus fins que le pixel élargissent le lobe GGX du vernis
 *   (`(rough⁴ + variance)^0,25`) au lieu de provoquer des points blancs scintillants en gros plan ou en mouvement.
 */
import type * as THREE from 'three/webgpu';
import { float, mix, smoothstep } from 'three/tsl';

export const WET_FILM = {
  model: 'wet-film-v1',
  /** Rugosité de base du vernis clearcoat (identique à studio.ts). */
  baseRoughness: 0.08,
  /** Facteur de variance des dérivées écran de la normale (`|dFdx(N)|² + |dFdy(N)|²`). */
  varianceScale: 0.12,
  /** Plafond de variance ajoutée à rough⁴ (évite de matifier excessivement les contours rasants). */
  maxVariance: 0.115,
  /** Plage de variance dans laquelle la normale du vernis se lisse vers la normale géométrique. */
  blurRange: [0.001, 0.067] as const,
  maxBlur: 0.38,
  /** Seuil de couverture gloss (clearcoat) à partir duquel le filtrage s'active progressivement. */
  glossRange: [0.02, 0.25] as const,
} as const;

type FloatNode = THREE.Node<'float'>;
type Vec3Node = THREE.Node<'vec3'>;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Référence CPU identique au shader TSL (tests unitaires et vérifications de bornes). */
export function wetFilmFilterCpu(
  gloss: number,
  normalDerivSq: number,
  baseRoughness: number = WET_FILM.baseRoughness,
): { roughness: number; blur: number } {
  const variance = Math.min(WET_FILM.maxVariance, Math.max(0, normalDerivSq) * WET_FILM.varianceScale),
    strength = smooth(WET_FILM.glossRange[0], WET_FILM.glossRange[1], gloss),
    r4 = Math.max(0, baseRoughness) ** 4,
    roughness = Math.sqrt(Math.sqrt(r4 + variance * strength)),
    blur = smooth(WET_FILM.blurRange[0], WET_FILM.blurRange[1], variance) * strength * WET_FILM.maxBlur;
  return { roughness, blur };
}

/**
 * Nœuds TSL `clearcoatRoughnessNode` et `clearcoatNormalNode` pour `SkinNodeMaterial`.
 * `gate` (0 ou 1) permet de comparer l'ancien vernis fixe et le film filtré sans recompiler.
 */
export function wetFilmClearcoatNodes({
  normal,
  face,
  gloss,
  gate,
  baseRoughness = WET_FILM.baseRoughness,
}: {
  normal: Vec3Node;
  face: Vec3Node;
  gloss: FloatNode;
  gate: FloatNode;
  baseRoughness?: number;
}): { roughnessNode: FloatNode; normalNode: Vec3Node } {
  const dx = normal.dFdx(),
    dy = normal.dFdy(),
    variance = dx.dot(dx).add(dy.dot(dy)).mul(WET_FILM.varianceScale).min(WET_FILM.maxVariance),
    strength = smoothstep(WET_FILM.glossRange[0], WET_FILM.glossRange[1], gloss).mul(gate),
    r4 = float(baseRoughness ** 4),
    roughnessNode = r4.add(variance.mul(strength)).sqrt().sqrt() as unknown as FloatNode,
    blur = smoothstep(WET_FILM.blurRange[0], WET_FILM.blurRange[1], variance).mul(strength).mul(WET_FILM.maxBlur),
    normalNode = mix(normal, face, blur).normalize() as unknown as Vec3Node;
  return { roughnessNode, normalNode };
}

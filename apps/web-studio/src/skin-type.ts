import * as THREE from 'three/webgpu';
import { texture, uniform } from 'three/tsl';
import { landmarkUV, type CanonicalFace } from '../../../packages/face-canonical/src/model';

/**
 * skin-type-v1 : cosmetic skin types, display only (no look, field, gesture or project data).
 * Each type scales the native skin of the MetaHuman, uniformly or in the T-zone (forehead, nose, chin):
 * roughness (shine), Epic specular, procedural pore depth, Epic normal relief and vellus fuzz.
 * « Normale » multiplies everything by 1: the rendering is exactly skin-shading-v1.
 * The makeup solvers do not see the skin type; its effect on product behaviour needs a later physical model.
 * Not measured: factors are versioned visual choices.
 */
export const SKIN_TYPE = {
  model: 'skin-type-v1',
  /** Factors outside / inside the T-zone. */
  types: {
    normal: { roughness: [1, 1], specular: [1, 1], pores: [1, 1], relief: 1, fuzz: 1 },
    // Sebum: shinier everywhere, a mirror-like film and open pores on the T-zone.
    oily: { roughness: [.85, .6], specular: [1.15, 1.45], pores: [1.15, 1.4], relief: 1, fuzz: .75 },
    // Matte, finer pores, fine lines and flakes that catch grazing light.
    dry: { roughness: [1.18, 1.18], specular: [.85, .85], pores: [.85, .85], relief: 1.1, fuzz: 1.35 },
    // Oily T-zone, normal to dry cheeks.
    combination: { roughness: [1.06, .65], specular: [1, 1.35], pores: [1, 1.3], relief: 1, fuzz: 1 },
    // Deeper creases (Epic normal relief), wider pores, slightly drier surface.
    mature: { roughness: [1.06, 1.06], specular: [.92, .92], pores: [1.35, 1.35], relief: 1.45, fuzz: 1.15 },
  },
  /** T-zone in canonical UV: forehead above the brows between the temples, nose bridge to tip, chin under the lower lip. */
  tZone: { browMargin: .012, noseRadius: .55, chinRadius: [.42, .6], edge: .018, size: 256 },
} as const;
export type SkinType = keyof typeof SKIN_TYPE.types;
export const SKIN_TYPES: readonly { id: SkinType; label: string; hint: string }[] = [
  { id: 'normal', label: 'Normale', hint: 'Rendu de référence, sans ajustement.' },
  { id: 'dry', label: 'Sèche', hint: 'Plus mate, pores fins, ridules et duvet plus visibles.' },
  { id: 'oily', label: 'Grasse', hint: 'Brillante, surtout sur la zone T, pores dilatés.' },
  { id: 'combination', label: 'Mixte', hint: 'Zone T brillante, joues normales.' },
  { id: 'mature', label: 'Mature', hint: 'Plis et pores plus marqués, surface plus sèche.' },
];
export const isSkinType = (value: unknown): value is SkinType => typeof value === 'string' && Object.hasOwn(SKIN_TYPE.types, value);

const smooth = (edge0: number, edge1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0))); return t * t * (3 - 2 * t); };

/** Distance from p to the segment ab, in UV. */
function segmentDistance(px: number, py: number, a: { u: number; v: number }, b: { u: number; v: number }) {
  const dx = b.u - a.u, dy = b.v - a.v, t = Math.min(1, Math.max(0, ((px - a.u) * dx + (py - a.v) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - a.u - t * dx, py - a.v - t * dy);
}

/**
 * T-zone weight per texel of a canonical atlas, rows from the top (v = 1) like the studio's paint textures.
 * Landmarks (MediaPipe canonical): brows 105/334, temples 54/284, nose bridge 168, tip 1, alae 129/358,
 * mouth corners 61/291, lower lip 17, chin 152.
 */
export function tZoneMask(face: CanonicalFace, size: number = SKIN_TYPE.tZone.size) {
  const at = (id: number) => landmarkUV(face, id);
  const { browMargin, noseRadius, chinRadius, edge } = SKIN_TYPE.tZone;
  const brow = Math.max(at(105).v, at(334).v) + browMargin;
  const left = Math.min(at(54).u, at(284).u), right = Math.max(at(54).u, at(284).u);
  const bridge = at(168), tip = at(1), nose = Math.hypot(at(129).u - at(358).u, at(129).v - at(358).v) / 2 * noseRadius;
  const lip = at(17), chin = at(152), mouth = Math.hypot(at(61).u - at(291).u, at(61).v - at(291).v);
  const centre = { u: (lip.u + chin.u) / 2, v: lip.v + (chin.v - lip.v) * .55 };
  const rx = mouth * chinRadius[0], ry = Math.abs(chin.v - lip.v) * chinRadius[1];
  const mask = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size, v = 1 - (y + .5) / size;
    const forehead = smooth(brow - edge, brow + edge, v) * smooth(left - edge, left + edge, u) * (1 - smooth(right - edge, right + edge, u));
    const nasal = 1 - smooth(nose - edge, nose + edge, segmentDistance(u, v, bridge, tip));
    const chinWeight = 1 - smooth(1 - edge / Math.min(rx, ry), 1 + edge / Math.min(rx, ry), Math.hypot((u - centre.u) / rx, (v - centre.v) / ry));
    mask[y * size + x] = Math.round(255 * Math.max(forehead, nasal, chinWeight));
  }
  return mask;
}

/**
 * Uniforms of skin-type-v1 and the T-zone texture, sampled with the surface's canonical coordinates.
 * Switching type changes uniforms only, no recompilation.
 */
export class SkinTypeControls {
  private factors = {
    roughness: [uniform(1), uniform(1)], specular: [uniform(1), uniform(1)], pores: [uniform(1), uniform(1)],
  } as const;
  readonly relief = uniform(1);
  readonly fuzz = uniform(1);
  readonly tZone: THREE.DataTexture;
  type: SkinType = 'normal';
  constructor(face: CanonicalFace, private coordinates: THREE.Node<'vec2'>) {
    const size = SKIN_TYPE.tZone.size, weights = tZoneMask(face, size), rgba = new Uint8Array(size * size * 4);
    for (let i = 0; i < weights.length; i++) rgba.fill(weights[i]!, i * 4, i * 4 + 4);
    this.tZone = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
    this.tZone.flipY = true; this.tZone.minFilter = this.tZone.magFilter = THREE.LinearFilter;
    this.tZone.colorSpace = THREE.NoColorSpace; this.tZone.needsUpdate = true;
  }
  private weight() { return texture(this.tZone, this.coordinates).r; }
  /** outside + (inside − outside)·tZone: exactly 1 for « Normale », unlike mix(), whose (1 − t) + t can miss 1 by an ulp. */
  factor(term: 'roughness' | 'specular' | 'pores'): THREE.Node<'float'> {
    const [outside, inside] = this.factors[term];
    return outside.add(inside.sub(outside).mul(this.weight()));
  }
  set(type: SkinType) {
    const values = SKIN_TYPE.types[type];
    for (const term of ['roughness', 'specular', 'pores'] as const) {
      this.factors[term][0].value = values[term][0]; this.factors[term][1].value = values[term][1];
    }
    this.relief.value = values.relief; this.fuzz.value = values.fuzz; this.type = type;
  }
  dispose() { this.tZone.dispose(); }
}

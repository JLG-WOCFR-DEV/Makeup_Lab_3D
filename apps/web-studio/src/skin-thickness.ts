import * as THREE from 'three/webgpu';
import { attribute, exp, vec3 } from 'three/tsl';

/**
 * skin-thickness-v1 : translucency of skin-shading-v1 driven by the thickness of the head under each
 * skin vertex (scripts/prepare-skin-thickness.mjs), instead of the screen-space curvature that lit
 * eyelids, lip edges and nostril rims from behind. Light crossing t millimetres of tissue keeps
 * exp(−t / ℓ) per channel; red travels furthest. Display only. Without the data, skin-shading-v1 is unchanged.
 * Not measured: mean free paths are versioned visual choices in the range of published skin profiles.
 */
export const SKIN_THICKNESS = {
  model: 'skin-thickness-v1',
  /** Per RGB channel, millimetres. */
  meanFreePathMm: [2.2, .9, .5],
  /** Strength of the back-lit term, in place of the translucency scale and tint of skin-shading-v1. */
  scale: 1.6,
  encoding: { step: .1, max: 25.5 },
} as const;

export interface SkinThicknessMetadata { model: string; geometrySha256: string; vertices: number; file: string; sha256: string; encoding: string; unit: string; step: number; max: number }

/** Checks the metadata against the loaded GLB; throws on any mismatch. */
export function parseSkinThickness(value: unknown, geometrySha256: string, vertices: number): SkinThicknessMetadata {
  const meta = value as Partial<SkinThicknessMetadata> | null;
  if (!meta || meta.model !== SKIN_THICKNESS.model || meta.encoding !== 'uint8' || meta.unit !== 'mm' || meta.step !== SKIN_THICKNESS.encoding.step
    || meta.max !== SKIN_THICKNESS.encoding.max || typeof meta.file !== 'string' || !/^skin-thickness\.[0-9a-f]{12}\.bin$/.test(meta.file)
    || typeof meta.sha256 !== 'string') throw new Error('Épaisseur de peau incompatible.');
  if (meta.geometrySha256 !== geometrySha256 || meta.vertices !== vertices) throw new Error('Épaisseur de peau calculée pour un autre GLB.');
  return meta as SkinThicknessMetadata;
}

/** Millimetres per vertex, from the quantized file. */
export function decodeSkinThickness(bytes: Uint8Array, meta: SkinThicknessMetadata) {
  if (bytes.length !== meta.vertices) throw new Error('Épaisseur de peau tronquée.');
  return Float32Array.from(bytes, value => value * meta.step);
}

/**
 * Loads the thickness of a face, or null when the face has none (skin-shading-v1 then keeps its curvature).
 * A present but inconsistent file is an error: it would light the wrong vertices.
 */
export async function loadSkinThickness(directory: string, geometrySha256: string, vertices: number) {
  const response = await fetch(directory + 'skin-thickness.json');
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Épaisseur de peau indisponible (${response.status}).`);
  const meta = parseSkinThickness(await response.json(), geometrySha256, vertices);
  const data = await fetch(directory + meta.file);
  if (!data.ok) throw new Error(`Épaisseur de peau indisponible (${data.status}).`);
  const bytes = new Uint8Array(await data.arrayBuffer());
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
  if (digest !== meta.sha256) throw new Error('Épaisseur de peau modifiée.');
  return decodeSkinThickness(bytes, meta);
}

export const THICKNESS_ATTRIBUTE = 'skinThickness';

/** Transmittance through the thickness attribute, per channel, times the strength of the term. */
export function thicknessTransmission(): THREE.Node<'vec3'> {
  const [r, g, b] = SKIN_THICKNESS.meanFreePathMm, thickness = attribute(THICKNESS_ATTRIBUTE, 'float');
  return exp(vec3(thickness.div(-r), thickness.div(-g), thickness.div(-b))).mul(SKIN_THICKNESS.scale) as THREE.Node<'vec3'>;
}

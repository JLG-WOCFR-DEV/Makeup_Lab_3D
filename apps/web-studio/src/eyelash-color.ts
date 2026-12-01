import * as THREE from 'three/webgpu';
import { attribute, mix, select, uniform, vec3 } from 'three/tsl';

export const EYELASH_COLOR_V1 = { model: 'eyelash-color-v1', detailFloor: 0.8, detailGain: 0.2 } as const;
export const EYELASH_COLOR = { ...EYELASH_COLOR_V1, model: 'eyelash-color-v2' } as const;
export const EYELASH_COLORS = [
  { value: 'native', label: 'Couleur native' },
  { value: '#171311', label: 'Noir' },
  { value: '#493026', label: 'Brun' },
  { value: '#79533b', label: 'Châtain' },
  { value: '#a2633c', label: 'Roux' },
  { value: '#c6a16b', label: 'Blond' },
  { value: '#274fa4', label: 'Bleu' },
  { value: '#743452', label: 'Prune' },
] as const;
export type EyelashColor = 'native' | `#${string}`;
export const isEyelashColor = (value: unknown): value is EyelashColor =>
  typeof value === 'string' && (value === 'native' || /^#[\da-f]{6}$/i.test(value));
export const eyelashColor = (value: unknown): EyelashColor =>
  isEyelashColor(value) ? (value.toLowerCase() as EyelashColor) : 'native';
export const eyelashColorChoice = (value: EyelashColor) =>
  EYELASH_COLORS.some(entry => entry.value === value) ? value : 'custom';
export const eyelashColorIntensity = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.max(0, Math.min(1, value)) * 100) / 100 : 1;

/** Le sélecteur DialKit peut émettre OKLCH/P3 : conversion locale en sRGB opaque avant mémorisation. */
export function eyelashPickerColor(value: unknown): EyelashColor | null {
  if (isEyelashColor(value)) return eyelashColor(value);
  if (typeof value !== 'string' || value.length > 160 || typeof CSS === 'undefined' || !CSS.supports('color', value))
    return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const rgba = context.getImageData(0, 0, 1, 1).data;
  if (rgba[3] !== 255) return null;
  // oxlint-disable-next-line unicorn/no-useless-spread -- a typed array's map would coerce the hex strings back to numbers
  return ('#' + [...rgba.slice(0, 3)].map(channel => channel.toString(16).padStart(2, '0')).join('')) as EyelashColor;
}

interface LashColors {
  upper: THREE.UniformNode<'vec4', THREE.Vector4>;
  lower: THREE.UniformNode<'vec4', THREE.Vector4>;
}
const colors = new WeakMap<THREE.Mesh, LashColors>();
/** Un jeu d'uniformes par maillage : aucune teinte partagée entre studios ou avatars. */
export function eyelashColorUniforms(mesh: THREE.Mesh): LashColors {
  let state = colors.get(mesh);
  if (!state) {
    state = { upper: uniform(new THREE.Vector4(0, 0, 0, 0)), lower: uniform(new THREE.Vector4(0, 0, 0, 0)) };
    colors.set(mesh, state);
  }
  return state;
}
export function setEyelashColors(
  mesh: THREE.Mesh,
  settings: {
    upper: { color: EyelashColor; colorIntensity?: number };
    lower: { color: EyelashColor; colorIntensity?: number };
  },
) {
  const state = eyelashColorUniforms(mesh);
  for (const row of ['upper', 'lower'] as const) {
    const value = settings[row].color,
      linear = new THREE.Color(value === 'native' ? '#000000' : value);
    state[row].value.set(
      linear.r,
      linear.g,
      linear.b,
      value === 'native' ? 0 : eyelashColorIntensity(settings[row].colorIntensity),
    );
  }
}
/** Couleur linéaire sous le film de mascara ; l'identifiant anatomique est constant dans chaque tube. */
export function eyelashBaseColor(mesh: THREE.Mesh, native: THREE.Node<'vec3'>): THREE.Node<'vec3'> {
  if (!mesh.geometry.hasAttribute('lashRow')) return native; // Comparaisons historiques en cartes.
  const state = eyelashColorUniforms(mesh),
    color = select(attribute('lashRow', 'float').greaterThan(0.5), state.upper, state.lower);
  const detail = native
    .dot(vec3(0.2126, 0.7152, 0.0722))
    .mul(EYELASH_COLOR.detailGain)
    .add(EYELASH_COLOR.detailFloor);
  return mix(native, color.rgb.mul(detail), color.a);
}

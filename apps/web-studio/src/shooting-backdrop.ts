import * as THREE from 'three/webgpu';
import type { LightingPreset } from './lighting';

/** Décors procéduraux légers du mode Shooting (lot 32) : 0 texture peau, +0 pipeline au chargement. */
export type ShootingBackdropId = 'none' | 'cream' | 'night-bokeh' | 'golden-hour' | 'editorial-neon';
export interface ShootingBackdropSpec {
  readonly id: ShootingBackdropId;
  readonly label: string;
  readonly suggestedLighting?: LightingPreset;
  readonly blur: number;
  readonly stops: readonly string[];
  readonly bokeh: readonly string[];
  readonly seed: number;
}

const SPECS: readonly [
  ShootingBackdropId,
  string,
  LightingPreset | undefined,
  number,
  readonly string[],
  readonly string[],
  number,
][] = [
  ['none', 'Neutre studio', undefined, 0, ['#e7e7e3'], [], 0],
  [
    'cream',
    'Studio crème',
    'clamshell',
    0.08,
    ['#f5efe6', '#ebe1d3', '#d8c9b8'],
    ['#fff9f0', '#f6dfbe', '#ffffff', '#e8cbb0'],
    101,
  ],
  [
    'night-bokeh',
    'Nuit bokeh',
    'evening',
    0.14,
    ['#101326', '#1d1836', '#0b0c18'],
    ['#ffd89b', '#ffae70', '#c7b8ff', '#fff0c9'],
    202,
  ],
  [
    'golden-hour',
    'Golden hour',
    'golden',
    0.12,
    ['#463759', '#c87355', '#f2b879', '#7a4739'],
    ['#ffe6ad', '#ffbe7d', '#ff9f87', '#fff4d4'],
    303,
  ],
  [
    'editorial-neon',
    'Éditorial néon',
    'stage',
    0.15,
    ['#140e24', '#2b133d', '#0a1829'],
    ['#ff4fd8', '#42e8ff', '#a86bff', '#ff94c2'],
    404,
  ],
];

export const SHOOTING_BACKDROPS: readonly ShootingBackdropSpec[] = SPECS.map(
  ([id, label, suggestedLighting, blur, stops, bokeh, seed]) => ({
    id,
    label,
    suggestedLighting,
    blur,
    stops,
    bokeh,
    seed,
  }),
);

/** Génère un décor bokeh équirectangulaire localement sur Canvas2D (0 réseau). */
export function createShootingBackdropTexture(id: ShootingBackdropId): THREE.CanvasTexture | null {
  const spec = SHOOTING_BACKDROPS.find(e => e.id === id);
  if (!spec || id === 'none' || typeof document === 'undefined') return null;
  const w = 1024,
    h = 512,
    c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  drawBokehBackdrop(ctx, w, h, spec.stops, spec.bokeh, spec.seed);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Dégradé vertical puis orbes de bokeh déterministes ; partagé par les décors du Shooting et l'ambiance de l'Atelier FX. */
export function drawBokehBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  stops: readonly string[],
  bokeh: readonly string[],
  seed: number,
) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  stops.forEach((col, i) => g.addColorStop(i / Math.max(1, stops.length - 1), col));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  let s = seed | 0;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < 40; i++) {
    const x = next() * w,
      y = (0.14 + next() * 0.72) * h,
      r = (i < 12 ? 42 + next() * 54 : 10 + next() * 26) * (0.85 + 0.3 * next()),
      col = bokeh[i % bokeh.length]!;
    const orb = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    orb.addColorStop(0, col);
    orb.addColorStop(0.72, col);
    orb.addColorStop(1, 'transparent');
    ctx.globalAlpha = i < 12 ? 0.16 + next() * 0.12 : 0.22 + next() * 0.28;
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** Éclat spéculaire de flash + grain argentique subtil déterministe sur une capture photo. */
export function applyShootingPhotoFinish(
  canvas: HTMLCanvasElement,
  options: { flash?: boolean; flashStrength?: number; grain?: number } = {},
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const { width: w, height: h } = canvas;
  if (options.flash) {
    const k = Math.max(0, Math.min(1, options.flashStrength ?? 0.22));
    const g = ctx.createRadialGradient(w * 0.5, h * 0.36, w * 0.04, w * 0.5, h * 0.36, Math.max(w, h) * 0.65);
    g.addColorStop(0, `rgba(255,252,246,${(k * 0.65).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(255,248,238,${(k * 0.22).toFixed(3)})`);
    g.addColorStop(1, 'rgba(18,14,22,0.12)');
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
  const grain = options.grain ?? (options.flash ? 0.032 : 0);
  if (grain > 0 && w > 0 && h > 0) {
    const img = ctx.getImageData(0, 0, w, h),
      d = img.data,
      amp = Math.round(grain * 255);
    let s = (w * 73856093) ^ (h * 19349663) ^ 0x9e3779b9;
    for (let i = 0; i < d.length; i += 4) {
      s = (Math.imul(s, 1664525) + 1013904223) | 0;
      const n = (((s >>> 24) / 255) * 2 - 1) * amp;
      d[i] = Math.max(0, Math.min(255, d[i]! + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1]! + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2]! + n));
    }
    ctx.putImageData(img, 0, 0);
  }
  return canvas;
}

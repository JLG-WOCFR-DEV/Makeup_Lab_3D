/**
 * eye-caustics-v1 : caustiques de la cornée sur l'iris (OP-22 / OP-28).
 *
 * Algorithme et géométrie physiologique de la cornée adaptés de `EddizEge/nobody`
 * (`src/goz/kostik.ts` et `src/goz/olcu.ts`, licence MIT — Copyright (c) Ediz Ege Mercan).
 *
 * La cornée bombée (n = 1,376) réfracte la lumière incidente et la concentre en un croissant lumineux sur le bord
 * opposé de l'iris, tandis que le bord face à la lumière reste plus ombré. Par symétrie de révolution autour de
 * l'axe optique, une table 3D `64 × 64 × 16` (16 angles d'incidence de 0° à 88°) suffit : elle est calculée une seule
 * fois sur le processeur (~15 ms) à la première activation, puis lue en un seul échantillon trilinéaire sur le GPU.
 *
 * - Module chargé à la demande (`import()`) seulement quand l'option est active (éteinte par défaut).
 * - Hors look et hors projet ; aucune texture ajoutée à la peau.
 */
import * as THREE from 'three/webgpu';

export const EYE_CAUSTICS = {
  model: 'eye-caustics-v1',
  /** Résolution spatiale de la grille d'iris (64 × 64) et nombre d'angles d'incidence (0° → 88°). */
  grid: 64,
  angles: 16,
  halfWidthMm: 6.4,
  maxAngleDeg: 88,
  /** Rayon de l'iris en mm (table) et en UV (carte Epic). */
  irisRadiusMm: 5.9,
  irisRadiusUV: 0.15,
  /** Échelle d'encodage 8 bits : 255 représente 3,5× l'éclairement plat perpendiculaire. */
  maxIrradiance: 3.5,
  /** Échantillons par côté du faisceau incident lors de la construction de la table. */
  beamSamples: 180,
} as const;

export type EyeCausticsModel = 'off' | typeof EYE_CAUSTICS.model;

/** Dimensions physiologiques de l'œil en mm (d'après `nobody/src/goz/olcu.ts`, MIT), indice de cornée d'eye-shading-v2. */
const EYE_MM = {
  scleraR: 11.6,
  corneaR: 7.8,
  conicQ: -0.2,
  apexZ: 12.6,
  irisR: 5.9,
  verticalRatio: 11.3 / 11.8,
  blendK: 0.25,
  irisDepthPupil: 3.1,
  irisDepthLimbus: 3.35,
  pupilR: 1.65,
  ior: 1.376,
} as const;

type V3 = [number, number, number];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Distance signée approchée et gradient à la jonction lisse sclère + conique cornéenne (mm). */
function corneaSurface(p: V3): { f: number; g: V3 } {
  const { scleraR, corneaR, conicQ, apexZ, blendK } = EYE_MM;
  const r = Math.hypot(p[0], p[1], p[2]);
  const fa = r - scleraR;
  const s = apexZ - p[2];
  const r2 = p[0] * p[0] + p[1] * p[1];
  const fk = (r2 + (1 + conicQ) * s * s - 2 * corneaR * s) / (2 * corneaR);
  const h = clamp(0.5 + (0.5 * (fa - fk)) / blendK);
  const f = fa + (fk - fa) * h - blendK * h * (1 - h);
  const invR = 1 / (r || 1);
  const ga: V3 = [p[0] * invR, p[1] * invR, p[2] * invR];
  const gk: V3 = [p[0] / corneaR, p[1] / corneaR, (corneaR - (1 + conicQ) * s) / corneaR];
  return {
    f,
    g: [ga[0] + (gk[0] - ga[0]) * h, ga[1] + (gk[1] - ga[1]) * h, ga[2] + (gk[2] - ga[2]) * h],
  };
}

function intersectCornea(o: V3, d: V3): number {
  const { scleraR, corneaR, conicQ, apexZ } = EYE_MM;
  const b = dot(o, d),
    c = dot(o, o) - scleraR * scleraR,
    disc = b * b - c;
  let t = disc >= 0 ? -b - Math.sqrt(disc) : 1e9;
  const s0 = apexZ - o[2];
  const A = d[0] * d[0] + d[1] * d[1] + (1 + conicQ) * d[2] * d[2];
  const B = o[0] * d[0] + o[1] * d[1] - (1 + conicQ) * s0 * d[2] + corneaR * d[2];
  const C = o[0] * o[0] + o[1] * o[1] + (1 + conicQ) * s0 * s0 - 2 * corneaR * s0;
  const E = B * B - A * C;
  if (E >= 0) t = Math.min(t, (-B - Math.sqrt(E)) / A);
  if (t > 1e8) return -1;
  for (let i = 0; i < 4; i++) {
    const q = corneaSurface(add(o, scale(d, t)));
    t -= q.f / Math.min(-0.15, dot(q.g, d));
  }
  return t;
}

function refractRay(d: V3, n: V3, eta: number): V3 | null {
  const c = -dot(d, n),
    k = 1 - eta * eta * (1 - c * c);
  return k < 0 ? null : add(scale(d, eta), scale(n, eta * c - Math.sqrt(k)));
}

function fresnelDielectric(cosI: number, n = EYE_MM.ior): number {
  const g = Math.sqrt(n * n - 1 + cosI * cosI),
    a = (g - cosI) / (g + cosI),
    b = (cosI * (g + cosI) - 1) / (cosI * (g - cosI) + 1);
  return 0.5 * a * a * (1 + b * b);
}

const irisPlaneZ = (r: number) =>
  EYE_MM.apexZ -
  (EYE_MM.irisDepthPupil +
    ((EYE_MM.irisDepthLimbus - EYE_MM.irisDepthPupil) * (r - EYE_MM.pupilR)) / (EYE_MM.irisR - EYE_MM.pupilR));

function traceToIris(o: V3, d: V3): { p: V3; cosI: number; entry: V3 } | null {
  const t = intersectCornea(o, d);
  if (t < 0) return null;
  const entry = add(o, scale(d, t));
  if (entry[2] < 0) return null;
  const n = norm(corneaSurface(entry).g),
    cosI = -dot(d, n);
  if (cosI <= 0) return null;
  const refr = refractRay(d, n, 1 / EYE_MM.ior);
  if (!refr || refr[2] >= 0) return null;
  let u = 0;
  for (let i = 0; i < 4; i++) {
    const q = add(entry, scale(refr, u));
    u += (irisPlaneZ(Math.max(EYE_MM.pupilR, Math.hypot(q[0], q[1]))) - q[2]) / refr[2];
  }
  return { p: add(entry, scale(refr, u)), cosI, entry };
}

/**
 * Calcule la table 3D `grid × grid × angles` d'éclairement caustique sur l'iris (lumière incidente depuis +x, +z).
 * Retourne les valeurs physiques brutes (1,0 = éclairement plat perpendiculaire).
 */
export function buildEyeCausticsTable(samples: number = EYE_CAUSTICS.beamSamples): Float32Array {
  const { grid: n, angles, halfWidthMm: half, maxAngleDeg } = EYE_CAUSTICS;
  const out = new Float32Array(angles * n * n);
  const cell = (2 * half) / n;
  const aperture = 8.2;
  const dA = ((2 * aperture) / samples) ** 2;
  const accum = new Float64Array(n * n);

  for (let k = 0; k < angles; k++) {
    accum.fill(0);
    const angleRad = (((maxAngleDeg * k) / (angles - 1)) * Math.PI) / 180;
    const s = Math.sin(angleRad),
      c = Math.cos(angleRad);
    const d: V3 = [-s, 0, -c];
    const X: V3 = [c, 0, -s];
    for (let j = 0; j < samples; j++) {
      const y = (((j + 0.5) / samples) * 2 - 1) * aperture;
      for (let i = 0; i < samples; i++) {
        const x = (((i + 0.5) / samples) * 2 - 1) * aperture;
        const origin: V3 = [X[0] * x + s * 40, y, X[2] * x + c * 40 + 9];
        const hit = traceToIris(origin, d);
        if (!hit) continue;
        const rg = Math.hypot(hit.entry[0], hit.entry[1] / EYE_MM.verticalRatio);
        const w = (1 - fresnelDielectric(hit.cosI)) * (1 - smooth(5.5, 6.3, rg)) * dA;
        if (w <= 0) continue;
        const u = (hit.p[0] + half) / cell - 0.5,
          t = (hit.p[1] + half) / cell - 0.5;
        const iu = Math.floor(u),
          it = Math.floor(t);
        for (let b = 0; b < 2; b++) {
          const r = it + b;
          if (r < 0 || r >= n) continue;
          const wy = b ? t - it : 1 - t + it;
          for (let e = 0; e < 2; e++) {
            const p = iu + e;
            if (p < 0 || p >= n) continue;
            accum[r * n + p]! += w * (e ? u - iu : 1 - u + iu) * wy;
          }
        }
      }
    }
    // Filtre tente 3×3 : lisse le bruit de discrétisation tout en préservant le croissant caustique.
    const cellArea = cell * cell;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let sum = 0,
          wSum = 0;
        for (let q = -1; q <= 1; q++) {
          const J = j + q;
          if (J < 0 || J >= n) continue;
          const wy = 2 - Math.abs(q);
          for (let p = -1; p <= 1; p++) {
            const I = i + p;
            if (I < 0 || I >= n) continue;
            const w = (2 - Math.abs(p)) * wy;
            sum += accum[J * n + I]! * w;
            wSum += w;
          }
        }
        out[k * n * n + j * n + i] = sum / wSum / cellArea;
      }
    }
  }
  return out;
}

let cachedTexture: THREE.Data3DTexture | null = null;

/** Texture 3D `64 × 64 × 16` RGBA8 partagée par les deux yeux (calculée une fois à la première activation). */
export function eyeCausticsTexture(): THREE.Data3DTexture {
  if (cachedTexture) return cachedTexture;
  const { grid, angles, maxIrradiance } = EYE_CAUSTICS;
  const table = buildEyeCausticsTable();
  const rgba = new Uint8Array(table.length * 4);
  for (let i = 0; i < table.length; i++) {
    const v = Math.round(clamp(table[i]! / maxIrradiance) * 255);
    rgba[i * 4] = v;
    rgba[i * 4 + 1] = v;
    rgba[i * 4 + 2] = v;
    rgba[i * 4 + 3] = 255;
  }
  const tex = new THREE.Data3DTexture(rgba, grid, grid, angles);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedTexture = tex;
  return tex;
}

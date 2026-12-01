import type { CosmeticProduct } from '../../domain/src';

/**
 * Optical composition of the painted fields. `alpha` is the historical per-layer alpha stack;
 * `pigment-km-v1` is a two-flux Kubelka-Munk model in linear RGB. It changes no physical field,
 * gesture or project: only how the fields of a texel turn into a colour.
 *
 * pigment-km-v1 treats every non-gloss product on a texel as one mixed film: absorption K and
 * scattering S add up, weighted by each layer's optical depth (the historical
 * 2.3·amount + absorption·pigment). The film then lies over the skin as a finite Kubelka layer,
 * with interreflections. Normalized and uncalibrated: not a measured cosmetic optics model.
 */
export type PigmentModel = 'alpha' | 'pigment-km-v1';
export const PIGMENT_MODELS: readonly PigmentModel[] = ['alpha', 'pigment-km-v1'];
export const isPigmentModel = (value: unknown): value is PigmentModel => PIGMENT_MODELS.includes(value as PigmentModel);
type Vec3 = [number, number, number];

/**
 * Frozen pigment-km-v1 fit. Per channel, the scattering scale is chosen so that one product alone
 * reproduces the historical alpha stack over these depths and backgrounds (least squares);
 * mixing two products is where the models differ.
 */
export const KM_FIT = {
  depths: [0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.5, 2, 3],
  backgrounds: [0.15, 0.25, 0.35, 0.45, 0.55],
  logRange: [-7, 3],
  iterations: 80,
} as const;
/** Beyond this the film is opaque in float32; caps sinh/cosh. */
export const KM_MAX_DEPTH = 40;

/** Reflectance and transmittance of a Kubelka layer with total absorption k and scattering s. */
export function kmLayer(k: number, s: number) {
  const q = Math.min(KM_MAX_DEPTH, Math.sqrt(k * k + 2 * k * s));
  // sinh(q)/q, stable at q → 0 where the layer vanishes or only absorbs.
  const shq = q < 1e-2 ? 1 + (q * q) / 6 + q ** 4 / 120 : Math.sinh(q) / q;
  const d = (s + k) * shq + Math.cosh(q);
  return { reflectance: (s * shq) / d, transmittance: 1 / d };
}
/** Film over a background of reflectance rg, interreflections included. */
export function kmOver(k: number, s: number, rg: number) {
  const { reflectance, transmittance } = kmLayer(k, s);
  return reflectance + (transmittance * transmittance * rg) / (1 - reflectance * rg);
}

function fitScattering(masstone: number) {
  const ratio = (1 - masstone) ** 2 / (2 * masstone);
  const error = (logScale: number) => {
    const scale = Math.exp(logScale);
    let sum = 0;
    for (const rg of KM_FIT.backgrounds)
      for (const depth of KM_FIT.depths) {
        const alpha = 1 - Math.exp(-depth),
          target = rg * (1 - alpha) + masstone * alpha;
        sum += (kmOver(depth * scale * ratio, depth * scale, rg) - target) ** 2;
      }
    return sum;
  };
  // Golden-section search, fixed iterations: identical coefficients on every machine.
  const golden = (Math.sqrt(5) - 1) / 2;
  let [a, b] = KM_FIT.logRange as readonly [number, number] as [number, number];
  let c = b - golden * (b - a),
    d = a + golden * (b - a),
    fc = error(c),
    fd = error(d);
  for (let i = 0; i < KM_FIT.iterations; i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - golden * (b - a);
      fc = error(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + golden * (b - a);
      fd = error(d);
    }
  }
  const scale = Math.exp((a + b) / 2);
  return { absorption: scale * ratio, scattering: scale };
}

const cache = new Map<string, { absorption: Vec3; scattering: Vec3 }>();
/** Per unit optical depth. Gloss is colourless and contributes nothing to the colour film. */
export function kmCoefficients(product: CosmeticProduct): { absorption: Vec3; scattering: Vec3 } {
  if (product.family === 'gloss') return { absorption: [0, 0, 0], scattering: [0, 0, 0] };
  const tint = product.parameters.opticalTintLinear.map(value => Math.min(1, Math.max(1e-3, value))) as Vec3,
    key = tint.join();
  let value = cache.get(key);
  if (!value) {
    const channels = tint.map(fitScattering);
    value = {
      absorption: channels.map(channel => channel.absorption) as Vec3,
      scattering: channels.map(channel => channel.scattering) as Vec3,
    };
    cache.set(key, value);
  }
  return { absorption: [...value.absorption], scattering: [...value.scattering] };
}

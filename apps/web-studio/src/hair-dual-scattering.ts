import type * as THREE from 'three/webgpu';
import { cameraViewMatrix, exp, float, materialEnvIntensity, max, pmremTexture, sqrt, vec3 } from 'three/tsl';
import { HAIR_VOLUME, hairVolumeLayers, layersToward } from './hair-volume';

/**
 * hair-shading-v10 : hair-shading-v9 unchanged for coverage, fibres, camera stabilisation and shadows; only the light
 * transport changes, on separate materials so that v1–v9 keep their exact nodes.
 * - hair-dual-scattering-v1: back and forward energy of one fibre (a_b, a_f) integrated from the Chiang 2016 fibre,
 *   not fitted to a colour (`scripts/hair-dual-scattering-fit.mjs`, table in the 4 November report). Colour of the
 *   volume after Zinke 2008: forward-scattered light keeps a widened highlight, back-scattering follows A_b.
 * - Environment: reflection cone R on both sides of the fibre, tinted TRT, and TT through the hair. All are lookups into
 *   the studio's PMREM, weighted by the lobe integrals of Karis, and occluded by hair-volume-v1.
 * Not measured: the fit describes the fibre model, the constants below stay versioned visual choices.
 */
export const HAIR_SHADING_V10 = {
  model: 'hair-shading-v10',
  scattering: 'hair-dual-scattering-v1',
  volume: HAIR_VOLUME.model,
  /** a(σ) = floor + span · exp(−k σ^q), per colour channel, for a fibre of unit radius, β_n = 0.3, η = 1.55. */
  forward: { floor: 0.0624, span: 0.7861, k: 2.04, q: 0.99 },
  back: { floor: 0.0591, span: 0.0924, k: 3.68, q: 0.96 },
  /** Fibres crossed per card layer of the deep map or of the grid (a card shows several overlapping strands). */
  fibresPerLayer: 2,
  /** Densities of Zinke's approximation, longitudinal width of the back-scattering. */
  forwardDensity: 0.7,
  backDensity: 0.7,
  backWidth: 0.3,
  /** Extra longitudinal variance per fibre crossed, in sin θ units. */
  forwardVariance: 0.02,
  /** Environment: azimuth of the two R lookups, lobe integrals of R, TT and TRT (Karis's forms, around the circle);
   * R and TT spread far in azimuth, hence their PMREM blur; TT also crosses the volume on a longer path. */
  environment: {
    azimuth: Math.PI / 4,
    reflection: 0.055,
    reflectionBlur: 1.8,
    transmission: 0.96,
    secondary: 0.05,
    gain: 1,
    diffuse: 1,
    ttPath: 2.2,
    trtPath: 4.4,
    ttBlur: 0.6,
    ttExtinction: 1.6,
  },
  /** Extinction per card layer, as the deep opacity map; layers of the fragment's own voxels, not in front of it. */
  extinction: 0.8,
  selfLayers: 1,
} as const;

/** CPU mirrors of the shader, for tests and reports. */
const lobe = ({ floor, span, k, q }: { floor: number; span: number; k: number; q: number }, sigma: number) =>
  floor + span * Math.exp(-k * sigma ** q);
export const fibreForward = (sigma: number) => lobe(HAIR_SHADING_V10.forward, sigma);
export const fibreBack = (sigma: number) => lobe(HAIR_SHADING_V10.back, sigma);
/** A_b of Zinke 2008: one and three back-scattering events between forward scatterings. */
export function volumeBackScattering(sigma: number) {
  const af = fibreForward(sigma) ** 2,
    ab = fibreBack(sigma),
    rest = 1 - af;
  return (ab * af) / rest + (ab ** 3 * af) / rest ** 3;
}

type Vec3Node = THREE.Node<'vec3'>;
type FloatNode = THREE.Node<'float'>;
const asVec3 = (node: unknown) => node as Vec3Node;
const asFloat = (node: unknown) => node as FloatNode;
const albedo = ({ floor, span, k, q }: { floor: number; span: number; k: number; q: number }, sigma: Vec3Node) =>
  asVec3(
    exp(sigma.max(1e-4).pow(vec3(q)).mul(-k))
      .mul(span)
      .add(floor),
  );
const forwardAlbedo = (sigma: Vec3Node) => albedo(HAIR_SHADING_V10.forward, sigma),
  backAlbedo = (sigma: Vec3Node) => albedo(HAIR_SHADING_V10.back, sigma);
const backScattering = (forward: Vec3Node, back: Vec3Node) => {
  const af = forward.mul(forward),
    rest = af.oneMinus();
  return asVec3(
    back
      .mul(af)
      .div(rest)
      .add(back.mul(back).mul(back).mul(af).div(rest.mul(rest).mul(rest))),
  );
};
const forwardThrough = (forward: Vec3Node, fibres: FloatNode) =>
  asVec3(exp(forward.log().mul(fibres)).mul(HAIR_SHADING_V10.forwardDensity));

export interface DualScatteringInput {
  theta: FloatNode;
  cosD: FloatNode;
  shift: FloatNode;
  width: FloatNode;
  sigma: Vec3Node;
  layers: FloatNode;
  direct: FloatNode;
  gaussian: (width: FloatNode, x: FloatNode) => FloatNode;
}
/** What a light adds to the single scattering of the visible fibre, once it has crossed `layers` card layers. */
export function directMultipleScattering({
  theta,
  cosD,
  shift,
  width,
  sigma,
  layers,
  direct,
  gaussian,
}: DualScatteringInput) {
  const { fibresPerLayer, forwardVariance, backDensity, backWidth } = HAIR_SHADING_V10;
  const forward = forwardAlbedo(sigma),
    back = backAlbedo(sigma),
    fibres = layers.mul(fibresPerLayer);
  const global = asVec3(forwardThrough(forward, fibres).sub(direct).max(0));
  const spread = gaussian(
    asFloat(sqrt(width.mul(width).mul(width).mul(width).add(fibres.mul(forwardVariance)))),
    theta,
  );
  const highlight = asVec3(
    global
      .mul(spread)
      .mul(forward.add(back))
      .div(2 * Math.PI),
  );
  const local = gaussian(float(backWidth), theta.add(shift.mul(2)))
    .mul((2 * backDensity) / Math.PI)
    .div(cosD.mul(cosD).max(0.25));
  return asVec3(highlight.add(backScattering(forward, back).mul(local).mul(global.add(direct))));
}

export interface EnvironmentInput {
  fibre: Vec3Node;
  view: Vec3Node;
  sigma: Vec3Node;
  shift: FloatNode;
  width: FloatNode;
  density: FloatNode;
  environment: THREE.Texture;
  /** Poids du TT de l'environnement (hair-shading-v17 : ttGain) ; 1 par défaut. */
  transmission?: FloatNode;
}
/** Radiance of the environment reaching the camera through the hair; `specular` and `diffuse` before occlusion by the card depth. */
export function environmentScattering({
  fibre,
  view,
  sigma,
  shift,
  width,
  density,
  environment,
  transmission,
}: EnvironmentInput) {
  const { environment: weights, fibresPerLayer, extinction, selfLayers } = HAIR_SHADING_V10;
  const sinV = fibre.dot(view),
    perp = asVec3(view.sub(fibre.mul(sinV)).div(sqrt(float(1).sub(sinV.mul(sinV)).max(1e-4))));
  const side = asVec3(fibre.cross(perp));
  const toWorld = (direction: Vec3Node) =>
    asVec3(
      (direction as unknown as { transformDirection(matrix: unknown): Vec3Node }).transformDirection(cameraViewMatrix),
    );
  const radiance = (direction: Vec3Node, level: FloatNode) =>
    asVec3((pmremTexture as unknown as (...inputs: unknown[]) => Vec3Node)(environment, direction, level)).mul(
      materialEnvIntensity,
    ) as Vec3Node;
  /** Direction d'azimut `around`, sur le cône longitudinal sin θ = −sin θ_v + offset. */
  const cone = (around: Vec3Node, offset: FloatNode) => {
    const along = sinV.negate().add(offset).clamp(-0.99, 0.99);
    return toWorld(
      asVec3(
        around
          .mul(sqrt(float(1).sub(along.mul(along))))
          .add(fibre.mul(along))
          .normalize(),
      ),
    );
  };
  const layers = hairVolumeLayers(),
    crossing = (direction: Vec3Node, skipped: number, scale = 1) =>
      exp(
        layersToward(layers, direction)
          .sub(skipped)
          .max(0)
          .mul(density)
          .mul(-extinction * scale),
      );
  const cosA = Math.cos(weights.azimuth),
    sinA = Math.sin(weights.azimuth);
  const reflected = cone(perp, shift.mul(-2)),
    transmitted = cone(perp.negate() as Vec3Node, shift);
  const blur = width.mul(weights.reflectionBlur).min(1);
  const r = radiance(cone(asVec3(perp.mul(cosA).add(side.mul(sinA))), shift.mul(-2)), blur)
    .add(radiance(cone(asVec3(perp.mul(cosA).sub(side.mul(sinA))), shift.mul(-2)), blur))
    .mul(0.5 * weights.reflection);
  const trt = radiance(cone(perp, shift.mul(4)), width.mul(Math.SQRT2))
    .mul(exp(sigma.mul(-weights.trtPath)))
    .mul(weights.secondary);
  const tt = radiance(transmitted, float(weights.ttBlur))
    .mul(exp(sigma.mul(-weights.ttPath)))
    .mul(weights.transmission)
    .mul(crossing(transmitted, 0, weights.ttExtinction))
    .mul(transmission ?? float(1));
  const specular = asVec3(r.add(trt).mul(crossing(reflected, selfLayers)).add(tt));

  // Le ciel visible depuis le fragment : quelle part de sphère est libre, et vers où (normale courbée).
  const open = asVec3(exp(layers.positive.sub(selfLayers).max(0).mul(density).mul(-extinction))),
    closed = asVec3(exp(layers.negative.sub(selfLayers).max(0).mul(density).mul(-extinction)));
  const visible = asFloat(
    open
      .add(closed)
      .dot(vec3(1 / 3))
      .clamp(),
  ).toVar() as FloatNode;
  const bent = asVec3(open.sub(closed).add(toWorld(perp).mul(0.15)).normalize());
  const depth = visible.max(1e-3).log().negate().div(extinction).mul(fibresPerLayer);
  const forward = forwardAlbedo(sigma),
    back = backAlbedo(sigma);
  const global = asVec3(forwardThrough(forward, asFloat(depth)).sub(visible).max(0));
  const diffuse = asVec3(
    radiance(bent, float(1))
      .mul(
        backScattering(forward, back)
          .mul(2 * HAIR_SHADING_V10.backDensity)
          .mul(max(global.add(visible), vec3(0)))
          .add(global.mul(forward.add(back))),
      )
      .mul(weights.diffuse),
  );
  return { specular: asVec3(specular.mul(weights.gain)), diffuse };
}

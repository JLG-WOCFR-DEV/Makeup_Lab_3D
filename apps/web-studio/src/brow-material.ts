import * as THREE from 'three/webgpu';
import {
  Discard,
  Fn,
  abs,
  exp,
  float,
  fwidth,
  interleavedGradientNoise,
  max,
  modelViewMatrix,
  screenCoordinate,
  smoothstep,
  tangentGeometry,
  texture,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import { HAIR_SHADING, createHairMaterial } from './hair-shading';
import { BROW_COSMETICS } from '../../../packages/paint-engine/src/brow-cosmetics';

export interface BrowMelanin {
  eumelanin: THREE.UniformNode<'float', number>;
  pheomelanin: THREE.UniformNode<'float', number>;
}
export type BrowGelSource = (coordinates: THREE.Node<'vec2'>) => THREE.Node<'float'>;
const asFloat = (node: unknown) => node as THREE.Node<'float'>;
const asVec3 = (node: unknown) => node as THREE.Node<'vec3'>;
const vector = (values: readonly number[]) => vec3(values[0]!, values[1]!, values[2]!);

/**
 * epic-brow-cards-v1 retains the original hair-shading-v1 fibre BSDF and shadow receiver.
 * Its own melanin and fixed v1 silhouette/width keep later hair density and roughness controls
 * independent of eyebrows. No hair shader or shared hair uniform is changed here.
 */
export function createBrowMaterial(attribute: THREE.Texture, tangent: THREE.Texture, pigments: BrowMelanin) {
  const material = createHairMaterial(attribute, tangent, false, false);
  material.filterReflections = false;
  bindBrowGel(material, attribute, tangent, pigments, null);
  const attrs = texture(attribute, uv());
  material.roughnessNode = null;
  material.roughness = 0.5;
  const { edge, dither, discard } = HAIR_SHADING.coverage;
  const coverage = attrs.r,
    footprint = max(fwidth(coverage), 1e-3);
  const sharp = coverage.sub(edge).div(footprint).add(0.5).clamp();
  const noise = interleavedGradientNoise(screenCoordinate.xy.add(attrs.b.mul(97)))
    .sub(0.5)
    .mul(dither);
  material.opacityNode = asFloat(
    Fn(() => {
      Discard(coverage.lessThan(discard));
      return sharp.add(noise.mul(abs(sharp.sub(0.5)).mul(-2).add(1))).clamp();
    })(),
  );
  material.needsUpdate = true;
  return material;
}

/**
 * brow-contact-v1 (8 décembre 2026) : les cartes Epic ne projettent ni ombre ni occlusion, si bien
 * que les sourcils semblaient posés au-dessus de la peau. Une surimpression enfant de chaque carte
 * (même géométrie, mêmes morphs) assombrit la peau autour des racines : couverture de l'atlas lue
 * floue (biais de mip), pondérée vers la racine (Tangent.a), atténuée sur les poils eux-mêmes.
 * Aucune texture ni attribut de sommet ajouté à la peau. Modifier ces constantes exige un nouveau modèle.
 */
export const BROW_CONTACT = {
  model: 'brow-contact-v1',
  strength: 0.42,
  blurBias: 2.5,
  coverage: [0.04, 0.45],
  rootExtent: 0.75,
  tipFloor: 0.3,
  onHair: 0.65,
  color: [0.035, 0.022, 0.016],
} as const;

export function createBrowContactMaterial(attribute: THREE.Texture, tangent: THREE.Texture) {
  const { strength, blurBias, coverage, rootExtent, tipFloor, onHair, color } = BROW_CONTACT;
  const blurred = texture(attribute, uv()).bias(float(blurBias)),
    sharp = texture(attribute, uv()),
    rootTip = texture(tangent, uv()).bias(float(blurBias)).a;
  const cover = smoothstep(coverage[0], coverage[1], blurred.r);
  const root = float(1)
    .sub(smoothstep(0, rootExtent, rootTip))
    .mul(1 - tipFloor)
    .add(tipFloor);
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  material.colorNode = vec3(color[0], color[1], color[2]);
  material.opacityNode = asFloat(
    cover
      .mul(root)
      .mul(float(1).sub(sharp.r.clamp().mul(onHair)))
      .mul(strength),
  );
  material.toneMapped = false;
  material.userData.browContactModel = BROW_CONTACT.model;
  return material;
}

/** Le tube porte sa propre silhouette et sa tangente ; l’optique du gel reste partagée. */
export function createBrowFiberMaterial(attribute: THREE.Texture, tangent: THREE.Texture, pigments: BrowMelanin) {
  const material = createBrowMaterial(attribute, tangent, pigments);
  material.opacityNode = float(1);
  material.fibreNode = asVec3(modelViewMatrix.mul(vec4(tangentGeometry.xyz, 0)).xyz.normalize());
  material.userData.browFiberModel = 'brow-fibres-v1';
  return material;
}

/** Le film de gel lisse optiquement le lobe des fibres ; aucune géométrie ni constante v1 n'est changée. */
export function bindBrowGel(
  material: ReturnType<typeof createHairMaterial>,
  attribute: THREE.Texture,
  tangent: THREE.Texture,
  pigments: BrowMelanin,
  gel: THREE.Node<'float'> | null,
) {
  material.userData.browGelModel = gel ? BROW_COSMETICS.model : null;
  const attrs = texture(attribute, uv()),
    atlas = texture(tangent, uv());
  const seed = attrs.b.sub(0.5).mul(2),
    { fibreVariation, root, roughness, roughnessVariation, meanChord } = HAIR_SHADING;
  const variation = seed
    .mul(fibreVariation)
    .add(1)
    .mul(
      float(1).add(
        float(1)
          .sub(smoothstep(0, root.extent, atlas.a))
          .mul(root.darken),
      ),
    );
  const bareSigma = asVec3(
    vector(HAIR_SHADING.eumelaninSigma)
      .mul(pigments.eumelanin)
      .add(vector(HAIR_SHADING.pheomelaninSigma).mul(pigments.pheomelanin))
      .mul(variation),
  );
  const sigma = gel ? asVec3(bareSigma.mul(gel.mul(BROW_COSMETICS.gel.absorptionMultiplier - 1).add(1))) : bareSigma;
  material.absorptionNode = sigma;
  const width = seed.mul(roughnessVariation).add(1).mul(roughness);
  material.widthNode = asFloat(gel ? width.mul(gel.mul(BROW_COSMETICS.gel.widthMultiplier - 1).add(1)) : width);
  const f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2;
  const forward = asVec3(exp(sigma.mul(-meanChord)).mul((1 - f0) ** 2));
  material.forwardAlbedoNode = forward;
  material.backwardAlbedoNode = asVec3(
    forward.mul(forward).mul(HAIR_SHADING.volume.gain).add(HAIR_SHADING.volume.grey),
  );
  material.colorNode = material.backwardAlbedoNode;
  material.needsUpdate = true;
}

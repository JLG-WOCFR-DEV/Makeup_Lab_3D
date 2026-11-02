import * as THREE from 'three/webgpu';
import type { SkinTypeControls } from './skin-type';
import { SKIN_TRANSMISSION } from './skin-thickness';
import { BRDF_GGX, BRDF_Lambert, F_Schlick, Fn, diffuseContribution, faceDirection, float, fwidth, isolate, materialEnvIntensity, mix, mx_noise_float,
  mx_worley_noise_float, normalMap, normalView, normalViewGeometry, normalWorldGeometry, positionView, positionViewDirection, positionWorld, roughness, smoothstep,
  specularColor, specularColorBlended, specularF90, texture, uv, vec3 } from 'three/tsl';

/**
 * skin-shading-v1 : real-time approximations of skin, display only (no look, field or project data).
 * - Subsurface scattering: per-channel softened normals and wrapped diffuse, red scattering furthest
 *   (the documented fallback of a pre-integrated or screen-space SSS), kept on the lit side of the geometric
 *   terminator so that shadow maps cut nothing; plus Barré-Brisebois translucency on thin, curved parts lit from behind.
 * - Dual-lobe specular on direct light, lobes and mix in the spirit of Epic's skin; image-based light keeps one lobe.
 * - Tiled procedural pores (Worley cells and fine grain) bumped over the Epic normal map, faded with distance.
 * - Vellus fuzz as sheen, masked by the Epic SRMF fuzz channel.
 * Not measured: constants are versioned visual choices.
 */
export const SKIN_SHADING = {
  model: 'skin-shading-v1',
  /** Blend from the mapped normal toward the smooth geometric normal, per RGB channel. */
  normalSoftening: [.6, .3, .12],
  /** Wrapped diffuse width per RGB channel: light reaches past the terminator, red the most. */
  wrap: [.18, .07, .03],
  lobes: { roughness: [.75, 1.45], secondWeight: .15 },
  translucency: { distortion: .35, power: 3, scale: 1.4, tint: [1, .32, .2], curvature: [.9, 3.2] },
  /** Height in studio units (about 1 cm): pores about 0.45 mm apart and 40 µm deep. */
  pores: { frequency: 900, radius: .38, depth: .004, grain: .18, fade: [.25, .7] },
  fuzz: { color: [.26, .23, .21], roughness: .5, powderBoost: 1.6, fill: .8 },
  /** Makeup coverage lowers scattering and translucency: a film is no longer skin. */
  coverScatter: .8,
} as const;

/** Makeup seen by the skin, per fragment: pores filled by creams/gloss, powder coverage, total pigment coverage. */
export interface MakeupSkinInfluence { poreFill: THREE.Node<'float'>; powder: THREE.Node<'float'>; cover: THREE.Node<'float'> }

const v3 = (values: readonly number[]) => vec3(values[0]!, values[1]!, values[2]!);
/** TSL helpers return loosely typed operator nodes; the shader graph below is in vec3 or float. */
type Vec3Node = THREE.Node<'vec3'>;
const asVec3 = (node: unknown) => node as Vec3Node;

class SkinLightingModel extends THREE.PhysicalLightingModel {
  // Adds to the physical model: the difference between soft and Lambert diffuse, the dual lobe
  // minus the single lobe, and translucency. Clearcoat (gloss) and sheen (fuzz) stay those of Three.
  direct(input: THREE.LightingModelDirectInput, builder: THREE.NodeBuilder) {
    super.direct(input, builder);
    const lightDirection = asVec3(input.lightDirection), lightColor = asVec3(input.lightColor);
    const directDiffuse = asVec3(input.reflectedLight.directDiffuse), directSpecular = asVec3(input.reflectedLight.directSpecular);
    const material = builder.material as SkinNodeMaterial, scatter = material.skinScatterNode;
    const [softR, softG, softB] = SKIN_SHADING.normalSoftening, wrap = v3(SKIN_SHADING.wrap);
    const lambert = normalView.dot(lightDirection).clamp();
    const channel = (softening: number) => mix(normalView, normalViewGeometry, softening).normalize().dot(lightDirection);
    // Scattering stays on the lit side of the geometric terminator: beyond it, a shadow map
    // would cut the wrapped light along a hard line.
    const lit = smoothstep(-.02, .2, normalViewGeometry.dot(lightDirection));
    const soft = mix(vec3(lambert), vec3(channel(softR), channel(softG), channel(softB)).add(wrap).div(wrap.add(1)).clamp(0, 1), lit);
    const halfDir = lightDirection.add(positionViewDirection).normalize();
    const F = asVec3(F_Schlick({ f0: specularColor, f90: specularF90, dotVH: positionViewDirection.dot(halfDir).clamp() }));
    const diffuse = asVec3(BRDF_Lambert({ diffuseColor: diffuseContribution })).mul(F.oneMinus());
    directDiffuse.addAssign(soft.sub(lambert).mul(scatter).mul(lightColor).mul(diffuse));

    const ggx = (scale: number) => asVec3(BRDF_GGX({ lightDirection, f0: specularColorBlended, f90: float(1), roughness: roughness.mul(scale).clamp(.03, 1) }));
    const { roughness: [near, far], secondWeight } = SKIN_SHADING.lobes;
    const dual = ggx(near).mul(1 - secondWeight).add(ggx(far).mul(secondWeight)).sub(ggx(1)).mul(material.skinEnabledNode);
    directSpecular.addAssign(dual.mul(lambert).mul(lightColor).mul(asVec3(this.multiScatteringCompensation)));

    const { distortion, power } = SKIN_SHADING.translucency;
    const back = positionViewDirection.dot(lightDirection.add(normalViewGeometry.mul(distortion)).normalize().negate()).clamp().pow(power);
    // Light crossing a thin part comes from its far side, which the shadow map hides: use the unshadowed color.
    const unshadowed = asVec3((input.lightNode as { baseColorNode?: unknown }).baseColorNode ?? input.lightColor);
    directDiffuse.addAssign(material.skinTransmissionNode.mul(back).mul(unshadowed).mul(diffuseContribution));
    // skin-transmission-v1: the far face of a thin part receives the key whatever the viewpoint.
    const farFace = normalViewGeometry.dot(lightDirection).negate().clamp();
    directDiffuse.addAssign(material.skinDiffuseTransmissionNode.mul(SKIN_TRANSMISSION.key).mul(farFace).mul(unshadowed).mul(lambertDiffuse()));
  }

  // In Three r186, start() also evaluates the lights and the indirect term: the variable must exist first.
  start(builder: THREE.NodeBuilder) {
    this.backIrradiance = asVec3(vec3().toVar('skinBackIrradiance'));
    super.start(builder);
  }

  // After the ambient occlusion of the front face: the light comes from the far side of the part.
  indirect(builder: THREE.NodeBuilder) {
    super.indirect(builder);
    const material = builder.material as SkinNodeMaterial, { reflectedLight } = builder.context as unknown as { reflectedLight: THREE.LightingModelReflectedLight };
    asVec3(reflectedLight.indirectDiffuse).addAssign(material.skinDiffuseTransmissionNode.mul(SKIN_TRANSMISSION.environment)
      .mul(this.backIrradiance!).mul(lambertDiffuse()));
  }

  /** Environment irradiance on the far face (−N), filled by SkinEnvironmentNode. */
  backIrradiance: Vec3Node | null = null;
}

const lambertDiffuse = () => asVec3(BRDF_Lambert({ diffuseColor: diffuseContribution }));
const irradianceContext = (direction: THREE.Node<'vec3'>) => ({ getUV: () => direction, getTextureLevel: () => float(1) });

/** Three's environment light, plus its irradiance along −N for skin-transmission-v1 (same PMREM, rotation and intensity). */
class SkinEnvironmentNode extends THREE.EnvironmentNode {
  setup(builder: THREE.NodeBuilder) {
    const result = super.setup(builder);
    const model = (builder.context as unknown as { lightingModel?: unknown }).lightingModel;
    if (!(model instanceof SkinLightingModel) || !model.backIrradiance || !this.envNode) return result;
    // Same lookup as Three's: a texture resolves to the PMREM node it cached for this renderer.
    const node = this.envNode as THREE.Node & { isTextureNode?: boolean; value?: THREE.Texture };
    const cache = (this as unknown as { _getPMREMNodeCache(renderer: unknown): WeakMap<object, THREE.Node> })._getPMREMNodeCache(builder.renderer);
    const envNode = node.isTextureNode && node.value ? cache.get(node.value) ?? node : node;
    const irradiance = (envNode as unknown as { context(value: object): THREE.Node }).context(irradianceContext(normalWorldGeometry.negate()));
    model.backIrradiance.addAssign(asVec3(isolate(asVec3(irradiance).mul(Math.PI).mul(materialEnvIntensity))));
    return result;
  }
}

/**
 * Physical material lit by skin-shading-v1. Every skin term is scaled by `skinEnabledNode`, so the
 * comparison with the plain physical model is a uniform switch, without recompiling the shader.
 */
export class SkinNodeMaterial extends THREE.MeshPhysicalNodeMaterial {
  skinScatterNode: THREE.Node<'float'> = float(0);
  /** Colour and strength of the back-lit term: curvature × tint (skin-shading-v1) or transmittance (skin-thickness-v1). */
  skinTransmissionNode: THREE.Node<'vec3'> = vec3(0);
  /** Transmittance of the diffuse transmission (skin-transmission-v1); zero without thickness data. */
  skinDiffuseTransmissionNode: THREE.Node<'vec3'> = vec3(0);
  skinEnabledNode: THREE.Node<'float'> = float(0);
  setupLightingModel(): THREE.PhysicalLightingModel {
    return new SkinLightingModel(this.useClearcoat, this.useSheen, this.useIridescence, this.useAnisotropy, this.useTransmission, this.useDispersion);
  }
  setupEnvironment(builder: THREE.NodeBuilder) {
    const environment = super.setupEnvironment(builder);
    return environment ? new SkinEnvironmentNode(environment.envNode) : null;
  }
}

/**
 * Mikkelsen's surface-gradient bump over an already mapped view normal. Unlike Three's bumpMap,
 * screen derivatives are not normalized: the height is in world units and the slope stays physical.
 */
const perturb = Fn(([surfaceNormal, height]: [THREE.Node<'vec3'>, THREE.Node<'float'>]) => {
  const sigmaX = positionView.dFdx(), sigmaY = positionView.dFdy();
  const r1 = sigmaY.cross(surfaceNormal), r2 = surfaceNormal.cross(sigmaX);
  const determinant = sigmaX.dot(r1).mul(faceDirection);
  const gradient = determinant.sign().mul(height.dFdx().mul(r1).add(height.dFdy().mul(r2)));
  return determinant.abs().mul(surfaceNormal).sub(gradient).normalize();
});

/**
 * Wires skin-shading-v1 on the MetaHuman skin. The Epic normal map and its sign stay those of
 * epic-skin-detail-v1; `details` and `normalScale` remain driven by « Détails de peau ».
 * `type` (skin-type-v1) scales pore depth, Epic relief and fuzz; « Normale » multiplies them by 1.
 * `transmission` (skin-thickness-v1) replaces the curvature of the back-lit lobe; `diffuseTransmission`
 * (skin-transmission-v1) adds the slab transmission of the key light and of the environment.
 */
export function applySkinShading(material: SkinNodeMaterial, normalTexture: THREE.Texture, surfaceTexture: THREE.Texture,
  normalScale: THREE.Node<'vec2'>, details: THREE.Node<'float'>, enabled: THREE.Node<'float'>, makeup: MakeupSkinInfluence | null,
  type: SkinTypeControls | null = null, transmission: THREE.Node<'vec3'> | null = null, diffuseTransmission: THREE.Node<'vec3'> | null = null) {
  const poreFill = makeup?.poreFill ?? float(0), powder = makeup?.powder ?? float(0), cover = makeup?.cover ?? float(0);
  const { frequency, radius, depth, grain, fade } = SKIN_SHADING.pores;
  const cells = uv().mul(frequency);
  const pores = float(1).sub(smoothstep(0, radius, mx_worley_noise_float(cells)));
  const fine = mx_noise_float(cells.mul(2.7)).mul(grain);
  // Fade when a pore becomes smaller than about a pixel; creams and gloss fill the pores.
  const visibility = float(1).sub(smoothstep(fade[0], fade[1], fwidth(cells).length())).mul(float(1).sub(poreFill.mul(.9))).mul(details).mul(enabled);
  const poreDepth = type ? type.factor('pores').mul(-depth) : float(-depth);
  const height = pores.add(fine).mul(poreDepth).mul(visibility);
  material.normalNode = perturb(asVec3(normalMap(texture(normalTexture), type ? normalScale.mul(type.relief) : normalScale)), height);

  const fuzzMask = texture(surfaceTexture, uv()).a;
  const { color, roughness: fuzzRoughness, powderBoost, fill } = SKIN_SHADING.fuzz;
  const sheen = v3(color).mul(fuzzMask).mul(powder.mul(powderBoost).add(1)).mul(float(1).sub(poreFill.mul(fill))).mul(enabled);
  material.sheenNode = type ? sheen.mul(type.fuzz) : sheen;
  material.sheenRoughnessNode = float(fuzzRoughness);

  const skin = float(1).sub(cover.mul(SKIN_SHADING.coverScatter));
  material.skinScatterNode = skin.mul(enabled);
  if (transmission) material.skinTransmissionNode = transmission.mul(skin.mul(enabled));
  else {
    // skin-shading-v1: thin, curved parts (ears, nostrils) transmit back light; curvature in world units per screen step.
    const curvature = fwidth(normalWorldGeometry).length().div(fwidth(positionWorld).length().max(1e-6));
    const thin = smoothstep(SKIN_SHADING.translucency.curvature[0], SKIN_SHADING.translucency.curvature[1], curvature);
    const { scale, tint } = SKIN_SHADING.translucency;
    material.skinTransmissionNode = v3(tint).mul(thin.mul(skin).mul(enabled).mul(scale));
  }
  material.skinDiffuseTransmissionNode = diffuseTransmission ? diffuseTransmission.mul(skin.mul(enabled)) : vec3(0);
  material.skinEnabledNode = enabled;
  material.needsUpdate = true;
}

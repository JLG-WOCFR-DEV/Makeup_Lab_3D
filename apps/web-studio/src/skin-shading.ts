import * as THREE from 'three/webgpu';
import { wetFilmClearcoatNodes } from './wet-film';
import { skinCurvatureTexture, type SkinCurvatureMap } from './skin-translucency';
import {
  BRDF_GGX,
  BRDF_Lambert,
  F_Schlick,
  Fn,
  diffuseContribution,
  faceDirection,
  float,
  fwidth,
  mix,
  mx_noise_float,
  mx_worley_noise_float,
  normalMap,
  normalView,
  normalViewGeometry,
  positionView,
  positionViewDirection,
  roughness,
  select,
  smoothstep,
  specularColor,
  specularColorBlended,
  specularF90,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';

/**
 * Three construit le code d'une fonction TSL à son premier usage, dans l'ordre du parcours qui la découvre ; les
 * générations suivantes la retrouvent en cache et l'émettent dans un autre ordre. Premier à utiliser les bruits des
 * pores, le shader de peau changeait donc de texte entre sa première génération et les suivantes : même code, mais un
 * pipeline de 70 Ko à recompiler au premier changement d'ambiance. Un matériau minuscule construit ces bruits avant lui.
 * Optimisation seule : sans cet appel, le rendu est le même.
 */
export async function primeSkinNoise(renderer: THREE.WebGPURenderer) {
  const material = new THREE.NodeMaterial(),
    geometry = new THREE.PlaneGeometry(1, 1),
    scene = new THREE.Scene();
  material.fragmentNode = vec4(vec3(mx_worley_noise_float(uv()).add(mx_noise_float(uv()))), 1);
  scene.add(new THREE.Mesh(geometry, material));
  try {
    await renderer.compileAsync(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
  } finally {
    geometry.dispose();
    material.dispose();
  }
}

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
  normalSoftening: [0.6, 0.3, 0.12],
  /** Wrapped diffuse width per RGB channel: light reaches past the terminator, red the most. */
  wrap: [0.18, 0.07, 0.03],
  lobes: { roughness: [0.75, 1.45], secondWeight: 0.15 },
  translucency: { distortion: 0.35, power: 3, scale: 1.4, tint: [1, 0.32, 0.2], curvature: [0.9, 3.2] },
  /** Height in studio units (about 1 cm): pores about 0.45 mm apart and 40 µm deep. */
  pores: { frequency: 900, radius: 0.38, depth: 0.004, grain: 0.18, fade: [0.25, 0.7] },
  fuzz: { color: [0.26, 0.23, 0.21], roughness: 0.5, powderBoost: 1.6, fill: 0.8 },
  /** Makeup coverage lowers scattering and translucency: a film is no longer skin. */
  coverScatter: 0.8,
} as const;

/**
 * skin-sss-v2 (28 novembre 2026) : la diffusion de skin-shading-v1 a une largeur fixe ; or la lumière diffusée sous la
 * peau parcourt quelques millimètres, ce qui compte davantage là où la surface tourne vite (ailes du nez, lèvres,
 * paupières, menton, oreilles) que sur une joue plate. C'est l'idée de la diffusion pré-intégrée de Penner, ici sans
 * table : la courbure au repos de skin-translucency-v2 élargit, par canal, l'enveloppe et l'adoucissement des normales,
 * le rouge le plus. La lumière reste du côté éclairé du terminateur géométrique, comme en v1 (pas de ligne dure avec les
 * ombres). Aucune texture ni attribut ajouté : la texture de courbure existe déjà. Sans l'option, le code de v1 est
 * construit tel quel.
 */
export const SKIN_SSS_V2 = {
  model: 'skin-sss-v2',
  /** Plage de courbure (mêmes unités que la translucidité) qui passe de la peau plate à la peau courbée. */
  curvature: [0.25, 2.2],
  /** Facteur d'élargissement de l'enveloppe par canal à courbure maximale. */
  wrapGain: [1.6, 1.1, 0.7],
  /** Part supplémentaire d'adoucissement des normales vers la géométrie lisse, par canal. */
  softeningGain: [0.35, 0.25, 0.12],
  /** Sur une surface plate, l'enveloppe est un peu réduite : la v1 la surestimait sur les joues. */
  flatWrap: 0.8,
} as const;
export type SkinSubsurfaceModel = 'skin-sss-v1' | typeof SKIN_SSS_V2.model;

/**
 * makeup-fuzz-tint-v1 : un duvet poudré renvoie la couleur de la poudre. skin-shading-v1 multipliait un éclat gris fixe
 * par 1 + 1,6 × poudre, quelle que soit la teinte : un fard sombre posé sur peau foncée faisait apparaître un voile
 * cendré. L'éclat passe désormais, avec la couverture poudre, de la couleur du duvet natif à l'albédo composé ×
 * `gain` × (1 + `powderBoost`). Sans poudre, il est identique à skin-shading-v1 ; une poudre translucide sur une peau
 * claire garde à peu près son éclat poudré (albédo 0,38 ≈ 0,6). Les constantes de `SKIN_SHADING` restent inchangées.
 */
export const MAKEUP_FUZZ_TINT = { model: 'makeup-fuzz-tint-v1', gain: 0.6 } as const;

/**
 * lip-microfold-v1 (lot 33) : micro-relief vertical procédural des lèvres en TSL (0 texture, 0 attribut, commutable
 * par uniforme). Accentué sous un fini mat/velours et lissé dynamiquement sous un film gloss/véhicule épais.
 */
export const LIP_MICROFOLD = {
  model: 'lip-microfold-v1',
  centerU: 0.5,
  centerV: 0.3055,
  halfWidth: 0.118,
  halfHeight: 0.043,
  frequency: 165,
  depth: 0.0055,
  warpFrequency: 38,
  warpAmplitude: 1.4,
  matteBoost: 0.65,
  glossStart: 0.08,
  glossFull: 0.58,
  glossSmooth: 0.85,
  fade: [0.3, 0.85],
} as const;
export type LipMicrofoldModel = 'off' | typeof LIP_MICROFOLD.model;

/**
 * skin-sebum-v1 (lot 33) : brillance spéculaire naturelle sur la zone T (front, nez, menton) via masque UV canonique
 * procédural (0 texture, 0 attribut, désactivé par défaut), matifiée en temps réel par la poudre ou un teint mat.
 */
export const SKIN_SEBUM = {
  model: 'skin-sebum-v1',
  forehead: { u: 0.5, v: 0.785, rx: 0.16, ry: 0.075, weight: 0.85 },
  noseBridge: { u: 0.5, v: 0.54, rx: 0.046, ry: 0.125, weight: 1.0 },
  noseTip: { u: 0.5, v: 0.455, rx: 0.068, ry: 0.042, weight: 0.95 },
  chin: { u: 0.5, v: 0.155, rx: 0.075, ry: 0.055, weight: 0.78 },
  roughnessDrop: 0.34,
  minRoughness: 0.24,
  specularBoost: 0.42,
  powderMatte: 1.0,
  matteCoverMatte: 0.92,
  matteRoughness: [0.5, 0.78],
} as const;
/**
 * skin-sebum-v2 (OP-22) : même brillance, mais éteinte par la présence de poudre et non par sa couleur. En v1, une
 * poudre transparente, presque sans pigment, ne matifiait que 4 % de la zone. `powderReach` : une couche légère suffit.
 */
export const SKIN_SEBUM_V2 = { ...SKIN_SEBUM, model: 'skin-sebum-v2', powderReach: 40 } as const;
export type SkinSebumModel = 'off' | typeof SKIN_SEBUM.model | typeof SKIN_SEBUM_V2.model;
/** Part de la brillance éteinte par une poudre d'opacité `powder` (0–1), pour les tests. */
export const sebumPowderMatte = (model: SkinSebumModel, powder: number) =>
  model === SKIN_SEBUM_V2.model ? 1 - Math.exp(-SKIN_SEBUM_V2.powderReach * powder) : powder * SKIN_SEBUM.powderMatte;

/**
 * powder-grain-v1 (OP-33) : de près, une poudre se pose sur les reliefs du grain de peau et laisse voir la peau au fond
 * des pores. Le creux retrouve donc la rugosité de la peau nue, jamais plus brillant qu'elle, et perd l'éclat du duvet
 * poudré ; le relief en gagne. Le dépôt, la couleur et le relief ne changent pas : l'effet suit le bruit des pores déjà
 * calculé et s'efface avec lui quand un pore devient plus petit qu'un pixel. 0 texture, 0 attribut. Éteint par défaut :
 * le shader d'origine est alors construit tel quel, comme pour skin-sss-v2.
 */
export const POWDER_GRAIN = {
  model: 'powder-grain-v1',
  /** Présence de poudre, comme skin-sebum-v2 : une poudre transparente, presque sans pigment, compte aussi. */
  reach: 40,
  /** Part moyenne des pores sur la peau (cellules de `SKIN_SHADING.pores`) : le voile est compté autour d'elle. */
  level: 0.13,
  /** Part de la peau nue, couleur et rugosité, retrouvée au fond d'un pore. */
  bare: 1,
  /** Relief des pores accentué par la poudre qui s'y pose. */
  relief: 0.4,
  /** Éclat du duvet poudré, en plus sur le relief et en moins dans le creux. */
  veil: 0.84,
} as const;
export type PowderGrainModel = 'off' | typeof POWDER_GRAIN.model;
/** Présence de poudre (0–1) d'une opacité `powder`, pour les tests. */
export const powderPresence = (powder: number) => 1 - Math.exp(-POWDER_GRAIN.reach * powder);
/** Facteur de l'éclat du duvet au point `pore`, de 0 (relief) à 1 (fond du pore), pour les tests. */
export const powderVeilAt = (powder: number, pore: number) =>
  1 + powderPresence(powder) * (POWDER_GRAIN.level - pore) * POWDER_GRAIN.veil;

/**
 * lash-shadow-v1 (lot 33) : ombre douce procédurale des cils supérieurs sur la paupière en UV canonique
 * (0 texture, 0 attribut, commutable par uniforme, désactivée par défaut).
 */
export const LASH_SHADOW = {
  model: 'lash-shadow-v1',
  eyeOffsetU: 0.15,
  eyeHalfWidth: 0.072,
  vPeak: 0.645,
  archDrop: 0.026,
  bandBelow: 0.005,
  bandAbove: 0.024,
  outerBoost: 0.3,
  strength: 0.28,
  aoWeight: 0.85,
} as const;
export type LashShadowModel = 'off' | typeof LASH_SHADOW.model;

const smoothstepCPU = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};
const gaussianCPU = (u: number, v: number, lobe: { u: number; v: number; rx: number; ry: number; weight: number }) =>
  Math.exp(-2 * (((u - lobe.u) / lobe.rx) ** 2 + ((v - lobe.v) / lobe.ry) ** 2)) * lobe.weight;

/** Évaluation CPU exacte des masques UV procéduraux (parité de géométrie et tests unitaires). */
export function lipMicrofoldMaskAt(u: number, v: number) {
  if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
  const ru = Math.abs(u - LIP_MICROFOLD.centerU) / LIP_MICROFOLD.halfWidth;
  const taper = Math.max(0, 1 - ru * ru) ** 0.7;
  const vSpan = Math.max(0.003, taper * LIP_MICROFOLD.halfHeight);
  const rv = Math.abs(v - LIP_MICROFOLD.centerV) / vSpan;
  return (1 - smoothstepCPU(0.55, 1.02, ru)) * (1 - smoothstepCPU(0.58, 1.02, rv));
}
export function tZoneSebumMaskAt(u: number, v: number) {
  if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
  return Math.max(
    gaussianCPU(u, v, SKIN_SEBUM.forehead),
    gaussianCPU(u, v, SKIN_SEBUM.noseBridge),
    gaussianCPU(u, v, SKIN_SEBUM.noseTip),
    gaussianCPU(u, v, SKIN_SEBUM.chin),
  );
}
export function lashShadowMaskAt(u: number, v: number) {
  if (u < 0 || u > 1 || v < 0 || v > 1) return 0;
  const su = Math.abs(u - 0.5);
  const t = (su - LASH_SHADOW.eyeOffsetU) / LASH_SHADOW.eyeHalfWidth;
  const along = 1 - smoothstepCPU(0.75, 1.05, Math.abs(t));
  const vArch = LASH_SHADOW.vPeak - LASH_SHADOW.archDrop * t * t;
  const dv = v - vArch;
  const vertical =
    smoothstepCPU(-LASH_SHADOW.bandBelow, 0.002, dv) * (1 - smoothstepCPU(0.003, LASH_SHADOW.bandAbove, dv));
  const outerBias = 1 + Math.max(-1, Math.min(1, t)) * LASH_SHADOW.outerBoost;
  return Math.min(1, along * vertical * outerBias) * LASH_SHADOW.strength;
}

/** Makeup seen by the skin, per fragment: pores filled by creams/gloss, powder coverage, total pigment coverage. */
export interface MakeupSkinInfluence {
  poreFill: THREE.Node<'float'>;
  powder: THREE.Node<'float'>;
  cover: THREE.Node<'float'>;
  fuzz?: THREE.Node<'vec4'>;
  /** Albédo composé du maquillage sur la peau (makeup-fuzz-tint-v1) ; absent : éclat historique. */
  film?: THREE.Node<'vec3'>;
  /** Coordonnées UV canoniques déjà portées par la peau (0 attribut/texture ajouté). */
  canonicalUV?: THREE.Node<'vec2'>;
  /** Poids de bord de la zone peinte (pour éviter toute fuite hors visage). */
  edgeWeight?: THREE.Node<'float'>;
  /** Couche gloss/véhicule (clearcoat déjà calculé), rugosité et spéculaire composés. */
  gloss?: THREE.Node<'float'>;
  roughness?: THREE.Node<'float'>;
  /** Couleur et rugosité de la peau nue (powder-grain-v1). */
  bare?: { color: THREE.Node<'vec3'>; roughness: THREE.Node<'float'> };
  specularIntensity?: THREE.Node<'float'>;
}

const v3 = (values: readonly number[]) => vec3(values[0]!, values[1]!, values[2]!);
/** TSL helpers return loosely typed operator nodes; the shader graph below is in vec3 or float. */
type Vec3Node = THREE.Node<'vec3'>;
const asVec3 = (node: unknown) => node as Vec3Node;

class SkinLightingModel extends THREE.PhysicalLightingModel {
  // Adds to the physical model: the difference between soft and Lambert diffuse, the dual lobe
  // minus the single lobe, and translucency. Clearcoat (gloss) and sheen (fuzz) stay those of Three.
  direct(input: THREE.LightingModelDirectInput, builder: THREE.NodeBuilder) {
    const directDiffuse = asVec3(input.reflectedLight.directDiffuse),
      directSpecular = asVec3(input.reflectedLight.directSpecular),
      previousDiffuse = directDiffuse.toVar();
    super.direct(input, builder);
    const lightDirection = asVec3(input.lightDirection),
      lightColor = asVec3(input.lightColor);
    const material = builder.material as SkinNodeMaterial,
      scatter = material.skinScatterNode;
    const [softR, softG, softB] = SKIN_SHADING.normalSoftening,
      wrap = v3(SKIN_SHADING.wrap);
    const lambert = normalView.dot(lightDirection).clamp();
    // Scattering stays on the lit side of the geometric terminator: beyond it, a shadow map
    // would cut the wrapped light along a hard line.
    const lit = smoothstep(-0.02, 0.2, normalViewGeometry.dot(lightDirection));
    let soft: Vec3Node;
    const curved = material.skinSubsurfaceNode;
    if (!curved) {
      const channel = (softening: number) =>
        mix(normalView, normalViewGeometry, softening).normalize().dot(lightDirection);
      soft = mix(
        vec3(lambert),
        vec3(channel(softR), channel(softG), channel(softB)).add(wrap).div(wrap.add(1)).clamp(0, 1),
        lit,
      );
    } else {
      // skin-sss-v2 : largeurs par canal selon la courbure au repos (0 plat, 1 très courbé).
      const { wrapGain, softeningGain, flatWrap } = SKIN_SSS_V2;
      const widths = v3(SKIN_SHADING.wrap)
        .mul(mix(vec3(flatWrap), v3(wrapGain), curved))
        .toVar();
      const channel = (softening: number, gain: number) =>
        mix(normalView, normalViewGeometry, curved.mul(gain).add(softening).min(1)).normalize().dot(lightDirection);
      soft = mix(
        vec3(lambert),
        vec3(channel(softR, softeningGain[0]), channel(softG, softeningGain[1]), channel(softB, softeningGain[2]))
          .add(widths)
          .div(widths.add(1))
          .clamp(0, 1),
        lit,
      );
    }
    const halfDir = lightDirection.add(positionViewDirection).normalize();
    const F = asVec3(
      F_Schlick({ f0: specularColor, f90: specularF90, dotVH: positionViewDirection.dot(halfDir).clamp() }),
    );
    const diffuse = asVec3(BRDF_Lambert({ diffuseColor: diffuseContribution })).mul(F.oneMinus());
    directDiffuse.addAssign(soft.sub(lambert).mul(scatter).mul(lightColor).mul(diffuse));

    const ggx = (scale: number) =>
      asVec3(
        BRDF_GGX({
          lightDirection,
          f0: specularColorBlended,
          f90: float(1),
          roughness: roughness.mul(scale).clamp(0.03, 1),
        }),
      );
    const {
      roughness: [near, far],
      secondWeight,
    } = SKIN_SHADING.lobes;
    const dual = ggx(near)
      .mul(1 - secondWeight)
      .add(ggx(far).mul(secondWeight))
      .sub(ggx(1))
      .mul(material.skinEnabledNode);
    directSpecular.addAssign(dual.mul(lambert).mul(lightColor).mul(asVec3(this.multiScatteringCompensation)));

    const { distortion, power, scale, tint } = SKIN_SHADING.translucency;
    const back = positionViewDirection
      .dot(lightDirection.add(normalViewGeometry.mul(distortion)).normalize().negate())
      .clamp()
      .pow(power)
      .mul(scale);
    // Light crossing a thin part comes from its far side, which the shadow map hides: use the unshadowed color.
    const unshadowed = asVec3((input.lightNode as { baseColorNode?: unknown }).baseColorNode ?? input.lightColor);
    directDiffuse.addAssign(
      v3(tint).mul(back).mul(material.skinTranslucencyNode).mul(unshadowed).mul(diffuseContribution),
    );
    // ear-light-v1 : seule la différence s'ajoute, et rien hors des oreilles. La ligne d'origine garde ses arrondis.
    const through = material.skinThrough;
    if (through)
      directDiffuse.addAssign(
        select(
          through.trust.greaterThan(0),
          through.color
            .mul(scatter)
            .mul(through.lamp(input, unshadowed))
            .sub(material.skinTranslucencyNode.mul(unshadowed))
            .mul(through.trust)
            .mul(v3(tint))
            .mul(back)
            .mul(diffuseContribution),
          vec3(0),
        ),
      );
    // lash-shadow-v1 : ombre douce des cils sur la paupière supérieure, isolée par lumière (nulle quand désactivée).
    directDiffuse.assign(
      previousDiffuse.add(directDiffuse.sub(previousDiffuse).mul(float(1).sub(material.skinLashShadowNode))),
    );
  }
}

/**
 * Lumière qui traverse la peau selon une épaisseur mesurée (ear-light-v1, `ear-light.ts`), là où `trust` vaut 1. Ailleurs,
 * la translucidité de SKIN_SHADING reste seule. Absent : code d'origine.
 */
export interface SkinThrough {
  trust: THREE.Node<'float'>;
  /** Couleur transmise, relative à la teinte de SKIN_SHADING. */
  color: THREE.Node<'vec3'>;
  /** Lampe reçue par la face cachée ; `open` est sa couleur sans aucune ombre. */
  lamp(input: THREE.LightingModelDirectInput, open: THREE.Node<'vec3'>): THREE.Node<'vec3'>;
}

type PowderNodes = Pick<THREE.MeshPhysicalNodeMaterial, 'colorNode' | 'roughnessNode' | 'sheenNode' | 'normalNode'>;

/**
 * Physical material lit by skin-shading-v1. Every skin term is scaled by `skinEnabledNode`, so the
 * comparison with the plain physical model is a uniform switch, without recompiling the shader.
 */
export class SkinNodeMaterial extends THREE.MeshPhysicalNodeMaterial {
  private curvatureTexture: THREE.DataTexture | null = null;
  private curvatureMap: SkinCurvatureMap | null = null;
  private curvatureNode: THREE.Node<'float'> = float(0);
  /** Appelé sur le neutre, avant toute édition de morphologie. */
  prepareTranslucency(mesh: THREE.Mesh) {
    if (this.curvatureTexture) return;
    mesh.updateWorldMatrix(true, false);
    this.curvatureMap = skinCurvatureTexture(mesh.geometry, mesh.matrixWorld);
    this.curvatureTexture = this.curvatureMap.map;
    this.curvatureNode = this.curvatureMap.node;
  }
  /** Range deux mesures par sommet à la suite de la courbure, dans la même texture, et rend leur lecture. */
  extendCurvature(first: Float32Array, second: Float32Array) {
    if (!this.curvatureMap) return null;
    const { map, ...reads } = this.curvatureMap.extend(first, second);
    this.curvatureTexture?.dispose();
    this.curvatureTexture = map;
    return reads;
  }
  get skinCurvatureNode() {
    return this.curvatureNode;
  }
  override dispose() {
    this.curvatureTexture?.dispose();
    this.curvatureTexture = null;
    super.dispose();
  }
  skinScatterNode: THREE.Node<'float'> = float(0);
  skinTranslucencyNode: THREE.Node<'float'> = float(0);
  skinEnabledNode: THREE.Node<'float'> = float(0);
  skinLashShadowNode: THREE.Node<'float'> = float(0);
  skinBaseAoNode: THREE.Node<'float'> | null = null;
  /** skin-sss-v2 : poids de courbure 0–1 ; `null` = diffusion de skin-shading-v1, code inchangé. */
  skinSubsurfaceNode: THREE.Node<'float'> | null = null;
  skinThrough: SkinThrough | null = null;
  /** ear-light-v1 ; renvoie vrai si le shader doit être reconstruit. */
  setThrough(through: SkinThrough | null) {
    if (through === this.skinThrough) return false;
    this.skinThrough = through;
    this.needsUpdate = true;
    return true;
  }
  private readonly macro = {
    lip: uniform(0),
    sebum: uniform(0),
    sebumV2: uniform(0),
    lash: uniform(0),
    wetFilm: uniform(1),
  };
  get lipMicrofoldNode(): THREE.Node<'float'> {
    return this.macro.lip;
  }
  get skinSebumNode(): THREE.Node<'float'> {
    return this.macro.sebum;
  }
  /** 1 : la poudre éteint la brillance dès une couche légère (skin-sebum-v2). */
  get skinSebumReachNode(): THREE.Node<'float'> {
    return this.macro.sebumV2;
  }
  get lashShadowNode(): THREE.Node<'float'> {
    return this.macro.lash;
  }
  /** wet-film-v1 : 1 = filtrage spéculaire GGX sur le vernis gloss/humide, 0 = vernis fixe (0,08). */
  get wetFilmNode(): THREE.Node<'float'> {
    return this.macro.wetFilm;
  }
  setWetFilm(enabled: boolean) {
    this.macro.wetFilm.value = enabled ? 1 : 0;
  }
  /** Commutation par uniforme uniquement : 0 recompilation et 0/255 quand désactivé. */
  setLipMicrofold(model: LipMicrofoldModel) {
    this.macro.lip.value = model === LIP_MICROFOLD.model ? 1 : 0;
  }
  setSkinSebum(model: SkinSebumModel) {
    this.macro.sebum.value = model === 'off' ? 0 : 1;
    this.macro.sebumV2.value = model === SKIN_SEBUM_V2.model ? 1 : 0;
  }
  setLashShadow(model: LashShadowModel) {
    this.macro.lash.value = model === LASH_SHADOW.model ? 1 : 0;
  }
  private powderGrain: PowderGrainModel = 'off';
  private powderNodes: Record<PowderGrainModel, PowderNodes> | null = null;
  /** Les deux versions des nœuds touchés par powder-grain-v1, posées par `applySkinShading`. */
  offerPowderGrain(nodes: Record<PowderGrainModel, PowderNodes>) {
    this.powderNodes = nodes;
    Object.assign(this, nodes[this.powderGrain]);
  }
  /** Choisit le modèle ; renvoie vrai si le shader doit être reconstruit. */
  setPowderGrain(model: PowderGrainModel) {
    if (model === this.powderGrain) return false;
    this.powderGrain = model;
    if (!this.powderNodes) return false;
    Object.assign(this, this.powderNodes[model]);
    this.needsUpdate = true;
    return true;
  }
  /** Choisit le modèle de diffusion ; renvoie vrai si le shader doit être reconstruit. */
  setSubsurface(model: SkinSubsurfaceModel) {
    const wanted = model === SKIN_SSS_V2.model;
    if (wanted === !!this.skinSubsurfaceNode) return false;
    this.skinSubsurfaceNode = wanted
      ? smoothstep(SKIN_SSS_V2.curvature[0], SKIN_SSS_V2.curvature[1], this.curvatureNode)
      : null;
    this.needsUpdate = true;
    return true;
  }
  setupLightingModel(): THREE.PhysicalLightingModel {
    return new SkinLightingModel(
      this.useClearcoat,
      this.useSheen,
      this.useIridescence,
      this.useAnisotropy,
      this.useTransmission,
      this.useDispersion,
    );
  }
}

/**
 * Mikkelsen's surface-gradient bump over an already mapped view normal. Unlike Three's bumpMap,
 * screen derivatives are not normalized: the height is in world units and the slope stays physical.
 */
const perturb = Fn(([surfaceNormal, height]: [THREE.Node<'vec3'>, THREE.Node<'float'>]) => {
  const sigmaX = positionView.dFdx(),
    sigmaY = positionView.dFdy();
  const r1 = sigmaY.cross(surfaceNormal),
    r2 = surfaceNormal.cross(sigmaX);
  const determinant = sigmaX.dot(r1).mul(faceDirection);
  const gradient = determinant.sign().mul(height.dFdx().mul(r1).add(height.dFdy().mul(r2)));
  return determinant.abs().mul(surfaceNormal).sub(gradient).normalize();
});

/**
 * Wires skin-shading-v1 on the MetaHuman skin. The Epic normal map and its sign stay those of
 * epic-skin-detail-v1; `details` and `normalScale` remain driven by « Détails de peau ».
 */
export function applySkinShading(
  material: SkinNodeMaterial,
  normalTexture: THREE.Texture | THREE.TextureNode,
  surfaceTexture: THREE.Texture,
  normalScale: THREE.Node<'vec2'>,
  details: THREE.Node<'float'>,
  enabled: THREE.Node<'float'>,
  makeup: MakeupSkinInfluence | null,
) {
  const poreFill = makeup?.poreFill ?? float(0),
    powder = makeup?.powder ?? float(0),
    cover = makeup?.cover ?? float(0);
  const { frequency, radius, depth, grain, fade } = SKIN_SHADING.pores;
  const cells = uv().mul(frequency);
  const pores = float(1).sub(smoothstep(0, radius, mx_worley_noise_float(cells)));
  const fine = mx_noise_float(cells.mul(2.7)).mul(grain);
  // Fade when a pore becomes smaller than about a pixel; creams and gloss fill the pores.
  const visibility = float(1)
    .sub(smoothstep(fade[0], fade[1], fwidth(cells).length()))
    .mul(float(1).sub(poreFill.mul(0.9)))
    .mul(details)
    .mul(enabled);
  const poreHeight = pores.add(fine).mul(-depth).mul(visibility);

  const canonical = makeup?.canonicalUV ?? null;
  const edgeWeight = makeup?.edgeWeight ?? float(1);
  const gloss = makeup?.gloss ?? float(0);
  const matRoughness = makeup?.roughness ?? float(0.55);
  let totalHeight: THREE.Node<'float'> = poreHeight;

  if (canonical) {
    const cu = canonical.x,
      cv = canonical.y,
      inv = (x: THREE.Node<'float'>) => float(1).sub(x);
    const inCanon = select(
      cu.greaterThanEqual(0).and(cu.lessThanEqual(1)).and(cv.greaterThanEqual(0)).and(cv.lessThanEqual(1)),
      float(1),
      float(0),
    );
    // lip-microfold-v1 : plis verticaux procéduraux des lèvres, renforcés en mat et lissés par le gloss.
    const lm = LIP_MICROFOLD,
      lipRu = cu.sub(lm.centerU).abs().div(lm.halfWidth),
      lipRv = cv
        .sub(lm.centerV)
        .abs()
        .div(inv(lipRu.mul(lipRu)).max(1e-5).pow(0.7).mul(lm.halfHeight).max(0.003)),
      lipMask = inv(smoothstep(0.55, 1.02, lipRu))
        .mul(inv(smoothstep(0.58, 1.02, lipRv)))
        .mul(inCanon),
      lipPhase = cu
        .mul(lm.frequency)
        .add(mx_noise_float(vec2(cu.mul(lm.warpFrequency), cv.mul(18))).mul(lm.warpAmplitude)),
      lipFold = lipPhase
        .mul(Math.PI * 2)
        .cos()
        .mul(0.5)
        .add(0.5)
        .add(
          lipPhase
            .mul(Math.PI * 4.2)
            .cos()
            .mul(0.22),
        ),
      lipFade = inv(smoothstep(lm.fade[0], lm.fade[1], fwidth(cu.mul(lm.frequency)))),
      matteWeight = cover
        .mul(inv(gloss))
        .mul(smoothstep(0.42, 0.82, matRoughness))
        .add(powder.mul(0.5))
        .clamp(0, 1),
      foldGain = inv(smoothstep(lm.glossStart, lm.glossFull, gloss).mul(lm.glossSmooth)).mul(
        matteWeight.mul(lm.matteBoost).add(1),
      );
    totalHeight = poreHeight.add(
      lipFold
        .mul(-lm.depth)
        .mul(lipMask)
        .mul(foldGain)
        .mul(lipFade)
        .mul(details)
        .mul(enabled)
        .mul(material.lipMicrofoldNode),
    );

    // skin-sebum-v1 : brillance zone T (front, nez, menton) matifiée par poudre ou fond de teint mat.
    const sb = SKIN_SEBUM;
    let tZone: THREE.Node<'float'> = float(0);
    for (const s of [sb.forehead, sb.noseBridge, sb.noseTip, sb.chin]) {
      const du = cu.sub(s.u).div(s.rx),
        dv = cv.sub(s.v).div(s.ry);
      tZone = tZone.max(du.mul(du).add(dv.mul(dv)).mul(-2).exp().mul(s.weight));
    }
    const matified = mix(
      powder.mul(sb.powderMatte),
      inv(powder.mul(-SKIN_SEBUM_V2.powderReach).exp()),
      material.skinSebumReachNode,
    )
      .add(cover.mul(smoothstep(sb.matteRoughness[0], sb.matteRoughness[1], matRoughness)).mul(sb.matteCoverMatte))
      .clamp(0, 1);
    const activeSebum = tZone.mul(inCanon).mul(edgeWeight).mul(inv(matified)).mul(enabled).mul(material.skinSebumNode);
    if (makeup?.roughness)
      material.roughnessNode = mix(
        makeup.roughness,
        makeup.roughness.mul(1 - sb.roughnessDrop).max(sb.minRoughness),
        activeSebum,
      );
    if (makeup?.specularIntensity)
      material.specularIntensityNode = makeup.specularIntensity.add(activeSebum.mul(sb.specularBoost));

    // lash-shadow-v1 : ombre douce des cils supérieurs sur la paupière.
    const ls = LASH_SHADOW,
      eyeT = cu.sub(0.5).abs().sub(ls.eyeOffsetU).div(ls.eyeHalfWidth),
      dv = cv.sub(float(ls.vPeak).sub(eyeT.mul(eyeT).mul(ls.archDrop))),
      lashShadow = inv(smoothstep(0.75, 1.05, eyeT.abs()))
        .mul(smoothstep(-ls.bandBelow, 0.002, dv))
        .mul(inv(smoothstep(0.003, ls.bandAbove, dv)))
        .mul(eyeT.clamp(-1, 1).mul(ls.outerBoost).add(1))
        .clamp(0, 1)
        .mul(ls.strength)
        .mul(inCanon)
        .mul(enabled)
        .mul(material.lashShadowNode);
    material.skinLashShadowNode = lashShadow;
    if (material.skinBaseAoNode) material.aoNode = material.skinBaseAoNode.mul(inv(lashShadow.mul(ls.aoWeight)));
  } else {
    material.skinLashShadowNode = float(0);
    if (material.skinBaseAoNode) material.aoNode = material.skinBaseAoNode;
  }

  // ao-prepass-v1 : l'occlusion lit des normales à demi-résolution, où un pore n'est plus distinct ; sa pré-passe garde la
  // normale Epic et n'évalue ni le bruit des pores ni les calques de maquillage qui les comblent.
  const normalSample = normalTexture instanceof THREE.Texture ? texture(normalTexture) : normalTexture,
    smooth = asVec3(normalMap(normalSample, normalScale)),
    detailed = perturb(smooth, totalHeight);
  const skinNormal = (height: THREE.Node<'float'>) =>
    Fn((builder: THREE.NodeBuilder) =>
      (builder.context as { aoPrepass?: boolean }).aoPrepass
        ? smooth
        : height === totalHeight
          ? detailed
          : perturb(smooth, height),
    )();
  material.normalNode = skinNormal(totalHeight);
  // wet-film-v1 : filtre la rugosité et la normale du vernis clearcoat sur les zones gloss/humides (0/255 sans gloss).
  if (makeup?.gloss) {
    const coat = wetFilmClearcoatNodes({
      normal: detailed,
      face: asVec3(normalViewGeometry),
      gloss: makeup.gloss,
      gate: float(material.wetFilmNode),
    });
    material.clearcoatRoughnessNode = coat.roughnessNode;
    material.clearcoatNormalNode = coat.normalNode;
  }

  const fuzzMask = texture(surfaceTexture, uv()).a;
  const { color, roughness: fuzzRoughness, powderBoost, fill } = SKIN_SHADING.fuzz;
  const kept = float(1).sub(poreFill.mul(fill));
  const nativeSheen = makeup?.film
    ? mix(v3(color), makeup.film.mul(MAKEUP_FUZZ_TINT.gain * (1 + powderBoost)), powder)
        .mul(fuzzMask)
        .mul(kept)
        .mul(enabled)
    : v3(color).mul(fuzzMask).mul(powder.mul(powderBoost).add(1)).mul(kept).mul(enabled);
  // fiber-coating-v1 : dépôt distinct sur le duvet simulé (SRMF A). Le diffuse de peau reste intact.
  const coated = (sheen: Vec3Node) =>
    makeup?.fuzz ? sheen.mul(float(1).sub(makeup.fuzz.a)).add(makeup.fuzz.rgb.mul(fuzzMask).mul(enabled)) : sheen;
  material.sheenNode = coated(asVec3(nativeSheen));
  material.sheenRoughnessNode = makeup?.fuzz
    ? mix(float(fuzzRoughness), float(0.85), makeup.fuzz.a)
    : float(fuzzRoughness);

  // powder-grain-v1 : creux à la rugosité de la peau nue, voile du duvet sur le relief. Construit à part : réglage éteint,
  // le matériau garde exactement ses nœuds d'origine.
  if (makeup?.roughness && makeup.bare) {
    const { colorNode, roughnessNode, sheenNode, normalNode } = material,
      dusted = float(1).sub(powder.mul(-POWDER_GRAIN.reach).exp()).mul(visibility),
      pit = dusted.mul(pores).mul(POWDER_GRAIN.bare),
      raised = totalHeight.add(poreHeight.mul(dusted).mul(POWDER_GRAIN.relief));
    material.offerPowderGrain({
      off: { colorNode, roughnessNode, sheenNode, normalNode },
      'powder-grain-v1': {
        colorNode: mix(asVec3(colorNode), makeup.bare.color, pit),
        roughnessNode: mix(roughnessNode as THREE.Node<'float'>, makeup.bare.roughness, pit),
        sheenNode: coated(
          asVec3(nativeSheen).mul(
            float(POWDER_GRAIN.level).sub(pores.add(fine)).mul(dusted).mul(POWDER_GRAIN.veil).add(1),
          ),
        ),
        normalNode: skinNormal(raised),
      },
    });
  }

  // Courbure au repos interpolée : les dérivées écran révélaient chaque triangle des oreilles.
  const curvature = material.skinCurvatureNode;
  const thin = smoothstep(SKIN_SHADING.translucency.curvature[0], SKIN_SHADING.translucency.curvature[1], curvature);
  const skin = float(1).sub(cover.mul(SKIN_SHADING.coverScatter));
  material.skinScatterNode = skin.mul(enabled);
  material.skinTranslucencyNode = thin.mul(skin).mul(enabled);
  material.skinEnabledNode = enabled;
  material.needsUpdate = true;
}

import * as THREE from 'three/webgpu';
import {
  BRDF_GGX,
  EnvironmentBRDF,
  F_Schlick,
  acos,
  clearcoat,
  clearcoatNormalView,
  clearcoatRoughness,
  float,
  mix,
  normalView,
  normalViewGeometry,
  positionView,
  positionViewDirection,
  refract,
  select,
  smoothstep,
  texture,
  texture3D,
  transformNormalToView,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { eyeColorNode, irisLuminance, type EyeSide } from './eye-color';

/**
 * Historical eye-shading-v1 constants, kept for comparison. The current shader is v2 below.
 * - Refractive cornea: the view ray, refracted by the corneal dome (n = 1.376), reaches an iris plane
 *   `irisDepth` below the apex; the iris texture is read where the ray lands, through the screen-space
 *   Jacobian of the UV (no dependence on the mesh tangents).
 * - The iris is lit as a flat disc facing the optical axis, not as the bulging cornea.
 * - Limbal ring: a soft darkening at the cornea border.
 * - Tear film: a wet clearcoat over the whole visible eye, smoother on the cornea.
 * Iris and pupil radii come from the Epic texture (iris ≈ 0.15 UV, cornea border ≈ 0.17 UV).
 */
export const EYE_SHADING_V1 = {
  model: 'eye-shading-v1',
  corneaRadiusUV: 0.17,
  /** Depth of the iris below the corneal apex, in studio units (≈ 2.5 mm). */
  irisDepth: 0.3,
  corneaIndex: 1.376,
  limbus: { inner: 0.88, peak: 0.96, outer: 1.03, strength: 0.22 },
  roughness: { sclera: 0.35, iris: 0.45 },
  tearFilm: { cornea: 0.02, sclera: 0.07 },
  /** Static occlusion of the upper lid and lashes over the top of the globe, in UV from the pupil. */
  upperLid: { start: 0.02, end: 0.13, shade: 0.45 },
} as const;

/** v2: one air/tear/cornea reflection, no second plastic interface over the submerged iris. */
export const EYE_SHADING = {
  ...EYE_SHADING_V1,
  model: 'eye-shading-v2',
  tearIndex: 1.336,
} as const;

/** eye-pupil-v1 : où lire la texture de l'iris pour un point de l'œil. */
export type EyeWarp = (at: THREE.Node<'vec2'>) => THREE.Node<'vec2'>;
type Vec3Node = THREE.Node<'vec3'>;
const asVec3 = (node: unknown) => node as Vec3Node;
export const dielectricF0 = (index: number) => ((index - 1) / (index + 1)) ** 2;

/** Three's clearcoat fixes F0 at 4% (IOR 1.5). Replace that lobe with the wet eye's F0,
 * including its energy attenuation; keep the grazing Fresnel limit at 1, unlike scaling clearcoat.
 * Uses Three's GGX and split-sum IBL, so it follows the same lights and exposure as the skin. */
class EyeLightingModel extends THREE.PhysicalLightingModel {
  direct(input: THREE.LightingModelDirectInput, builder: THREE.NodeBuilder) {
    const directDiffuse = asVec3(input.reflectedLight.directDiffuse),
      previousDiffuse = directDiffuse.toVar(),
      substrateSpecular = asVec3(input.reflectedLight.directSpecular),
      previous = substrateSpecular.toVar();
    super.direct(input, builder);
    const material = builder.material as EyeNodeMaterial;
    const lightDirection = asVec3(input.lightDirection),
      lightColor = asVec3(input.lightColor);
    // eye-caustics-v1 : réfraction cornéenne de la lumière sur l'iris (table 3D 64×64×16, nulle quand éteint).
    if (
      material.eyeCausticsTex &&
      material.eyeIrisUVNode &&
      material.eyeAxisNode &&
      material.eyeRightNode &&
      material.eyeUpNode
    ) {
      const axis = material.eyeAxisNode,
        right = material.eyeRightNode,
        up = material.eyeUpNode,
        lz = lightDirection.dot(axis).clamp(0, 1),
        lxy = vec2(lightDirection.dot(right), lightDirection.dot(up)),
        lxyLen = lxy.length(),
        az = select(lxyLen.greaterThan(1e-4), lxy.div(lxyLen.max(1e-4)), vec2(1, 0)),
        qMm = material.eyeIrisUVNode.sub(0.5).mul(5.9 / 0.15),
        mx = qMm.dot(az),
        my = qMm.dot(vec2(az.y.negate(), az.x)),
        angleW = acos(lz)
          .mul((180 / Math.PI / 88) * 15)
          .add(0.5)
          .div(16)
          .clamp(0.5 / 16, 15.5 / 16),
        caustic = texture3D(material.eyeCausticsTex, vec3(mx.div(12.8).add(0.5), my.div(12.8).add(0.5), angleW)).r.mul(
          3.5,
        ),
        // Légère fuite de lumière par la sclère à la racine de l'iris pour éviter un bord noir sous éclairage rasant.
        edgeBleed = smoothstep(4.2, 5.7, qMm.length()).mul(0.22).mul(lz),
        ratio = caustic.add(edgeBleed).div(lz.max(0.08)).clamp(0, 3.5),
        active = material.eyeCorneaNode.mul(material.eyeEnabledNode).mul(material.eyeCausticsEnabledNode);
      directDiffuse.assign(previousDiffuse.add(directDiffuse.sub(previousDiffuse).mul(mix(float(1), ratio, active))));
    }
    if (!this.clearcoat) return;
    // Three 0.186 fixes the direct base GGX grazing F90 to 1 even when specularIntensity is zero.
    // Remove only this light's submerged-substrate lobe; preserve other lights already accumulated.
    substrateSpecular.assign(mix(substrateSpecular, previous, material.eyeEnabledNode));
    const f0 = material.eyeF0Node;
    // @types/three 0.186 omits normalView although the installed Three BRDF supports it.
    const lobe = (f: THREE.Node<'vec3'>) => {
      const input = {
        lightDirection,
        f0: f,
        f90: float(1),
        roughness: clearcoatRoughness,
        normalView: clearcoatNormalView,
      };
      return asVec3(BRDF_GGX(input));
    };
    asVec3(this.clearcoatSpecularDirect).addAssign(
      lobe(vec3(f0))
        .sub(lobe(vec3(0.04)))
        .mul(clearcoatNormalView.dot(lightDirection).clamp())
        .mul(lightColor),
    );
  }
  indirectSpecular(builder: THREE.NodeBuilder) {
    super.indirectSpecular(builder);
    if (!this.clearcoat) return;
    const f0 = (builder.material as EyeNodeMaterial).eyeF0Node;
    const response = (f: THREE.Node<'vec3'>) =>
      asVec3(
        EnvironmentBRDF({
          dotNV: clearcoatNormalView.dot(positionViewDirection).clamp(),
          specularColor: f,
          specularF90: float(1),
          roughness: clearcoatRoughness,
        }),
      );
    asVec3(this.clearcoatSpecularIndirect).addAssign(
      asVec3(this.clearcoatRadiance).mul(response(vec3(f0)).sub(response(vec3(0.04)))),
    );
  }
  finish(builder: THREE.NodeBuilder) {
    if (!this.clearcoat) {
      super.finish(builder);
      return;
    }
    const outgoing = asVec3((builder.context as { outgoingLight: THREE.Node }).outgoingLight),
      substrate = outgoing.toVar();
    super.finish(builder);
    const f0 = (builder.material as EyeNodeMaterial).eyeF0Node,
      dotVH = clearcoatNormalView.dot(positionViewDirection).clamp();
    const fresnel = (f: THREE.Node<'vec3'>) => asVec3(F_Schlick({ f0: f, f90: float(1), dotVH }));
    outgoing.addAssign(substrate.mul(fresnel(vec3(0.04)).sub(fresnel(vec3(f0)))).mul(clearcoat));
  }
}

export class EyeNodeMaterial extends THREE.MeshPhysicalNodeMaterial {
  eyeEnabledNode: THREE.Node<'float'> = float(0);
  eyeF0Node: THREE.Node<'float'> = float(dielectricF0(EYE_SHADING.corneaIndex));
  eyeCorneaNode: THREE.Node<'float'> = float(0);
  eyeIrisUVNode: THREE.Node<'vec2'> | null = null;
  eyeAxisNode: THREE.Node<'vec3'> | null = null;
  eyeRightNode: THREE.Node<'vec3'> | null = null;
  eyeUpNode: THREE.Node<'vec3'> | null = null;
  eyeCausticsTex: THREE.Data3DTexture | null = null;
  private readonly causticsSwitch = uniform(0);
  get eyeCausticsEnabledNode(): THREE.Node<'float'> {
    return this.causticsSwitch;
  }
  /** Attache la table 3D à la première activation (recompilation unique), puis bascule par uniforme seul. */
  setCaustics(tex: THREE.Data3DTexture | null, enabled: boolean): boolean {
    let recompile = false;
    if (tex && this.eyeCausticsTex !== tex) {
      this.eyeCausticsTex = tex;
      this.needsUpdate = true;
      recompile = true;
    }
    this.causticsSwitch.value = enabled && !!this.eyeCausticsTex ? 1 : 0;
    return recompile;
  }
  private irisAt: ((at: THREE.Node<'vec2'>) => THREE.Node<'vec3'>) | null = null;
  private restColor: THREE.Node<'vec3'> | null = null;
  private pupilColor: THREE.Node<'vec3'> | null = null;
  /** Couleur de l'œil selon l'endroit lu dans la texture, posée par `applyEyeShading`. */
  offerIris(at: (uv: THREE.Node<'vec2'>) => THREE.Node<'vec3'>, irisUV: THREE.Node<'vec2'>) {
    this.irisAt = at;
    this.eyeIrisUVNode = irisUV;
    this.colorNode = this.restColor = at(irisUV);
  }
  /** eye-pupil-v1 ; `null` rend les nœuds d'origine. Vrai si le shader doit être reconstruit. */
  setPupil(warp: EyeWarp | null): boolean {
    if (!this.irisAt || !this.eyeIrisUVNode || (this.colorNode !== this.restColor) === !!warp) return false;
    // Les mêmes nœuds à chaque rallumage : le shader déjà construit resert.
    this.colorNode = warp ? (this.pupilColor ??= this.irisAt(warp(this.eyeIrisUVNode))) : this.restColor;
    this.needsUpdate = true;
    return true;
  }
  setupLightingModel(): THREE.PhysicalLightingModel {
    return new EyeLightingModel(this.useClearcoat);
  }
}

/**
 * Wires eye-shading-v2 on one eye mesh. `frontAxis` is the optical axis in object space,
 * from the eyeball centre toward the UV centre (the pupil). `enabled` switches every term. `fixedLid`
 * false drops the static upper-lid shade, when eye-surround-v1 supplies the real lid occlusion.
 */
export function applyEyeShading(
  material: EyeNodeMaterial,
  { frontAxis, upV, rightAxis, upAxis }: EyeFrame,
  enabled: THREE.Node<'float'>,
  fixedLid = true,
  side: EyeSide = 'left',
) {
  const map = material.map;
  if (!map) return;
  material.eyeEnabledNode = enabled;
  const { corneaRadiusUV, irisDepth, corneaIndex, limbus, roughness, tearFilm, upperLid } = EYE_SHADING;
  const centred = uv().sub(0.5),
    radius = centred.length();
  const cornea = float(1).sub(smoothstep(corneaRadiusUV * 0.9, corneaRadiusUV * 1.04, radius));

  // Depth of the iris under the dome: deepest at the pupil, zero at the cornea border.
  const depth = float(irisDepth).mul(float(1).sub(radius.div(corneaRadiusUV).pow(2)).max(0));
  // View ray refracted by the cornea (view space, geometric normal), then carried to the iris plane,
  // perpendicular to the optical axis. Independent of the mesh tangents.
  const axis = transformNormalToView(uniform(frontAxis.clone().normalize())).normalize();
  const incoming = positionView.normalize();
  const refracted = refract(incoming, normalViewGeometry, 1 / corneaIndex);
  const along = refracted.dot(axis).negate().max(0.25);
  const travel = depth.div(along);
  const lateral = refracted.mul(travel).add(axis.mul(along.mul(travel)));
  // Screen-space Jacobian of the surface: lateral displacement in view space → UV displacement.
  const dpdx = positionView.dFdx(),
    dpdy = positionView.dFdy(),
    duvdx = uv().dFdx(),
    duvdy = uv().dFdy();
  const determinant = duvdx.x.mul(duvdy.y).sub(duvdx.y.mul(duvdy.x));
  const safe = determinant.abs().max(1e-12).mul(determinant.sign().add(0.5).sign());
  const tangentU = dpdx.mul(duvdy.y).sub(dpdy.mul(duvdx.y)).div(safe),
    tangentV = dpdy.mul(duvdx.x).sub(dpdx.mul(duvdy.x)).div(safe);
  const uu = tangentU.dot(tangentU),
    uvDot = tangentU.dot(tangentV),
    vv = tangentV.dot(tangentV);
  const gram = uu.mul(vv).sub(uvDot.mul(uvDot)).max(1e-20);
  const pu = lateral.dot(tangentU),
    pv = lateral.dot(tangentV);
  const offset = vec2(pu.mul(vv).sub(pv.mul(uvDot)), pv.mul(uu).sub(pu.mul(uvDot)))
    .div(gram)
    .mul(cornea)
    .mul(enabled);
  const irisUV = uv().add(offset);
  const meanLuminance = irisLuminance(map);

  const r = radius.div(corneaRadiusUV);
  const ring = smoothstep(limbus.inner, limbus.peak, r).mul(float(1).sub(smoothstep(limbus.peak, limbus.outer, r)));
  const lid = fixedLid ? smoothstep(upperLid.start, upperLid.end, centred.y.mul(upV)).mul(upperLid.shade) : float(0);
  const shade = float(1).sub(ring.mul(limbus.strength).add(lid).min(1).mul(enabled));
  // Recolour the iris where the refracted ray reads it, with or without corneal shading.
  material.offerIris(at => eyeColorNode(texture(map, at).rgb, at, meanLuminance, side).mul(shade), irisUV);

  material.normalNode = mix(normalView, axis, cornea.mul(enabled)).normalize();
  material.roughnessNode = mix(
    float(material.roughness),
    mix(float(roughness.sclera), float(roughness.iris), cornea),
    enabled,
  );
  // Iris and sclera lie beneath the tear film: their diffuse layer has no second air/plastic lobe.
  material.specularIntensityNode = float(1).sub(enabled);
  material.eyeF0Node = mix(float(dielectricF0(EYE_SHADING.tearIndex)), float(dielectricF0(corneaIndex)), cornea);
  material.eyeCorneaNode = cornea;
  material.eyeAxisNode = axis;
  material.eyeRightNode = rightAxis ? transformNormalToView(uniform(rightAxis.clone().normalize())).normalize() : null;
  material.eyeUpNode = upAxis ? transformNormalToView(uniform(upAxis.clone().normalize())).normalize() : null;
  // Explicit dome normal, independent of the flat iris lighting normal.
  material.clearcoatNormalNode = normalViewGeometry;
  material.clearcoatNode = enabled;
  material.clearcoatRoughnessNode = mix(float(tearFilm.sclera), float(tearFilm.cornea), cornea);
  material.needsUpdate = true;
}

export interface EyeFrame {
  frontAxis: THREE.Vector3;
  upV: 1 | -1;
  /** Repère orthonormé (+U, +V) dans le plan de l'iris (repère objet), pour les caustiques cornéennes. */
  rightAxis?: THREE.Vector3;
  upAxis?: THREE.Vector3;
}
/**
 * Optical axis of an eyeball, from its bounding-sphere centre toward the vertex nearest UV (0.5, 0.5),
 * and the sign of V that points up in the scene (for the upper-lid occlusion).
 */
export function eyeFrame(mesh: THREE.Mesh): EyeFrame {
  const geometry = mesh.geometry,
    positions = geometry.getAttribute('position'),
    coords = geometry.getAttribute('uv');
  geometry.computeBoundingSphere();
  const nearest = (u: number, v: number) => {
    let index = 0,
      distance = Infinity;
    for (let i = 0; i < coords.count; i++) {
      const d = (coords.getX(i) - u) ** 2 + (coords.getY(i) - v) ** 2;
      if (d < distance) {
        distance = d;
        index = i;
      }
    }
    return new THREE.Vector3().fromBufferAttribute(positions, index);
  };
  mesh.updateMatrixWorld(true);
  const centerPoint = nearest(0.5, 0.5),
    frontAxis = centerPoint.clone().sub(geometry.boundingSphere!.center).normalize(),
    pU = nearest(0.62, 0.5).sub(centerPoint),
    pV = nearest(0.5, 0.62).sub(centerPoint),
    rightAxis = pU.addScaledVector(frontAxis, -pU.dot(frontAxis)).normalize(),
    upRaw = pV.addScaledVector(frontAxis, -pV.dot(frontAxis)),
    upAxis = upRaw.addScaledVector(rightAxis, -upRaw.dot(rightAxis)).normalize(),
    above = nearest(0.5, 0.62).applyMatrix4(mesh.matrixWorld).y > nearest(0.5, 0.38).applyMatrix4(mesh.matrixWorld).y;
  return { frontAxis, upV: above ? 1 : -1, rightAxis, upAxis };
}

/** Côté anatomique d'un globe oculaire (+X = gauche du personnage, -X = droite). */
export function eyeMeshSide(mesh: THREE.Mesh): EyeSide {
  mesh.geometry.computeBoundingSphere();
  const centerX = mesh.geometry.boundingSphere?.center.x ?? mesh.geometry.getAttribute('position').getX(0);
  return centerX >= 0 ? 'left' : 'right';
}

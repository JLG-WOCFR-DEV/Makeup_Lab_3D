import * as THREE from 'three/webgpu';
import { dot, float, mix, normalView, normalViewGeometry, positionView, refract, smoothstep, texture, transformNormalToView, uniform, uv, vec2, vec3 } from 'three/tsl';

/**
 * eye-shading-v1 : MetaHuman eyes, display only.
 * - Refractive cornea: the view ray, refracted by the corneal dome (n = 1.376), reaches an iris plane
 *   `irisDepth` below the apex; the iris texture is read where the ray lands, through the screen-space
 *   Jacobian of the UV (no dependence on the mesh tangents).
 * - The iris is lit as a flat disc facing the optical axis, not as the bulging cornea.
 * - Limbal ring: a soft darkening at the cornea border.
 * - Tear film: a wet clearcoat over the whole visible eye, smoother on the cornea.
 * Iris and pupil radii come from the Epic texture (iris ≈ 0.15 UV, cornea border ≈ 0.17 UV).
 */
/**
 * eye-color-v1 : iris colour, display only (outside the look and the project). The Epic iris keeps its fibres
 * and crypts: its luminance is divided by its local mean (a coarse mip), then carries a colour that goes
 * from `inner` around the pupil (collarette) to `outer` at the limbus, darkened toward the limbal edge.
 * Radii measured on the five Epic textures: pupil ≈ 0.043 UV, iris ≈ 0.152 UV.
 */
export const EYE_COLOR = {
  model: 'eye-color-v1',
  pupil: { inner: .04, outer: .052 },
  iris: { inner: .143, outer: .157 },
  collarette: { inner: .05, outer: .13 },
  limbalEdge: { inner: .118, outer: .152, darken: .45 },
  /** Mip level of the local mean (2048² texture → 128², about 0.008 UV): wider than a fibre, narrower than the iris. */
  meanLevel: 4,
  /** The fibres are faint once divided by their mean: their contrast is raised, bounded against bright specks. */
  detail: { max: 3, contrast: 1.8 },
} as const;
export const EYE_COLORS = [
  { id: 'natural', label: 'Couleur d’origine', inner: '', outer: '' },
  { id: 'darkBrown', label: 'Brun foncé', inner: '#3e2513', outer: '#24140a' },
  { id: 'hazel', label: 'Noisette', inner: '#80561f', outer: '#4c4a26' },
  { id: 'amber', label: 'Ambre', inner: '#a8742a', outer: '#734814' },
  { id: 'green', label: 'Vert', inner: '#7f702c', outer: '#3e5b37' },
  { id: 'blueGreen', label: 'Bleu-vert', inner: '#6f8a73', outer: '#305656' },
  { id: 'blue', label: 'Bleu', inner: '#6d8aa6', outer: '#2c4a6c' },
  { id: 'grey', label: 'Gris', inner: '#868e92', outer: '#525c62' },
] as const;
export type EyeColorId = typeof EYE_COLORS[number]['id'];
export const isEyeColor = (value: unknown): value is EyeColorId => EYE_COLORS.some(color => color.id === value);
/** Uniforms shared by both eyes of a surface: a new colour never recompiles the material. */
export class EyeColorControls {
  readonly amount = uniform(0);
  readonly inner = uniform(new THREE.Color());
  readonly outer = uniform(new THREE.Color());
  set(id: EyeColorId) {
    const entry = EYE_COLORS.find(color => color.id === id)!;
    this.amount.value = entry.inner ? 1 : 0;
    // Hex values are sRGB; Color.set converts them to the linear working space.
    if (entry.inner) { this.inner.value.set(entry.inner); this.outer.value.set(entry.outer); }
  }
}

export const EYE_SHADING = {
  model: 'eye-shading-v1',
  corneaRadiusUV: .17,
  /** Depth of the iris below the corneal apex, in studio units (≈ 2.5 mm). */
  irisDepth: .3,
  corneaIndex: 1.376,
  limbus: { inner: .88, peak: .96, outer: 1.03, strength: .22 },
  roughness: { sclera: .35, iris: .45 },
  tearFilm: { cornea: .02, sclera: .07 },
  /** Static occlusion of the upper lid and lashes over the top of the globe, in UV from the pupil. */
  upperLid: { start: .02, end: .13, shade: .45 },
} as const;

/**
 * Wires eye-shading-v1 on one eye mesh. `frontAxis` is the optical axis in object space,
 * from the eyeball centre toward the UV centre (the pupil). `enabled` switches every term. `fixedLid`
 * false drops the static upper-lid shade, when eye-surround-v1 supplies the real lid occlusion.
 */
export function applyEyeShading(material: THREE.MeshPhysicalNodeMaterial, { frontAxis, upV }: EyeFrame, enabled: THREE.Node<'float'>, fixedLid = true, color?: EyeColorControls) {
  const map = material.map;
  if (!map) return;
  const { corneaRadiusUV, irisDepth, corneaIndex, limbus, roughness, tearFilm, upperLid } = EYE_SHADING;
  const centred = uv().sub(.5), radius = centred.length();
  const cornea = float(1).sub(smoothstep(corneaRadiusUV * .9, corneaRadiusUV * 1.04, radius));

  // Depth of the iris under the dome: deepest at the pupil, zero at the cornea border.
  const depth = float(irisDepth).mul(float(1).sub(radius.div(corneaRadiusUV).pow(2)).max(0));
  // View ray refracted by the cornea (view space, geometric normal), then carried to the iris plane,
  // perpendicular to the optical axis. Independent of the mesh tangents.
  const axis = transformNormalToView(uniform(frontAxis.clone().normalize())).normalize();
  const incoming = positionView.normalize();
  const refracted = refract(incoming, normalViewGeometry, 1 / corneaIndex);
  const along = refracted.dot(axis).negate().max(.25);
  const travel = depth.div(along);
  const lateral = refracted.mul(travel).add(axis.mul(along.mul(travel)));
  // Screen-space Jacobian of the surface: lateral displacement in view space → UV displacement.
  const dpdx = positionView.dFdx(), dpdy = positionView.dFdy(), duvdx = uv().dFdx(), duvdy = uv().dFdy();
  const determinant = duvdx.x.mul(duvdy.y).sub(duvdx.y.mul(duvdy.x));
  const safe = determinant.abs().max(1e-12).mul(determinant.sign().add(.5).sign());
  const tangentU = dpdx.mul(duvdy.y).sub(dpdy.mul(duvdx.y)).div(safe), tangentV = dpdy.mul(duvdx.x).sub(dpdx.mul(duvdy.x)).div(safe);
  const uu = tangentU.dot(tangentU), uvDot = tangentU.dot(tangentV), vv = tangentV.dot(tangentV);
  const gram = uu.mul(vv).sub(uvDot.mul(uvDot)).max(1e-20);
  const pu = lateral.dot(tangentU), pv = lateral.dot(tangentV);
  const offset = vec2(pu.mul(vv).sub(pv.mul(uvDot)), pv.mul(uu).sub(pu.mul(uvDot))).div(gram).mul(cornea).mul(enabled);
  const irisUV = uv().add(offset);
  const native = texture(map, irisUV).rgb;
  let base: THREE.Node<'vec3'> = native;
  if (color) {
    const { pupil, iris, collarette, limbalEdge, meanLevel, detail } = EYE_COLOR, irisRadius = irisUV.sub(.5).length();
    const luminance = (rgb: THREE.Node<'vec3'>) => dot(rgb, vec3(.2126, .7152, .0722));
    const fibres = luminance(native).div(luminance(texture(map, irisUV).level(float(meanLevel)).rgb).max(1e-4)).pow(detail.contrast).min(detail.max);
    const tint = mix(color.inner, color.outer, smoothstep(collarette.inner, collarette.outer, irisRadius))
      .mul(float(1).sub(smoothstep(limbalEdge.inner, limbalEdge.outer, irisRadius).mul(limbalEdge.darken)));
    const mask = smoothstep(pupil.inner, pupil.outer, irisRadius).mul(float(1).sub(smoothstep(iris.inner, iris.outer, irisRadius)));
    base = mix(native, tint.mul(fibres), mask.mul(color.amount));
  }

  const r = radius.div(corneaRadiusUV);
  const ring = smoothstep(limbus.inner, limbus.peak, r).mul(float(1).sub(smoothstep(limbus.peak, limbus.outer, r)));
  const lid = fixedLid ? smoothstep(upperLid.start, upperLid.end, centred.y.mul(upV)).mul(upperLid.shade) : float(0);
  material.colorNode = base.mul(float(1).sub(ring.mul(limbus.strength).add(lid).min(1).mul(enabled)));

  material.normalNode = mix(normalView, axis, cornea.mul(enabled)).normalize();
  material.roughnessNode = mix(float(material.roughness), mix(float(roughness.sclera), float(roughness.iris), cornea), enabled);
  material.clearcoatNode = enabled;
  material.clearcoatRoughnessNode = mix(float(tearFilm.sclera), float(tearFilm.cornea), cornea);
  material.needsUpdate = true;
}

export interface EyeFrame { frontAxis: THREE.Vector3; upV: 1 | -1 }
/**
 * Optical axis of an eyeball, from its bounding-sphere centre toward the vertex nearest UV (0.5, 0.5),
 * and the sign of V that points up in the scene (for the upper-lid occlusion).
 */
export function eyeFrame(mesh: THREE.Mesh): EyeFrame {
  const geometry = mesh.geometry, positions = geometry.getAttribute('position'), coords = geometry.getAttribute('uv');
  geometry.computeBoundingSphere();
  const nearest = (u: number, v: number) => {
    let index = 0, distance = Infinity;
    for (let i = 0; i < coords.count; i++) {
      const d = (coords.getX(i) - u) ** 2 + (coords.getY(i) - v) ** 2;
      if (d < distance) { distance = d; index = i; }
    }
    return new THREE.Vector3().fromBufferAttribute(positions, index);
  };
  mesh.updateMatrixWorld(true);
  const above = nearest(.5, .62).applyMatrix4(mesh.matrixWorld).y > nearest(.5, .38).applyMatrix4(mesh.matrixWorld).y;
  return { frontAxis: nearest(.5, .5).sub(geometry.boundingSphere!.center).normalize(), upV: above ? 1 : -1 };
}

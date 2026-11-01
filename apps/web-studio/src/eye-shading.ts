import * as THREE from 'three/webgpu';
import { float, mix, normalView, normalViewGeometry, positionView, refract, smoothstep, texture, transformNormalToView, uniform, uv, vec2 } from 'three/tsl';
import { eyeColorNode, irisLuminance } from './eye-color';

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
export function applyEyeShading(material: THREE.MeshPhysicalNodeMaterial, { frontAxis, upV }: EyeFrame, enabled: THREE.Node<'float'>, fixedLid = true) {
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
  // eye-color-v1 recolours the iris where the refracted ray reads it, whether eye-shading-v1 is on or off.
  const base = eyeColorNode(texture(map, irisUV).rgb, irisUV, irisLuminance(map));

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

import * as THREE from 'three/webgpu';
import { float, smoothstep, texture, vec3 } from 'three/tsl';
import type { AvatarSurface } from './avatar-surface';
import type { GPUPaintAtlas } from './gpu-paint';
import type { ViewMode } from './studio-types';

/** Textures and uniforms the paint material reads; the CPU overlay textures are absent with GPU painting. */
export interface PaintSources {
  gpu: GPUPaintAtlas | null; view: ViewMode;
  colorTex: THREE.DataTexture; surfaceTex: THREE.DataTexture; transmitTex: THREE.DataTexture;
  debugTex: THREE.DataTexture; highlightTex: THREE.DataTexture;
  /** pigment-km-v1 interreflection switch (CPU overlay) and zone highlight strength, both float uniforms. */
  overlayKM: THREE.Node<'float'>; highlightStrength: THREE.Node<'float'>;
}

/** Composes the makeup over the surface: GPU nodes, or the CPU overlay; debug views and zone highlight. */
export function bindPaintMaterial(material: THREE.MeshPhysicalNodeMaterial, surface: AvatarSurface, sources: PaintSources) {
  const { gpu, colorTex, surfaceTex, transmitTex } = sources;
  const coordinates = surface.coordinates;
  const nativeSkin = surface.id === 'metahuman';
  const nodes = gpu?.surfaceNodes(coordinates, nativeSkin ? surface.nativeColor : undefined, nativeSkin ? surface.nativeRoughness : undefined);
  const color = gpu ? nodes!.color : nativeSkin
    // Film over native skin: offset + transmittance·skin / (1 − reflectance·skin), the denominator only for pigment-km-v1.
    ? texture(colorTex, coordinates).rgb.add(texture(transmitTex, coordinates).rgb.mul(surface.nativeColor)
      .div(float(1).sub(texture(colorTex, coordinates).rgb.mul(surface.nativeColor).mul(sources.overlayKM))))
    : texture(colorTex, coordinates).rgb;
  material.colorNode = sources.view === 'regions' || sources.view === 'uv'
    ? texture(sources.debugTex, coordinates).rgb : color;
  material.roughnessNode = nodes?.roughness ?? (nativeSkin
    ? texture(surfaceTex, coordinates).g.add(surface.nativeRoughness.mul(texture(surfaceTex, coordinates).b))
    : texture(surfaceTex, coordinates).g);
  material.clearcoatNode = nodes?.clearcoat ?? texture(surfaceTex, coordinates).r;
  // skin-shading-v1 reads the makeup over the skin: GPU nodes, or the alpha channels of the CPU overlay.
  if (nativeSkin) surface.setMakeupInfluence(nodes ? { poreFill: nodes.skin.x, powder: nodes.skin.y, cover: nodes.skin.z }
    : { poreFill: texture(surfaceTex, coordinates).a, powder: texture(transmitTex, coordinates).a, cover: texture(colorTex, coordinates).a });
  // Soft ring at the boundary of the allowed regions, faint fill inside; display only.
  const coverage = texture(sources.highlightTex, coordinates).r;
  const ring = float(1).sub(coverage.sub(.5).abs().mul(2)).clamp(0, 1).pow(3);
  material.emissiveNode = vec3(1, .42, .6).mul(ring.mul(.32).add(smoothstep(.5, 1, coverage).mul(.05))).mul(sources.highlightStrength);
  material.wireframe = sources.view === 'wireframe';
  material.needsUpdate = true;
}

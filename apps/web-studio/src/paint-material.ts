import * as THREE from 'three/webgpu';
import { attribute, float, texture, mix } from 'three/tsl';
import type { AvatarSurface } from './avatar-surface';
import type { GPUPaintAtlas } from './gpu-paint';
import type { ViewMode } from './studio-types';
import { eyelashBaseColor } from './eyelash-color';
import type { ZoneOutlines } from './zone-outlines';
import { sparkleGlints, type SparkleLight } from './makeup-sparkle';

/** Textures and uniforms the paint material reads; the CPU overlay textures are absent with GPU painting. */
export interface PaintSources {
  gpu: GPUPaintAtlas | null;
  view: ViewMode;
  finishTex?: THREE.DataTexture;
  colorTex: THREE.DataTexture;
  surfaceTex: THREE.DataTexture;
  transmitTex: THREE.DataTexture;
  browTex: THREE.DataTexture;
  fuzzTex: THREE.DataTexture;
  debugTex: THREE.DataTexture;
  /** pigment-km-v1 interreflection switch (CPU overlay) (float uniform). */
  overlayKM: THREE.Node<'float'>;
  /** zone-outlines-v1 : tirets des cils, présent seulement quand l'option est active ; la peau n'est jamais modifiée (surimpression). */
  outlines?: ZoneOutlines | null;
  /** makeup-sparkle-v1 : présent seulement quand l'option est active ; sinon l'émission reste nulle comme avant. */
  sparkle?: SparkleLight | null;
}

/** Composes the makeup over the surface: GPU nodes, or the CPU overlay; explicit debug views. */
export function bindPaintMaterial(
  material: THREE.MeshPhysicalNodeMaterial,
  surface: AvatarSurface,
  sources: PaintSources,
) {
  const { gpu, colorTex, surfaceTex, transmitTex } = sources;
  surface.setBrowGel(coordinates => (gpu ? gpu.browGelNode(coordinates) : texture(sources.browTex, coordinates).r));
  const coordinates = surface.paintCoordinates;
  const nativeSkin = surface.id === 'metahuman';
  const nodes = gpu?.surfaceNodes(
    coordinates,
    nativeSkin ? surface.nativeColor : undefined,
    nativeSkin ? surface.nativeRoughness : undefined,
  );
  const color = gpu
    ? nodes!.color
    : nativeSkin
      ? // Film over native skin: offset + transmittance·skin / (1 − reflectance·skin), the denominator only for pigment-km-v1.
        texture(colorTex, coordinates).rgb.add(
          texture(transmitTex, coordinates)
            .rgb.mul(surface.nativeColor)
            .div(float(1).sub(texture(colorTex, coordinates).rgb.mul(surface.nativeColor).mul(sources.overlayKM))),
        )
      : texture(colorTex, coordinates).rgb;
  material.colorNode =
    sources.view === 'regions' || sources.view === 'uv'
      ? texture(sources.debugTex, coordinates).rgb
      : nativeSkin
        ? mix(surface.nativeColor, color, surface.paintEdgeWeight)
        : color;
  material.roughnessNode =
    nodes?.roughness ??
    (nativeSkin
      ? texture(surfaceTex, coordinates).g.add(surface.nativeRoughness.mul(texture(surfaceTex, coordinates).b))
      : texture(surfaceTex, coordinates).g);
  if (nativeSkin)
    material.roughnessNode = mix(
      surface.nativeRoughness,
      material.roughnessNode as THREE.Node<'float'>,
      surface.paintEdgeWeight,
    );
  // cosmetic-surface-v1 changes reflected energy, preserving native normal/roughness details.
  const specular = nodes?.specular ?? (sources.finishTex ? texture(sources.finishTex, coordinates).r : float(1));
  material.specularIntensityNode = nativeSkin ? mix(float(1), specular, surface.paintEdgeWeight) : specular;
  material.clearcoatNode = (nodes?.clearcoat ?? texture(surfaceTex, coordinates).r).mul(
    nativeSkin ? surface.paintEdgeWeight : float(1),
  );
  // skin-shading-v1 reads the makeup over the skin: GPU nodes, or the alpha channels of the CPU overlay.
  // makeup-fuzz-tint-v1 : le duvet poudré lit la couleur finale du matériau, sur les deux chemins.
  const film = nativeSkin && sources.view === 'material' ? (material.colorNode as THREE.Node<'vec3'>) : undefined;
  if (nativeSkin)
    surface.setMakeupInfluence(
      nodes
        ? {
            poreFill: nodes.skin.x.mul(surface.paintEdgeWeight),
            powder: nodes.skin.y.mul(surface.paintEdgeWeight),
            cover: nodes.skin.z.mul(surface.paintEdgeWeight),
            fuzz: gpu!.fuzzNode(surface.coordinates),
            film,
          }
        : {
            poreFill: texture(surfaceTex, coordinates).a.mul(surface.paintEdgeWeight),
            powder: texture(transmitTex, coordinates).a.mul(surface.paintEdgeWeight),
            cover: texture(colorTex, coordinates).a.mul(surface.paintEdgeWeight),
            fuzz: texture(sources.fuzzTex, surface.coordinates),
            film,
          },
    );
  // Le survol ne doit pas modifier la couleur perçue du maquillage. Les régions
  // restent consultables dans la vue de diagnostic explicitement choisie.
  material.emissiveNode = null;
  if (sources.sparkle && nativeSkin && sources.view === 'material') {
    const weights = nodes ? nodes.sparkle() : texture(sources.finishTex!, coordinates).gb;
    material.emissiveNode = sparkleGlints(
      weights,
      coordinates,
      material.colorNode as THREE.Node<'vec3'>,
      sources.sparkle,
    ).mul(surface.paintEdgeWeight);
  }
  surface.root.traverse(object => {
    if (!(object instanceof THREE.Mesh) || (object.material as THREE.Material).userData?.makeupSurface !== 'eyelashes')
      return;
    const lashes = object.material as THREE.MeshPhysicalNodeMaterial,
      coords = attribute('makeupUV', 'vec2');
    const native = object.geometry.hasAttribute('lashAtlasUV')
      ? texture(lashes.map!, attribute('lashAtlasUV', 'vec2')).rgb
      : texture(lashes.map!).rgb;
    const base = eyelashBaseColor(object, native);
    const film = gpu?.surfaceNodes(coords, base, float(0.45));
    const lashColor =
      film?.color ??
      texture(colorTex, coords).rgb.add(
        texture(transmitTex, coords)
          .rgb.mul(base)
          .div(float(1).sub(texture(colorTex, coords).rgb.mul(base).mul(sources.overlayKM))),
      );
    lashes.colorNode = sources.outlines ? sources.outlines.outlineLashes(lashColor) : lashColor;
    lashes.roughnessNode =
      film?.roughness ?? texture(surfaceTex, coords).g.add(float(0.45).mul(texture(surfaceTex, coords).b));
    lashes.clearcoatNode = film?.clearcoat ?? texture(surfaceTex, coords).r;
    lashes.needsUpdate = true;
  });
  material.wireframe = sources.view === 'wireframe';
  material.needsUpdate = true;
}

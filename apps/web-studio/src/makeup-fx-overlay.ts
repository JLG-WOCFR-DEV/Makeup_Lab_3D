import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  cameraPosition,
  cross,
  float,
  fract,
  fwidth,
  int,
  max,
  mix,
  normalWorld,
  normalize,
  positionWorld,
  pow,
  select,
  sin,
  cos,
  smoothstep,
  sqrt,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl';
import { MAKEUP_FX_RENDER } from '../../../packages/paint-engine/src/makeup-fx';
import type { CpuFxTextures } from './cpu-fx-textures';
import type { SparkleLight } from './makeup-sparkle';

type F = THREE.Node<'float'>;
type V2 = THREE.Node<'vec2'>;
type V3 = THREE.Node<'vec3'>;

/** Grandeurs FX composées au fragment, déjà « dépremultipliées ». */
export interface FxInputs {
  /** Teinte décalée du duochrome, linéaire, et son intensité composée. */
  shift: V3;
  strength: F;
  power: F;
  /** Densité de paillettes (part des cellules), taille en mm et couleur des reflets. */
  density: F;
  sizeMm: F;
  tint: V3;
  /** Émission UV composée, linéaire. */
  fluorescence: V3;
}

/** Entrées du chemin GPU : `mat4` de `surfaceNodes().fx()`, colonnes décrites dans gpu-paint.ts. */
export function gpuFxInputs(fx: THREE.Node): FxInputs {
  const column = (i: number) => (fx as unknown as { element(i: THREE.Node): THREE.Node<'vec4'> }).element(int(i));
  const shift = column(0),
    shape = column(1),
    glow = column(2),
    tint = column(3);
  const strength = shift.w,
    density = shape.y;
  return {
    shift: shift.xyz.div(max(strength, 1e-4)),
    strength,
    power: shape.x.div(max(strength, 1e-4)),
    density,
    sizeMm: shape.z.div(max(density, 1e-4)),
    tint: select(density.greaterThan(1e-4), tint.xyz.div(max(density, 1e-4)), vec3(1)),
    fluorescence: glow.xyz,
  };
}
/** Entrées du repli CPU : quatre textures RGBA8 de `PaintAtlas.compose()`, lues comme le maquillage. */
export function cpuFxInputs(textures: CpuFxTextures, coordinates: V2): FxInputs {
  const duo = texture(textures.duo, coordinates),
    glow = texture(textures.glow, coordinates),
    params = texture(textures.params, coordinates),
    tint = texture(textures.tint, coordinates);
  return {
    shift: duo.rgb,
    strength: duo.a,
    power: params.r.mul(MAKEUP_FX_RENDER.powerScale),
    density: glow.a,
    sizeMm: params.g.mul(MAKEUP_FX_RENDER.sizeScale).div(max(glow.a, 1e-4)).max(0.05),
    tint: tint.rgb,
    fluorescence: glow.rgb,
  };
}

const hash = (cell: V2, seed: number) =>
  fract(sin(cell.dot(vec2(127.1 + seed * 7.13, 311.7 - seed * 3.71))).mul(43758.5453));

/**
 * glitter-brdf-v2 : une paillette par cellule de Voronoï (germe aléatoire, recherche 3 × 3), présente selon la densité,
 * avec une micro-normale tirée dans un cône de `tilt`. Lobe GGX très serré : la paillette ne s'allume que lorsque le
 * demi-vecteur tombe dans son lobe, d'où un scintillement paillette par paillette dès quelques degrés de rotation.
 * Même hachage et mêmes étapes que `glitterResponse()` (CPU). Une paillette plus petite qu'un pixel garde son énergie
 * (aire du disque / aire du pixel) ; une cellule plus petite qu'un pixel se fond dans la moyenne du lobe.
 */
export function glitterV2(inputs: FxInputs, coordinates: V2, light: SparkleLight): V3 {
  const G = MAKEUP_FX_RENDER.glitter;
  return Fn(() => {
    const result = vec3(0).toVar();
    If(inputs.density.greaterThan(1e-3), () => {
      const n = normalize(normalWorld).toVar(),
        l = normalize(light.direction).toVar();
      const v = normalize(cameraPosition.sub(positionWorld)).toVar(),
        h = normalize(l.add(v)).toVar();
      const lit = smoothstep(0, 0.15, n.dot(l)).toVar();
      const helper = select(n.y.abs().lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0));
      const t = normalize(cross(helper, n)).toVar(),
        b = cross(n, t).toVar();
      const cells = float(G.faceMm).div(inputs.sizeMm.max(0.05)).toVar();
      const p = coordinates.mul(cells).toVar(),
        base = p.floor().toVar();
      const best = float(1e9).toVar(),
        cell = vec2(base).toVar();
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const candidate = base.add(vec2(dx, dy)).toVar();
          const seed = candidate.add(vec2(hash(candidate, 22), hash(candidate, 23)));
          const d = p.sub(seed).dot(p.sub(seed)).toVar();
          If(d.lessThan(best), () => {
            best.assign(d);
            cell.assign(candidate);
          });
        }
      const distance = sqrt(best).toVar();
      const present = select(hash(cell, 21).lessThan(inputs.density), float(1), float(0));
      const footprint = max(fwidth(p.x), fwidth(p.y)).max(1e-5).toVar();
      const disc = float(1)
        .sub(smoothstep(float(G.radius).sub(footprint.mul(0.5)), float(G.radius).add(footprint.mul(0.5)), distance))
        .mul(
          float(2 * G.radius)
            .div(footprint)
            .pow(2)
            .min(1),
        );
      const azimuth = hash(cell, 24).mul(Math.PI * 2),
        tilt = sqrt(hash(cell, 25)).mul(G.tilt);
      const facet = normalize(
        n.mul(cos(tilt)).add(
          t
            .mul(cos(azimuth))
            .add(b.mul(sin(azimuth)))
            .mul(sin(tilt)),
        ),
      );
      const c = max(facet.dot(h), 0),
        a2 = G.alpha * G.alpha;
      const dd = c
        .mul(c)
        .mul(a2 - 1)
        .add(1);
      const ggx = float(a2).div(dd.mul(dd).mul(Math.PI));
      const flake = present.mul(disc).mul(ggx);
      // Moyenne d'une cellule non résolue : couverture de la paillette × densité, lobe étalé sur le cône d'inclinaisons.
      const mean = inputs.density
        .mul(Math.PI * G.radius * G.radius)
        .mul(1 / (2 * Math.PI * (1 - Math.cos(G.tilt))))
        .mul(smoothstep(Math.cos(G.tilt), Math.cos(G.tilt * 0.6), n.dot(h)));
      const energy = mix(flake, mean, smoothstep(0.7, 1.5, footprint));
      const colour = mix(vec3(1), inputs.tint, G.tint);
      result.assign(
        colour.mul(light.radiance).mul(
          energy
            .mul(G.gain)
            .mul(lit)
            .mul(max(n.dot(l), 0)),
        ),
      );
    });
    return result;
  })();
}

/**
 * makeup-fx-v1 : surimpression enfant de la peau, comme `challenge-heatmap-v1` et `zone-outlines-v1`. Elle partage la
 * géométrie et les morphs de la peau, lit les coordonnées de peinture et n'existe que si l'étude ouverte porte un calque
 * FX : sans elle, la scène et les pipelines restent ceux d'avant (0/255). Mélange prémultiplié (ONE, 1 − α) :
 * couleur = duochrome éclairé × poids + reflets de paillettes + fluorescence, α = poids du duochrome.
 */
export class MakeupFxOverlay {
  /** Éclairement ultraviolet de l'ambiance (Club UV = 1). */
  readonly ultraviolet = uniform(0);
  /** Lumière diffuse de la salle vue par le duochrome, en fraction de la lumière clé. */
  readonly ambient = uniform(0.35);
  private overlay: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial> | null = null;
  private key: readonly unknown[] = [];
  attach(
    skin: THREE.Mesh,
    coordinates: V2,
    inputs: () => FxInputs,
    edge: F,
    light: SparkleLight,
    key: readonly unknown[],
  ) {
    if (
      this.overlay?.parent === skin &&
      this.overlay.geometry === skin.geometry &&
      key.length === this.key.length &&
      key.every((value, index) => value === this.key[index])
    )
      return this.overlay;
    this.detach();
    const fx = inputs();
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: (skin.material as THREE.Material).side,
    });
    material.blending = THREE.CustomBlending;
    material.blendSrc = THREE.OneFactor;
    material.blendDst = THREE.OneMinusSrcAlphaFactor;
    material.blendSrcAlpha = THREE.ZeroFactor;
    material.blendDstAlpha = THREE.OneFactor;
    const inside = coordinates.x
      .greaterThanEqual(0)
      .and(coordinates.x.lessThanEqual(1))
      .and(coordinates.y.greaterThanEqual(0))
      .and(coordinates.y.lessThanEqual(1));
    const gate = select(inside, edge, float(0));
    // Duochrome : poids de Fresnel pow(1 − max(N·V, 0), p), teinte décalée éclairée par la clé et la salle.
    const n = normalize(normalWorld),
      v = normalize(cameraPosition.sub(positionWorld)),
      l = normalize(light.direction);
    const weight = fx.strength
      .mul(pow(float(1).sub(max(n.dot(v), 0)), fx.power.max(0.1)))
      .mul(gate)
      .clamp(0, 1);
    const irradiance = light.radiance.mul(
      max(n.dot(l), 0)
        .add(this.ambient)
        .mul(1 / Math.PI),
    );
    const duochrome = fx.shift.mul(irradiance).mul(weight);
    const glints = glitterV2(fx, coordinates, light).mul(gate);
    const glow = fx.fluorescence.mul(this.ultraviolet).mul(MAKEUP_FX_RENDER.fluorescence.gain).mul(gate);
    material.colorNode = duochrome.add(glints).add(glow);
    material.opacityNode = weight;
    material.name = MAKEUP_FX_RENDER.model;
    const overlay = new THREE.Mesh(skin.geometry, material);
    overlay.name = MAKEUP_FX_RENDER.model;
    // Au-dessus de la peau, sous la carte du Défi (4) et les pointillés (5).
    overlay.renderOrder = 3;
    overlay.frustumCulled = false;
    overlay.castShadow = overlay.receiveShadow = false;
    overlay.userData.skipAOPrepass = true;
    overlay.raycast = () => {};
    overlay.morphTargetInfluences = skin.morphTargetInfluences;
    overlay.morphTargetDictionary = skin.morphTargetDictionary;
    skin.add(overlay);
    this.overlay = overlay;
    this.key = key;
    return overlay;
  }
  show(visible: boolean) {
    if (!this.overlay) return;
    this.overlay.visible = visible;
    const skin = this.overlay.parent as THREE.Mesh | null;
    if (skin && this.overlay.morphTargetInfluences !== skin.morphTargetInfluences) {
      this.overlay.morphTargetInfluences = skin.morphTargetInfluences;
      this.overlay.morphTargetDictionary = skin.morphTargetDictionary;
    }
  }
  get attached() {
    return !!this.overlay;
  }
  get mesh() {
    return this.overlay;
  }
  detach() {
    if (!this.overlay) return;
    this.overlay.removeFromParent();
    this.overlay.material.dispose();
    this.overlay = null;
    this.key = [];
  }
  dispose() {
    this.detach();
  }
}

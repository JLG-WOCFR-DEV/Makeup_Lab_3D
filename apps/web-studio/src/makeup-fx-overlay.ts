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
  materialEnvIntensity,
  max,
  mix,
  normalWorld,
  normalize,
  pmremTexture,
  positionView,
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
import {
  DUOCHROME_GLOSS,
  DUOCHROME_GLOSS_V2,
  type DuochromeGlossModel,
  GLITTER_BRDF_V3,
  GLITTER_BRDF_V4,
  MAKEUP_FX_RENDER,
} from '../../../packages/paint-engine/src/makeup-fx';
import type { CpuFxTextures } from './cpu-fx-textures';
import { FX_MOOD_GLINT } from './fx-mood';
import { MAKEUP_FX_HALO, MakeupFxHalo } from './makeup-fx-halo';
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
    // Octet haut et reste (voir `PaintAtlas.compose`) : 16 bits, exacts après filtrage bilinéaire.
    density: glow.a.add(tint.a.div(255)),
    sizeMm: params.g.mul(MAKEUP_FX_RENDER.sizeScale).div(max(params.b, 1e-4)).max(0.05),
    tint: tint.rgb,
    fluorescence: glow.rgb,
  };
}

const hash = (cell: V2, seed: number) =>
  fract(sin(cell.dot(vec2(127.1 + seed * 7.13, 311.7 - seed * 3.71))).mul(43758.5453));

/**
 * Lampe principale reçue ici : atténuée par l'ombre portée avec glint-shadow-v1, l'uniforme d'origine sinon. L'ombre se
 * lit avant toute branche : WebGPU refuse une lecture comparée de la carte sous une condition.
 */
const lampOn = (light: SparkleLight): V3 =>
  light.shadow ? light.radiance.mul(light.shadow).toVar() : (light.radiance as unknown as V3);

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
    const lamp = lampOn(light);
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
        colour.mul(lamp).mul(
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
 * Modèles d'éclairage des paillettes : v2 (lumière clé seule), v3 (clé + environnement + irisation) et v4 (facettes
 * moins miroir : lobe de la clé élargi, environnement lu plus flou).
 */
export type GlitterModel = 'glitter-brdf-v2' | 'glitter-brdf-v3' | 'glitter-brdf-v4';

/** Paramètres d'éclairage partagés par glitter-brdf-v3 et v4 ; les paillettes elles-mêmes ne changent pas. */
export interface GlitterLighting {
  /** Inclinaison maximale de la micro-normale (radians). */
  tilt: number;
  keyAlpha: number;
  keyGain: number;
  reflectance: number;
  envRoughness: number;
  horizon: number;
  iridescence: number;
  hueTurns: number;
  lodTarget: number;
}
const V3_LIGHTING: GlitterLighting = {
  ...GLITTER_BRDF_V3,
  tilt: MAKEUP_FX_RENDER.glitter.tilt,
  keyAlpha: MAKEUP_FX_RENDER.glitter.alpha,
  keyGain: MAKEUP_FX_RENDER.glitter.gain,
};
const V4_LIGHTING: GlitterLighting = {
  ...GLITTER_BRDF_V4,
  reflectance: GLITTER_BRDF_V4.reflectance * GLITTER_BRDF_V4.envGain,
};

/**
 * glitter-brdf-v3 : mêmes paillettes et même lobe de lumière clé que `glitterV2()` (mêmes hachages, même cellule,
 * même facette) tant qu'une cellule couvre au moins un pixel, plus le reflet miroir de l'environnement de la scène
 * (`scene.environment`, lu par PMREM comme les cheveux v10) et une irisation par paillette. Sans environnement, seul
 * le lobe de la clé reste. Plus loin, les paillettes passent par niveaux de détail au lieu du lobe moyen de v2 : voir
 * `GLITTER_BRDF_V3.lodTarget`.
 */
export function glitterV3(inputs: FxInputs, coordinates: V2, light: SparkleLight): V3 {
  return litGlitter(inputs, coordinates, light, V3_LIGHTING);
}

/**
 * glitter-brdf-v4 : paillettes de v3, éclairées par un lobe de clé élargi et un environnement lu plus flou. Voir
 * `GLITTER_BRDF_V4`.
 */
export function glitterV4(inputs: FxInputs, coordinates: V2, light: SparkleLight): V3 {
  return litGlitter(inputs, coordinates, light, V4_LIGHTING);
}

function litGlitter(inputs: FxInputs, coordinates: V2, light: SparkleLight, E: GlitterLighting): V3 {
  const G = MAKEUP_FX_RENDER.glitter;
  return Fn(builder => {
    const environment = (builder as unknown as { scene: THREE.Scene | null }).scene?.environment ?? null;
    const lamp = lampOn(light);
    const result = vec3(0).toVar();
    If(inputs.density.greaterThan(1e-3), () => {
      const n = normalize(normalWorld).toVar(),
        l = normalize(light.direction).toVar();
      const v = normalize(cameraPosition.sub(positionWorld)).toVar(),
        h = normalize(l.add(v)).toVar();
      const lit = smoothstep(0, 0.15, n.dot(l))
        .mul(max(n.dot(l), 0))
        .toVar();
      const helper = select(n.y.abs().lessThan(0.9), vec3(0, 1, 0), vec3(1, 0, 0));
      const t = normalize(cross(helper, n)).toVar(),
        b = cross(n, t).toVar();
      const tint = mix(vec3(1), inputs.tint, G.tint).toVar();
      const radiance = (direction: V3) =>
        environment
          ? (pmremTexture as unknown as (...inputs: unknown[]) => V3)(environment, direction, float(E.envRoughness))
              .mul(materialEnvIntensity)
              .mul(smoothstep(0, E.horizon, direction.dot(n)))
          : vec3(0);
      const cells = float(G.faceMm).div(inputs.sizeMm.max(0.05)).toVar();
      const fine = coordinates.mul(cells);
      // Niveau de détail : cellules regroupées par 2^niveau jusqu'à `lodTarget` cellule par pixel, fondu entre deux niveaux.
      const lod = max(fwidth(fine.x), fwidth(fine.y)).max(1e-5).div(E.lodTarget).max(1).log2().toVar();
      const level = lod.floor().toVar();
      /** Reflets d'une grille de paillettes `scale` fois plus grossière que la vraie (scale = 1 : glitter-brdf-v2). */
      const flakes = (scale: F) => {
        const p = coordinates.mul(cells.div(scale)).toVar(),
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
        const distance = sqrt(best);
        const present = select(hash(cell, 21).lessThan(inputs.density), float(1), float(0));
        const footprint = max(fwidth(p.x), fwidth(p.y)).max(1e-5);
        // Couverture du pixel par le disque de la paillette : une paillette plus petite qu'un pixel garde son énergie.
        const disc = float(1)
          .sub(smoothstep(float(G.radius).sub(footprint.mul(0.5)), float(G.radius).add(footprint.mul(0.5)), distance))
          .mul(
            float(2 * G.radius)
              .div(footprint)
              .pow(2)
              .min(1),
          )
          .mul(present);
        const azimuth = hash(cell, 24).mul(Math.PI * 2),
          tilt = sqrt(hash(cell, 25)).mul(E.tilt);
        const facet = normalize(
          n.mul(cos(tilt)).add(
            t
              .mul(cos(azimuth))
              .add(b.mul(sin(azimuth)))
              .mul(sin(tilt)),
          ),
        ).toVar();
        // Lumière clé : lobe GGX de glitter-brdf-v2.
        const c = max(facet.dot(h), 0),
          a2 = E.keyAlpha * E.keyAlpha;
        const dd = c
          .mul(c)
          .mul(a2 - 1)
          .add(1);
        const key = lamp.mul(float(a2).div(dd.mul(dd).mul(Math.PI)).mul(E.keyGain).mul(lit));
        // Environnement : radiance dans la direction miroir du regard sur la facette.
        const mv = max(facet.dot(v), 0).toVar();
        const mirror = facet.mul(mv.mul(2)).sub(v);
        const reflected = radiance(mirror).mul(E.reflectance);
        // Irisation : teinte tirée par paillette, qui tourne avec l'angle de vue ; moyenne 1 sur les trois canaux.
        const hue = hash(cell, 26)
          .add(mv.mul(E.hueTurns))
          .mul(Math.PI * 2);
        const rainbow = vec3(cos(hue), cos(hue.add((4 * Math.PI) / 3)), cos(hue.add((2 * Math.PI) / 3)))
          .mul(hash(cell, 27).mul(E.iridescence))
          .add(1);
        return rainbow.mul(key.add(reflected)).mul(disc);
      };
      const near = flakes(level.exp2()),
        far = flakes(level.add(1).exp2());
      result.assign(tint.mul(mix(near, far, lod.sub(level))));
    });
    return result;
  })();
}

/**
 * duochrome-gloss : reflet net de l'environnement dans la direction miroir de la peau (normale lisse : le film couvre
 * les pores), coloré par la teinte décalée du duochrome et irisé avec l'angle, pondéré par Schlick × intensité composée.
 * Sans environnement : rien. Constantes `DUOCHROME_GLOSS` (v1) ou `DUOCHROME_GLOSS_V2` (référence CPU
 * `duochromeGlossWeight`, `duochromeGlossColour`).
 */
export function duochromeGloss(inputs: FxInputs, D: DuochromeGlossModel = DUOCHROME_GLOSS_V2): V3 {
  return Fn(builder => {
    const environment = (builder as unknown as { scene: THREE.Scene | null }).scene?.environment ?? null;
    if (!environment) return vec3(0);
    const result = vec3(0).toVar();
    If(inputs.strength.greaterThan(1e-3), () => {
      const n = normalize(normalWorld).toVar(),
        v = normalize(cameraPosition.sub(positionWorld)).toVar();
      const nv = n.dot(v).clamp(0, 1).toVar();
      const mirror = n.mul(nv.mul(2)).sub(v).toVar();
      const fresnel = float(1)
        .sub(nv)
        .pow(5)
        .mul(1 - D.f0)
        .add(D.f0);
      const peak = max(max(inputs.shift.x, inputs.shift.y), max(inputs.shift.z, 1e-3));
      const hue = nv
        .mul(D.hueTurns)
        .add(D.huePhase)
        .mul(Math.PI * 2);
      const rainbow = vec3(cos(hue), cos(hue.add((4 * Math.PI) / 3)), cos(hue.add((2 * Math.PI) / 3)))
        .mul(D.iridescence)
        .add(1);
      const colour = inputs.shift
        .div(peak)
        .mul(D.tint)
        .add(1 - D.tint)
        .mul(rainbow);
      const radiance = (pmremTexture as unknown as (...inputs: unknown[]) => V3)(
        environment,
        mirror,
        float(D.roughness),
      ).mul(materialEnvIntensity);
      result.assign(
        radiance
          .mul(colour)
          .mul(fresnel.mul(inputs.strength).mul(D.gain))
          .mul(smoothstep(0, D.horizon, mirror.dot(n))),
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
  /**
   * Éclairage des paillettes : glitter-brdf-v4 par défaut depuis le 18 décembre (v3 depuis le 10) ; v2 et v3 restent
   * disponibles pour comparer.
   */
  private glitter: GlitterModel = 'glitter-brdf-v4';
  private last: Parameters<MakeupFxOverlay['attach']> | null = null;
  /** Reflet mouillé des duochromes : duochrome-gloss-v2 par défaut depuis le 18 décembre (v1 depuis le 10). */
  private gloss: DuochromeGlossModel | null = DUOCHROME_GLOSS_V2;
  /** makeup-fx-halo-v1 : halo des éclats, actif par défaut depuis le 10 décembre ; `halo.enabled = false` pour les bancs. */
  /** fx-mood-v1 : teinte des éclats partagée par toutes les surimpressions (lue par les bancs). */
  readonly moodGlint = FX_MOOD_GLINT;
  readonly halo = new MakeupFxHalo(() => !!this.overlay?.visible && !!this.overlay.parent);
  /** Réglage d'essai de l'éclairage des paillettes (bancs seulement) ; `null` rend les constantes du modèle. */
  private tuning: Partial<GlitterLighting> | null = null;
  setGlitterTuning(tuning: Partial<GlitterLighting> | null) {
    this.tuning = tuning;
    this.rebuild();
  }
  get glitterModel() {
    return this.glitter;
  }
  get duochromeGloss() {
    return this.gloss !== null;
  }
  get duochromeGlossModel() {
    return this.gloss?.model ?? null;
  }
  /** Change le modèle d'éclairage des paillettes et reconstruit la surimpression si elle est affichée (bancs). */
  setGlitterModel(model: GlitterModel) {
    if (model === this.glitter) return;
    this.glitter = model;
    this.rebuild();
  }
  /**
   * Active (`true` = v2, ou le modèle nommé) ou retire le reflet duochrome-gloss et reconstruit la surimpression si elle
   * est affichée (bancs).
   */
  setDuochromeGloss(enabled: boolean | DuochromeGlossModel['model']) {
    const next = enabled === false ? null : enabled === 'duochrome-gloss-v1' ? DUOCHROME_GLOSS : DUOCHROME_GLOSS_V2;
    if (next === this.gloss) return;
    this.gloss = next;
    this.rebuild();
  }
  private rebuild() {
    const last = this.last,
      visible = this.overlay?.visible ?? true;
    if (!this.overlay || !last) return;
    this.detach();
    this.attach(...last);
    this.show(visible);
  }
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
    this.last = [skin, coordinates, inputs, edge, light, key];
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
      (light.shadow ? max(n.dot(l), 0).mul(light.shadow) : max(n.dot(l), 0)).add(this.ambient).mul(1 / Math.PI),
    );
    const duochrome = fx.shift.mul(irradiance).mul(weight);
    const tuning = this.tuning;
    const shade =
      this.glitter === 'glitter-brdf-v2'
        ? glitterV2
        : (fx: FxInputs, uv: V2, key: SparkleLight) =>
            litGlitter(fx, uv, key, { ...(this.glitter === 'glitter-brdf-v3' ? V3_LIGHTING : V4_LIGHTING), ...tuning });
    const glints = shade(fx, coordinates, light).mul(gate).mul(FX_MOOD_GLINT);
    const glow = fx.fluorescence.mul(this.ultraviolet).mul(MAKEUP_FX_RENDER.fluorescence.gain).mul(gate);
    const gloss = this.gloss ? duochromeGloss(fx, this.gloss).mul(gate) : vec3(0);
    // Passe du halo (contexte `fxHalo`) : la seule partie spéculaire au-delà du seuil, cachée derrière une surface plus
    // proche, ajoutée sans masquer ce qui est déjà dans l'image.
    const inHalo = (builder: THREE.NodeBuilder) => (builder.context as { fxHalo?: boolean }).fxHalo === true;
    material.colorNode = Fn((builder: THREE.NodeBuilder) => {
      if (!inHalo(builder)) return duochrome.add(glints).add(glow).add(gloss);
      const bright = max(glints.add(gloss).sub(this.halo.threshold), vec3(0));
      const sceneZ = this.halo.sceneViewZ as F | null;
      return sceneZ
        ? select(positionView.z.greaterThanEqual(sceneZ.sub(MAKEUP_FX_HALO.occlusion)), bright, vec3(0))
        : bright;
    })();
    material.opacityNode = Fn((builder: THREE.NodeBuilder) => (inHalo(builder) ? float(0) : weight))();
    material.name = MAKEUP_FX_RENDER.model;
    const overlay = new THREE.Mesh(skin.geometry, material);
    overlay.name = MAKEUP_FX_RENDER.model;
    // Au-dessus de la peau, sous la carte du Défi (4) et les pointillés (5).
    overlay.renderOrder = 3;
    overlay.frustumCulled = false;
    overlay.castShadow = overlay.receiveShadow = false;
    overlay.userData.skipAOPrepass = true;
    overlay.raycast = () => {};
    overlay.layers.enable(MAKEUP_FX_HALO.layer);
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
    this.last = null;
  }
  dispose() {
    this.detach();
    this.halo.dispose();
  }
}

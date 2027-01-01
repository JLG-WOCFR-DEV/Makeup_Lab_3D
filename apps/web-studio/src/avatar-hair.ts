import type { AvatarKtx2 } from './avatar-ktx2';
import { readChoice, readPreference, writePreference } from './preference-store';
import { fetchAhead, losslessBytes, losslessTexture } from './lossless-assets';
import * as THREE from 'three/webgpu';
import { color, mix, texture, uv, vec2 } from 'three/tsl';
import { animateHairMotion, applyHairMotionWeights, hairMotionAmplitude, prepareHairMotion } from './hair-motion';
import type { HairCameraImpulse, HairHeadMotion, HairMotionTracker, HairPhysics } from './hair-physics';
import type { HairProbeDeform } from './hair-probe-deform';
import {
  HAIR_LAYER,
  STRAND_SHADOW,
  createHairMaterial,
  isFibreModel,
  hasHairAppearance,
  hasStableHairCoverage,
  hasCloseupHair,
  hasGrazingHair,
  hasTemporalHair,
  hasThinnedFlyaways,
  hasBabyHairs,
  hasVolumetricHair,
  thinnedFlyaway,
  type HairNodeMaterial,
  type HairShadingModel,
} from './hair-shading';
import { prepareHairCoverage, stableHairCoverage } from './hair-antialias';
import { HAIR_TEMPORAL } from './hair-temporal';
import { applyFaceHairFit, type FaceHairFit } from './face-hair-fit';
import { densityCoverage, hairAppearance } from './hair-appearance';
import {
  HAIRLINE_DEFAULTS,
  normalizeHairlineSettings,
  sameHairlineSettings,
  type HairlineSettings,
} from './hairline-recession';
import {
  buildHairFibres,
  fibreAmount,
  HAIR_FIBRES,
  HAIR_FIBRES_V2,
  type FibreGeometry,
  type HairFibreMode,
} from './hair-fibres';
import { HairPicker } from './hair-picking';
import { HAIR_GRAZING, HAIR_GRAZING_V9, grazingCoverage, grazingWeight, localHairCoverage } from './hair-grazing';
import { fibreSources, unpackFibres } from './hair-fibres-data';
import { buildDenseFibres } from './hair-fibres-build';
import {
  fibreDetailLevel,
  progressiveFibreBudget,
  hairHeadPixels,
  HAIR_FIBRE_DETAIL,
  type FibreDetailLevel,
} from './hair-fibres-detail';
import { HairJewelryContact } from './hair-jewelry-contact';
import type { HairVolumeTextures } from './hair-volume';
import type { HairTangentAtlas } from './hair-flow-map';
import { HAIR_BABY_HAIRS, buildBabyHairs } from './hair-baby-hairs';
/** Fibres de lisière v1, fibres denses v2, ou cheveux courts de lisière (hair-baby-hairs-v1). */
type StrandMode = HairFibreMode | 'baby';
import { inheritHairLocks, prepareHairLocks } from './hair-locks';
import { inheritHairRoots, prepareHairRoots } from './hair-roots';
import type { ContactProbe } from './jewelry-collision';
import { HairSkullBinding, HAIR_SKULL_FIT, type HairSkullSurface } from './hair-skull-fit';
import { densifyHairCrown } from './hair-crown-density';
import type { HairStrands, StrandSet } from './hair-strands';
import type { HairStrandMotion, HairWearer } from './hair-strand-motion';
import type { CardMotion } from './hair-card-motion';

export const HAIR_GROUPS = [
  { id: 'short', label: 'Courts' },
  { id: 'medium', label: 'Mi-longs' },
  { id: 'long', label: 'Longs' },
  { id: 'tied', label: 'Attachés' },
] as const;
export type HairGroupId = (typeof HAIR_GROUPS)[number]['id'];
/** Gallery order. The first three ids and 'none' predate the gallery: saved preferences stay valid. */
export const HAIR_STYLES = [
  { id: 'none', label: 'Sans cheveux', group: 'short' },
  { id: 'pixie', label: 'Pixie', group: 'short' },
  { id: 'atelier-pixie', label: 'Pixie balayée', group: 'short' },
  { id: 'atelier-bixie', label: 'Bixie', group: 'short' },
  { id: 'atelier-textured-crop', label: 'Crop texturé, côtés fondus', group: 'short' },
  { id: 'atelier-bob-micro', label: 'Micro-carré', group: 'short' },
  { id: 'atelier-curly-crop', label: 'Courte bouclée, nuque dégradée', group: 'short' },
  { id: 'bob', label: 'Carré court', group: 'short' },
  { id: 'coils', label: 'Boucles serrées', group: 'short' },
  { id: 'cornrows', label: 'Tresses plaquées', group: 'short' },
  { id: 'atelier-bob', label: 'Carré droit', group: 'medium' },
  { id: 'atelier-bob-french', label: 'Carré français', group: 'medium' },
  { id: 'atelier-bob-angled', label: 'Carré plongeant', group: 'medium' },
  { id: 'atelier-bob-italian', label: 'Carré italien', group: 'medium' },
  { id: 'atelier-lob', label: 'Lob, carré long', group: 'medium' },
  { id: 'atelier-shag', label: 'Shag à frange rideau', group: 'medium' },
  { id: 'atelier-wolf-cut', label: 'Wolf cut', group: 'medium' },
  { id: 'atelier-rachel', label: 'Dégradé « Rachel »', group: 'medium' },
  { id: 'atelier-mullet', label: 'Mulet doux', group: 'medium' },
  { id: 'atelier-afro', label: 'Afro ronde', group: 'medium' },
  { id: 'bob-bangs', label: 'Carré à frange', group: 'medium' },
  { id: 'bob-curly', label: 'Carré bouclé', group: 'medium' },
  { id: 'waves', label: 'Mi-long souple', group: 'medium' },
  { id: 'side-fringe', label: 'Frange de côté', group: 'medium' },
  { id: 'atelier-long-layers', label: 'Long dégradé', group: 'long' },
  { id: 'atelier-butterfly', label: 'Papillon', group: 'long' },
  { id: 'atelier-hime', label: 'Hime', group: 'long' },
  { id: 'atelier-hollywood', label: 'Ondulations Hollywood', group: 'long' },
  { id: 'long-straight', label: 'Long lisse', group: 'long' },
  { id: 'long-side-waves', label: 'Longues ondulations · raie de côté', group: 'long' },
  { id: 'long-bangs', label: 'Long à frange', group: 'long' },
  { id: 'long-messy', label: 'Long flou relevé', group: 'long' },
  { id: 'long-afro', label: 'Afro', group: 'long' },
  { id: 'safehair-portrait', label: 'Long SAFE-Hair (IA)', group: 'long' },
  { id: 'safehair-curls-long', label: 'Boucles longues (IA)', group: 'long' },
  { id: 'safehair-sleek-long', label: 'Long lisse brillant (IA)', group: 'long' },
  { id: 'safehair-waves-side', label: 'Ondulations de côté (IA)', group: 'medium' },
  { id: 'safehair-shag-layered', label: 'Shag dégradé (IA)', group: 'medium' },
  { id: 'bun', label: 'Chignon', group: 'tied' },
  { id: 'ponytail', label: 'Queue de cheval', group: 'tied' },
  { id: 'atelier-ponytail', label: 'Queue haute ondulée', group: 'tied' },
  { id: 'atelier-low-bun', label: 'Chignon bas', group: 'tied' },
  { id: 'atelier-french-twist', label: 'Chignon banane', group: 'tied' },
  { id: 'updo-braids', label: 'Chignons tressés', group: 'tied' },
] as const satisfies readonly { id: string; label: string; group: HairGroupId }[];
export type HairStyleId = (typeof HAIR_STYLES)[number]['id'];
export type CardStyle = Exclude<HairStyleId, 'none'>;
const ZERO_WEIGHTS = [0, 0, 0, 0] as const;
/** Copie de HAIR_STRANDS (hair-strands.ts), chargé à la demande ; égalité contrôlée par tests/hair-strands.test.ts. */
export const STRAND_COUNTS = { full: 20_000, least: 5_000 } as const;
const PROBE_POINT = new THREE.Vector3();
const PROBE_CENTER = new THREE.Vector3();
const PROBE_SCALE = new THREE.Vector3();
const PREFERENCE_KEY = 'makeup-lab-hair-v1';
/** Cartes (défaut) ou vraies mèches en essai (hair-strands-v1, hair-strands.ts). Réglage de rendu, hors look et projet. */
export const HAIR_RENDERS = [
  { id: 'cards', label: 'Cartes' },
  { id: 'strands', label: 'Vraies mèches (essai)' },
] as const;
export type HairRender = (typeof HAIR_RENDERS)[number]['id'];
export const isHairRender = (value: unknown): value is HairRender => HAIR_RENDERS.some(({ id }) => id === value);
export const HAIR_ALPHA_TEST = 0.06;
export const HAIR_DIRECTORY = '/assets/avatars/makeup-neutral/hair/';
/** Decoded styles kept at once: the visible one and the two most recently shown. */
export const HAIR_CACHE_STYLES = 3;
export function isHairStyle(value: unknown): value is HairStyleId {
  return HAIR_STYLES.some(style => style.id === value);
}
export function hairStyleLabel(style: HairStyleId) {
  return HAIR_STYLES.find(entry => entry.id === style)!.label;
}
export function preferredHair(): HairStyleId {
  const style = readChoice(PREFERENCE_KEY, isHairStyle, 'bob');
  return isAIHairStyle(style) && !aiHairEnabled() ? 'bob' : style;
}
/** Coupes générées par SAFE-Hair (lot 42b/43), proposées seulement sur option. */
export function isAIHairStyle(style: HairStyleId) {
  return style.startsWith('safehair-');
}
/** Coupes dessinées ici mèche par mèche (scripts/hair-groom/) : leurs cartes ne servent qu'au pinceau, aux bijoux et à la physique. */
export function isDrawnHair(style: HairStyleId) {
  return style.startsWith('atelier-');
}
/** Coupes dessinées dont la nuque est posée sur le cou ; un carré, lui, tombe à distance. */
const CLOSE_NAPES: ReadonlySet<HairStyleId> = new Set([
  'atelier-pixie',
  'atelier-bixie',
  'atelier-textured-crop',
  'atelier-curly-crop',
  'atelier-low-bun',
  'atelier-french-twist',
]);
const AI_HAIR_KEY = 'makeup-lab.hair-ai.v1';
/** Option « Coupes IA » de la galerie : désactivée par défaut, hors look et projet. */
export function aiHairEnabled() {
  return readPreference(AI_HAIR_KEY) === 'on';
}
export function rememberAIHair(enabled: boolean) {
  writePreference(AI_HAIR_KEY, enabled ? 'on' : 'off');
}
export function rememberHair(style: HairStyleId) {
  writePreference(PREFERENCE_KEY, style);
}

const CUSTOM_KEY = 'makeup-lab.hair-custom.v1';
/** Coiffure sur mesure portée sur cette coupe (hair-salon-v1), ou null : la coupe telle qu'elle est livrée. */
export function wornHairstyle(style: HairStyleId): string | null {
  const [base, id] = (readPreference(CUSTOM_KEY) ?? '').split(':');
  return base === style && id ? id : null;
}
export function wearHairstyle(style: HairStyleId, id: string | null) {
  writePreference(CUSTOM_KEY, id ? `${style}:${id}` : '');
}

export interface HairCoverage {
  width: number;
  height: number;
  red: Uint8Array;
}

/** Bilinear level-zero coverage, same image origin as glTF. Transparent card
 * rectangles must not intercept the makeup brush in the gaps between strands. */
export function hairCoverageAt(mask: HairCoverage, point: THREE.Vector2): number {
  const x = THREE.MathUtils.clamp(point.x * mask.width - 0.5, 0, mask.width - 1);
  const y = THREE.MathUtils.clamp(point.y * mask.height - 0.5, 0, mask.height - 1);
  const x0 = Math.floor(x),
    y0 = Math.floor(y),
    dx = x - x0,
    dy = y - y0;
  const read = (a: number, b: number) =>
    mask.red[Math.min(b, mask.height - 1) * mask.width + Math.min(a, mask.width - 1)]! / 255;
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(read(x0, y0), read(x0 + 1, y0), dx),
    THREE.MathUtils.lerp(read(x0, y0 + 1), read(x0 + 1, y0 + 1), dx),
    dy,
  );
}

/** Actual Epic LOD0 cards, owned by this instance. This web material approximates
 * fibres; it is not Unreal's strand renderer. */
export class AvatarHair {
  readonly root = new THREE.Group();
  private cardTriangles = 0;
  private strands: { mesh: THREE.Mesh; data: FibreGeometry; mode: StrandMode; source: THREE.Mesh }[] = [];
  private jewelryContact = new HairJewelryContact(
    uv => hairCoverageAt(this.coverageMask, uv),
    () => {
      this.shadowRevision++;
    },
  );
  private contactMargins = new Map<THREE.Mesh, number>();
  private skullMargins = new Map<THREE.Mesh, number>();
  private skull: HairSkullBinding | null = null;
  fitRevision = 0;
  scalpRevision = -1;
  volumeRevision = -1;
  private pickers: HairPicker[] = [];
  private strandMaterial: HairNodeMaterial;
  /** hair-shading-v10 et v11, compilés à la première demande pour ne rien coûter aux comparaisons. */
  private volumetric: { cards: HairNodeMaterial; strands: HairNodeMaterial } | null = null;
  private strandAmount = HAIR_FIBRES.defaultAmount as number;
  private fibreMode: HairFibreMode = 'full';
  private detailLevel: FibreDetailLevel | undefined;
  private headPixels: number | undefined;
  private denseJob: Promise<void> | null = null;
  private denseAbort = new AbortController();
  /** État géométrique de la carte d'ombre, indépendant de la caméra et de la peinture. */
  shadowRevision = 0;
  private motionSeconds = 0;
  physics: HairPhysics | null = null;
  private probe: { center: THREE.Vector3; radius: number } | null = null;
  private probeDeform: HairProbeDeform | null = null;
  private probeDeformJob: Promise<void> | null = null;
  tracker: HairMotionTracker | null = null;
  denseBuildMs = 0;
  private material: THREE.MeshPhysicalNodeMaterial;
  /** hair-shading-v1 and v2 (a shared uniform switches them); `material` stays as the historical comparison (epic-hair-cards-v1). */
  private fibreMaterial: HairNodeMaterial;
  private shading: HairShadingModel = 'hair-shading-v9';
  private density = hairAppearance().density;
  private hairline: HairlineSettings = { ...HAIRLINE_DEFAULTS };
  private meshes: THREE.Mesh[] = [];
  private movingMeshes: THREE.Mesh[] = [];
  /** hair-strands-v1 : chargées à la demande, rendues avec la coupe ; les cartes cachées servent encore au pinceau. */
  private strandHair: HairStrands | null = null;
  /** Guides simulés des mèches (hair-dynamics-v1) et bijoux qui les écartent. */
  strandMotion: HairStrandMotion | null = null;
  /** Les mêmes guides pour les cartes et leurs fibres (hair-card-motion-v1) ; null dans les bancs synchrones. */
  cardMotion: CardMotion | null = null;
  /** Passage des petites flexions communes (0) aux guides (1), une fois ceux-ci prêts. */
  private handover = 0;
  /** Distance à la racine de chaque sommet de carte, en mètres. */
  readonly rootDistances: Float32Array[] = [];
  /** Visage qui porte la coupe, posé quand elle est montrée. */
  wearer: HairWearer | null = null;
  private strandsWanted = false;
  /** Vrai quand cette coupe n'a pas de mèches : elle reste en cartes, sans nouvel essai. */
  strandsMissing = false;
  /** Vrai quand les mèches viennent du salon : les cartes ne décrivent plus la coiffure. */
  tailored = false;
  private faceFit: FaceHairFit | null = null;
  private skullFrame: { matrix: THREE.Matrix4; surface: HairSkullSurface } | null = null;
  /** Rendu dont vient `scalp` : les racines des mèches ne sont pas celles des cartes. */
  scalpStrands = false;
  /** Vrai quand `volume` vient des mèches elles-mêmes (coupes dessinées ici). */
  volumeStrands = false;
  /** hair-scalp-v1 map of this style on its face, measured once when first shown (hair-scalp.ts); released with the style. */
  scalp: THREE.Texture | null = null;
  /** Measurement of `scalp` in progress or done; set by the avatar surface. */
  scalpJob: Promise<void> | null = null;
  /** hair-volume-v1 of this style on its face, measured once (hair-volume-map.ts); released with the style. */
  volume: HairVolumeTextures | null = null;
  volumeJob: Promise<void> | null = null;
  /** hair-depth-v1 en cours de mesure, et forme des mèches qui la portent ; −1 : à mesurer, ou éteinte. */
  depthJob: Promise<void> | null = null;
  depthRevision = -1;
  /** True once disposed: a late scalp measurement is dropped. */
  released = false;
  constructor(
    readonly style: CardStyle,
    scene: THREE.Object3D,
    private attribute: THREE.Texture,
    private tangent: THREE.Texture,
    readonly coverageMask: HairCoverage,
    readonly bytes = 0,
    /** Canaux R/G de l'atlas Tangent pour hair-flow-v1 ; null : v13 garde la direction de chaque carte. */
    readonly tangentAtlas: HairTangentAtlas | null = null,
    /** Montage par tranches : appeler `assembled()` avant tout autre usage. */
    staged = false,
  ) {
    this.root.name = `MakeupNeutral_hair_${style}`;
    this.root.add(scene);
    this.root.updateMatrixWorld(true);
    // Fitted offline to MakeupNeutral, in metres. Parent normalizes the avatar.
    for (const tex of [attribute, tangent]) {
      tex.flipY = false;
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
    }
    const attrs = texture(attribute, uv()),
      fibre = texture(tangent, uv());
    this.material = new THREE.MeshPhysicalNodeMaterial({
      side: THREE.DoubleSide,
      roughness: 0.58,
      metalness: 0,
      ior: 1.55,
      specularIntensity: 0.35,
      alphaTest: HAIR_ALPHA_TEST,
      alphaToCoverage: true,
    });
    // Compact Epic atlas: R coverage, G depth, B strand seed; tangent A is U.
    const tone = attrs.b
      .mul(0.28)
      .add(0.72)
      .mul(mix(0.7, 1, fibre.a.smoothstep(0, 0.32)));
    this.material.colorNode = color('#493025').mul(tone).mul(attrs.g.mul(0.22).add(0.78));
    this.material.opacityNode = attrs.r;
    // Shadow pass does not inherit opacityNode: cut out its rectangles too.
    this.material.maskShadowNode = attrs.r.greaterThan(0.25);
    // glTF flips V; negate the tangent-space bitangent coordinate once.
    this.material.anisotropyNode = vec2(fibre.r.mul(2).sub(1), fibre.g.mul(2).sub(1).negate()).normalize().mul(0.72);
    this.fibreMaterial = createHairMaterial(attribute, tangent);
    this.strandMaterial = createHairMaterial(attribute, tangent, true);
    this.assembly = this.assemble(scene);
    if (!staged) while (!this.assembly.next().done);
  }
  private assembly: Generator<void>;
  /** Finit un montage par tranches ; `pace` rend la main entre deux. */
  async assembled(pace: () => Promise<void>) {
    while (!this.assembly.next().done) await pace();
  }
  private *assemble(scene: THREE.Object3D): Generator<void> {
    const { style, coverageMask } = this,
      found: THREE.Mesh[] = [];
    scene.traverse(object => {
      if ((object as THREE.Mesh).isMesh) found.push(object as THREE.Mesh);
    });
    let triangles = 0;
    for (const mesh of found) {
      if (!mesh.geometry.getAttribute('uv') || !mesh.geometry.getAttribute('tangent'))
        throw new Error('Coiffure sans UV ou tangentes.');
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mat.dispose();
      mesh.material = this.fibreMaterial;
      mesh.layers.enable(HAIR_LAYER);
      this.meshes.push(mesh);
      mesh.geometry.setAttribute(
        'hairStrand',
        new THREE.Float32BufferAttribute(new Float32Array(mesh.geometry.getAttribute('position').count), 1),
      );
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      prepareHairMotion(mesh, style);
      prepareHairCoverage(mesh.geometry);
      prepareHairLocks(mesh);
      // Les cartes de long-messy sont des fragments de mèche, sans sens constant dans l'atlas.
      this.rootDistances.push(prepareHairRoots(mesh, style === 'long-messy'));
      this.movingMeshes.push(mesh);
      triangles += (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
      const picker = new HairPicker(mesh.geometry);
      this.pickers.push(picker);
      const owner = this;
      const normalMatrix = new THREE.Matrix3(),
        normal = new THREE.Vector3();
      mesh.raycast = function (raycaster, hits) {
        if (owner.tailored && owner.strandsShown) return;
        const candidates: THREE.Intersection[] = [];
        picker.raycast(this, raycaster, candidates);
        for (const hit of candidates)
          if (hit.uv) {
            let coverage = hairCoverageAt(coverageMask, hit.uv);
            if (hasGrazingHair(owner.shading) && hit.face) {
              // La face du raycast natif suit les morph targets, comme normalFlat dans le shader.
              normalMatrix.getNormalMatrix(this.matrixWorld);
              const cosine = normal
                .copy(hit.face.normal)
                .applyMatrix3(normalMatrix)
                .normalize()
                .dot(raycaster.ray.direction);
              if (grazingWeight(cosine) > 0)
                coverage = grazingCoverage(
                  coverage,
                  localHairCoverage(coverageMask, hit.uv.x, hit.uv.y),
                  cosine,
                  owner.shading === 'hair-shading-v8' ? HAIR_GRAZING.depth : HAIR_GRAZING_V9.depth,
                );
            }
            let alpha = hasHairAppearance(owner.shading) ? densityCoverage(coverage, owner.density) : coverage;
            if (hasStableHairCoverage(owner.shading) && hit.face)
              alpha = stableHairCoverage(alpha, mesh.geometry.getAttribute('hairCoverageSeed').getX(hit.face.a));
            if (alpha > HAIR_ALPHA_TEST) hits.push(hit);
          }
      };
      yield;
    }
    this.cardTriangles = triangles;
    for (const source of this.meshes) {
      const share = (source.geometry.index?.count ?? source.geometry.getAttribute('position').count) / 3 / triangles;
      const data = buildHairFibres(source, Math.floor(HAIR_FIBRES.maxPerStyle * share));
      if (!data.count) {
        data.geometry.dispose();
        continue;
      }
      this.mountFibres(source, data, 'edges');
      yield;
    }
    // hair-baby-hairs-v1 : après les fibres de lisière, pour garder leur ordre ; visibles seulement en v15.
    buildBabyHairs(this.meshes, HAIR_BABY_HAIRS.maxPerStyle).forEach((data, i) => {
      if (data.count) this.mountFibres(this.meshes[i]!, data, 'baby');
      else data.geometry.dispose();
    });
  }
  /** Cheveux courts de lisière montés pour cette coupe (visibles ou non). */
  get babyHairCapacity() {
    return this.strands.reduce((sum, entry) => sum + (entry.mode === 'baby' ? entry.data.count : 0), 0);
  }
  private mountFibres(source: THREE.Mesh, data: FibreGeometry, mode: StrandMode) {
    inheritHairLocks(data.geometry, source.geometry, data.binding.indices, HAIR_FIBRES.sides);
    inheritHairRoots(data.geometry, source.geometry, data.binding, HAIR_FIBRES.sides);
    const mesh = new THREE.Mesh(
      data.geometry,
      hasVolumetricHair(this.shading) ? this.volumetricMaterials.strands : this.strandMaterial,
    );
    mesh.name =
      mode === 'baby' ? `${source.name}_hair_baby_v1` : `${source.name}_hair_fibres_${mode === 'edges' ? 'v1' : 'v2'}`;
    mesh.layers.enable(HAIR_LAYER);
    mesh.receiveShadow = true;
    mesh.userData.skipAOPrepass = true;
    // Frère de la carte, avec la même transformation locale (pas une seconde transformation de sa géométrie).
    mesh.matrix.copy(source.matrix);
    mesh.matrixAutoUpdate = false;
    source.parent!.add(mesh);
    // Les cheveux de lisière n'existent à l'écran qu'en v15 : masqués dès le montage, avant tout setFibres.
    if (mode === 'baby')
      mesh.visible = hasBabyHairs(this.shading) && hasHairAppearance(this.shading) && this.strandAmount > 0;
    const entry = { mesh, data, mode, source };
    this.cardMotion?.adopt(mesh);
    this.strands.push(entry);
    this.movingMeshes.push(mesh);
    if (this.physics?.active) applyHairMotionWeights([mesh], this.physics.weights);
    this.shadowRevision++; // Une nouvelle géométrie invalide l'ombre, indépendamment du LOD caméra.
    const picker = new HairPicker(data.geometry);
    this.pickers.push(picker);
    const owner = this;
    mesh.raycast = function (raycaster, hits) {
      // Cheveux de lisière : posés sur la peau, le maquillage passe dessous ; ils n'interceptent jamais le pinceau.
      if (mode === 'baby' || owner.strandsShown) return;
      // v14 : les frisottis retirés du rendu ne protègent plus le visage du pinceau (même règle que le shader).
      if (!hasThinnedFlyaways(owner.shading)) {
        picker.raycast(this, raycaster, hits);
        return;
      }
      const candidates: THREE.Intersection[] = [];
      picker.raycast(this, raycaster, candidates);
      for (const hit of candidates) if (!hit.uv || !thinnedFlyaway(hit.uv.y)) hits.push(hit);
    };
  }
  private get volumetricMaterials() {
    if (!this.volumetric) {
      const animated = !!this.cardMotion;
      this.volumetric = {
        cards: createHairMaterial(this.attribute, this.tangent, false, true, true, false, animated),
        strands: createHairMaterial(this.attribute, this.tangent, true, true, true, false, animated),
      };
      // Le même nœud pour les deux : les passes d'ombre gardent un seul pipeline.
      if (this.cardMotion)
        this.volumetric.cards.positionNode = this.volumetric.strands.positionNode = this.cardMotion.node;
    }
    return this.volumetric;
  }
  /** Avant la première compilation : les matériaux volumiques naissent avec leur déplacement. */
  attachCardMotion(motion: CardMotion) {
    this.cardMotion = motion;
    for (const mesh of this.movingMeshes) motion.adopt(mesh);
  }
  /** Cartes et fibres dont une fibre lit l'attache (sommets de carte et poids par section). */
  get cardFibres(): readonly { mesh: THREE.Mesh; data: FibreGeometry; source: THREE.Mesh }[] {
    return this.strands;
  }
  get cardsMoving() {
    return !this.strandsShown && !!this.cardMotion && hasVolumetricHair(this.shading);
  }
  /** Hiérarchies de visée des cartes et fibres, une à la fois : sinon le premier rayon les construit toutes. */
  async preparePicking(pace: () => Promise<void>) {
    for (const picker of this.pickers) {
      picker.prepare();
      await pace();
    }
  }
  /** Avant face-hair-fit : le worker reçoit une copie du profil neutre. Le chargement reste asynchrone. */
  prepareDenseFibres(pace?: () => Promise<void>) {
    if (this.denseJob) return this.denseJob;
    const started = performance.now();
    this.denseJob = buildDenseFibres(fibreSources(this.meshes), this.denseAbort.signal).then(async result => {
      for (const [i, packed] of result.entries()) {
        if (pace) await pace();
        if (this.released) return;
        const data = unpackFibres(packed);
        if (data.count) this.mountFibres(this.meshes[i]!, data, 'full');
        else data.geometry.dispose();
      }
      if (this.released) return;
      this.denseBuildMs = performance.now() - started;
      this.setFibres(this.strandAmount);
    });
    return this.denseJob;
  }
  get fibreCount() {
    if (this.strandsShown) return this.strandHair!.shown;
    return this.strands.reduce(
      (sum, { mesh, data }) =>
        sum + (mesh.visible ? Math.min(data.count, mesh.geometry.drawRange.count / (data.trianglesPerFibre * 3)) : 0),
      0,
    );
  }
  get fibreHairlineCount() {
    return this.strands.reduce((sum, { mesh, data }) => sum + (mesh.visible ? data.hairline : 0), 0);
  }
  get fibreInteriorCount() {
    return this.strands.reduce((sum, { mesh, data }) => sum + (mesh.visible ? data.interior : 0), 0);
  }
  get denseCapacity() {
    return this.strands.reduce((sum, entry) => sum + (entry.mode === 'full' ? entry.data.count : 0), 0);
  }
  get fibreBufferBytes() {
    return this.strands.reduce(
      (sum, { data: { geometry: g, binding } }) =>
        sum +
        binding.indices.byteLength +
        binding.weights.byteLength +
        g.index!.array.byteLength +
        Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, 0) +
        (g.morphAttributes.position ?? []).reduce((n, a) => n + a.array.byteLength, 0),
      0,
    );
  }
  get fibreDetail() {
    return this.detailLevel ?? 1;
  }
  private get fibreBudget() {
    return hasCloseupHair(this.shading) && this.headPixels !== undefined
      ? progressiveFibreBudget(this.headPixels)
      : HAIR_FIBRE_DETAIL.budgets[this.fibreDetail];
  }
  get triangles() {
    if (this.strandsShown) return this.strandHair!.triangles;
    return (
      this.cardTriangles +
      this.strands.reduce(
        (sum, { mesh, data }) =>
          sum + (mesh.visible ? Math.min(data.count * data.trianglesPerFibre, mesh.geometry.drawRange.count / 3) : 0),
        0,
      )
    );
  }
  get fibreMeshes(): readonly THREE.Mesh[] {
    return this.strands.map(({ mesh }) => mesh);
  }
  setFibres(amount?: number, mode: HairFibreMode = this.fibreMode) {
    const stableShadow = hasCloseupHair(this.shading);
    if (stableShadow && (fibreAmount(amount) !== this.strandAmount || mode !== this.fibreMode)) this.shadowRevision++;
    this.strandAmount = fibreAmount(amount);
    this.fibreMode = mode;
    const capacity = this.denseCapacity,
      shown = mode === 'full' && capacity ? 'full' : 'edges';
    const fraction = shown === 'full' ? Math.min(1, this.fibreBudget / capacity) : 1;
    for (const { mesh, data, mode: kind } of this.strands) {
      // Les cheveux de lisière ne dépendent ni du mode ni du détail caméra : peu nombreux, ils restent tous visibles.
      const baby = kind === 'baby';
      const visible =
        hasHairAppearance(this.shading) &&
        this.strandAmount > 0 &&
        (baby ? hasBabyHairs(this.shading) : kind === shown);
      const count = Math.floor(data.count * this.strandAmount * (baby ? 1 : fraction)) * data.trianglesPerFibre * 3;
      if (visible !== mesh.visible || (visible && !stableShadow && count !== mesh.geometry.drawRange.count))
        this.shadowRevision++;
      mesh.visible = visible;
      mesh.geometry.setDrawRange(0, count);
    }
    this.syncStrands();
  }
  /** Coupe sans mèches chargées alors que le rendu choisi les demande. */
  needsStrands(render: HairRender) {
    return this.wantsStrands(render) && !this.strandHair && !this.strandsMissing;
  }
  /** Les coupes dessinées ici ignorent le réglage : elles n'existent qu'en mèches. */
  wantsStrands(render: HairRender) {
    return render === 'strands' || isDrawnHair(this.style) || this.tailored || !!wornHairstyle(this.style);
  }
  /** Charge les mèches de la coupe. Une absence ou un échec garde les cartes. */
  async loadStrands(directory = `${HAIR_DIRECTORY}strands/`) {
    if (this.strandHair || this.strandsMissing) return;
    try {
      const [module, { HairStrandMotion }] = await Promise.all([
          import('./hair-strands'),
          import('./hair-strand-motion'),
        ]),
        worn = wornHairstyle(this.style),
        own = worn
          ? await import('./hair-salon-store').then(store => store.loadHairstyle(worn)).catch(() => null)
          : null,
        set = own ?? (await module.loadStrandSet(this.style, directory));
      if (this.released || this.strandHair) return;
      // Coiffure effacée entre-temps : la coupe livrée revient.
      if (worn && !own) wearHairstyle(this.style, null);
      this.tailored = !!own;
      if (!set) {
        this.strandsMissing = true;
        return;
      }
      const strands = new module.HairStrands(
        set,
        createHairMaterial(this.attribute, this.tangent, true, true, true, true),
        {
          fit: this.faceFit,
          back: isDrawnHair(this.style) || this.tailored,
          closeNape: CLOSE_NAPES.has(this.style),
          onShoulders: ['atelier-lob', 'atelier-shag', 'atelier-wolf-cut', 'atelier-rachel', 'atelier-mullet'].includes(
            this.style,
          ),
          drape:
            this.style === 'atelier-hollywood'
              ? 'waves'
              : ['atelier-long-layers', 'atelier-butterfly', 'atelier-hime'].includes(this.style),
        },
      );
      strands.mesh.visible = false;
      strands.blocking = this.tailored;
      strands.setHairline(this.hairline);
      this.root.add(strands.mesh);
      this.strandHair = strands;
      // 1,7 mm : flexion d'une longueur souple ; les boucles serrées et les attaches en ont moins.
      this.strandMotion = new HairStrandMotion(strands.motion, strands, this, hairMotionAmplitude(this.style) / 0.0017);
      if (this.skullFrame) strands.place(this.skullFrame.matrix, this.skullFrame.surface);
      this.syncStrands();
    } catch {
      this.strandsMissing = true;
    }
  }
  /** Choisit le rendu de la coupe affichée ; vrai si l'image change. */
  useStrands(render: HairRender) {
    const before = this.strandsShown;
    this.strandsWanted = this.wantsStrands(render);
    this.syncStrands();
    return before !== this.strandsShown;
  }
  /** Une coupe qui n'est plus affichée rend la mémoire de ses mèches (environ 35 Mo). */
  releaseStrands() {
    this.strandMotion?.dispose();
    this.strandHair?.dispose();
    this.strandHair = this.strandMotion = null;
    this.depthRevision = -1;
    this.tailored = false;
    this.syncStrands();
  }
  get strandsShown() {
    return this.strandsWanted && !!this.strandHair && hasVolumetricHair(this.shading);
  }
  /** Salon : mèches affichées et ce qui les place sur ce visage ; null tant qu'elles ne sont pas prêtes. */
  get tailoring() {
    const { strandHair: strands, skullFrame: frame, faceFit: fit } = this;
    return strands && frame && this.strandsShown ? { strands, frame, fit } : null;
  }
  /** Salon : `only` pour des mèches retouchées, sinon toute la coupe est refaite. */
  tailor(set: StrandSet, only?: ArrayLike<number>) {
    const strands = this.strandHair;
    if (!strands) return;
    this.tailored = strands.blocking = true;
    strands.enableBackFit();
    if (only) strands.retouch(set, only);
    else {
      // Les attaches suivent l'ancien découpage : elles seront refaites.
      this.strandMotion?.drop();
      strands.adopt(set);
    }
    this.shadowRevision++;
  }
  /** Cartes que les bijoux doivent éviter : aucune quand la coupe est en mèches, qui s'écartent d'elles-mêmes. */
  get contactCards(): readonly THREE.Mesh[] {
    return this.strandsShown ? [] : this.cards;
  }
  /** Mèches autour d'un point du monde, de 0 (libre) à 1 (masse) : elles freinent un bijou qui pend là. */
  cushion(point: THREE.Vector3) {
    if (!this.strandsShown) return 0;
    const { points } = this.strandHair!.set,
      { x, y, z } = this.root.worldToLocal(PROBE_POINT.copy(point));
    let near = 0;
    for (let i = 0; i < points.length; i += 3)
      if ((points[i]! - x) ** 2 + (points[i + 1]! - y) ** 2 + (points[i + 2]! - z) ** 2 < 1.44e-4) near++;
    return Math.min(1, near / 200);
  }
  /** Mèches affichées en bandes au repos (repère de la coupe), pour la mesure du cuir chevelu ; null en cartes. */
  strandRibbons() {
    if (!this.strandsShown) return null;
    const strands = this.strandHair!;
    return { ribbons: strands.ribbons(), hanging: strands.hanging() };
  }
  /** hair-depth-v1 : mesure la profondeur entre les mèches affichées, puis la pose. Faux si elles ont changé entre-temps. */
  async measureDepth() {
    const strands = this.strandsShown ? this.strandHair : null,
      revision = this.fitRevision;
    if (!strands) return true;
    this.depthRevision = revision;
    const depth = await strands.measureDepth();
    if (this.released || this.strandHair !== strands) return false;
    if (this.depthRevision !== revision || this.fitRevision !== revision) return false;
    return strands.setDepth(depth);
  }
  /** Option éteinte : rendu d'avant, toutes les mèches également éclairées. */
  clearDepth() {
    if (this.depthRevision < 0) return false;
    this.depthRevision = -1;
    return this.strandHair?.setDepth(null) ?? false;
  }
  /** Encombrement des mèches affichées (repère de la coupe) : la carte d'ombre doit les contenir en entier. */
  get shadowReach() {
    return this.strandsShown ? this.strandHair!.mesh.geometry.boundingBox : null;
  }
  get strandStats() {
    return this.strandHair && { ...this.strandHair.stats, bytes: this.strandHair.bytes, shown: this.strandHair.shown };
  }
  private syncStrands() {
    const shown = this.strandsShown,
      strands = this.strandHair;
    // Le matériau, pas le maillage : le picking lit encore les cartes invisibles.
    for (const material of [
      this.material,
      this.fibreMaterial,
      this.strandMaterial,
      this.volumetric?.cards,
      this.volumetric?.strands,
    ])
      if (material) material.visible = !shown;
    if (!strands) return;
    if (strands.mesh.visible !== shown) this.shadowRevision++;
    strands.mesh.visible = shown;
    if (shown && strands.show(Math.max(STRAND_COUNTS.least, STRAND_COUNTS.full * this.strandAmount), this.density))
      this.shadowRevision++;
  }
  updateDetail(camera: THREE.PerspectiveCamera, height: number) {
    const previous = this.fibreBudget;
    this.headPixels = hairHeadPixels(this.root, camera, height);
    this.detailLevel = fibreDetailLevel(this.headPixels, this.detailLevel);
    if (previous !== this.fibreBudget) this.setFibres(this.strandAmount);
  }
  /** Échantillon spatial stable dans les ombres seulement ; compensation de la couverture intégrée. */
  get shadowSize() {
    return this.strandsShown ? STRAND_SHADOW.size : undefined;
  }
  beginShadow(full = false) {
    if (this.strandsShown) return this.strandHair!.beginShadow(full);
    const entries = this.strands.filter(entry => entry.mode === 'full' && entry.mesh.visible);
    const stable = hasCloseupHair(this.shading);
    // v5 représente la même chevelure dans l'ombre à tout zoom : le détail caméra n'altère plus sa masse.
    const desired = ({ mesh, data }: Pick<(typeof entries)[number], 'mesh' | 'data'>) =>
      stable
        ? Math.floor(data.count * this.strandAmount)
        : mesh.geometry.drawRange.count / (data.trianglesPerFibre * 3);
    const total = entries.reduce((n, entry) => n + desired(entry), 0);
    if (!total || (!stable && (full || total <= HAIR_FIBRES_V2.shadowSamples))) return { weight: 1, restore() {} };
    const budget = full
      ? total
      : Math.min(total, hasTemporalHair(this.shading) ? HAIR_TEMPORAL.shadowSamples : HAIR_FIBRES_V2.shadowSamples);
    let sampled = 0;
    const saved = entries.map(({ mesh, data }) => {
      const range = { ...mesh.geometry.drawRange },
        count = desired({ mesh, data });
      const take = Math.min(count, Math.max(1, Math.floor((count * budget) / total)));
      mesh.geometry.setDrawRange(range.start, take * data.trianglesPerFibre * 3);
      sampled += take;
      return { geometry: mesh.geometry, range };
    });
    // Le poids d'échantillonnage des fibres denses ne doit pas multiplier l'ombre des cheveux de lisière : on les retire de ces passes.
    const babies = this.strands.filter(entry => entry.mode === 'baby' && entry.mesh.visible).map(entry => entry.mesh);
    babies.forEach(mesh => {
      mesh.visible = false;
    });
    return {
      weight: total / sampled,
      restore() {
        for (const { geometry, range } of saved) geometry.setDrawRange(range.start, range.count);
        babies.forEach(mesh => {
          mesh.visible = true;
        });
      },
    };
  }
  attachPhysics(physics: HairPhysics, tracker?: HairMotionTracker) {
    this.physics = physics;
    if (tracker) this.tracker = tracker;
  }
  /**
   * hair-probe-v1 : sphère de test en coordonnées monde, convertie dans le repère des cartes
   * (MakeupNeutral, mètres) où vivent les mèches guides. `null` la retire.
   */
  setProbe(center: THREE.Vector3 | null, radius = 0) {
    const physics = this.physics;
    if (!center || !(radius > 0)) {
      physics?.setProbe(null);
      this.probe = null;
      if (this.strandMotion) this.strandMotion.probe = null;
      if (this.probeDeform?.restore()) this.shadowRevision++;
      return;
    }
    this.probe = { center: PROBE_CENTER.copy(center), radius };
    if (this.strandMotion) this.strandMotion.probe = this.probe;
    // hair-probe-deform-v1 : chargé à la première sphère, hors du chunk initial.
    this.probeDeformJob ??= import('./hair-probe-deform').then(({ HairProbeDeform }) => {
      if (!this.released) this.probeDeform = new HairProbeDeform();
    });
    if (!physics) return;
    // La racine porte le repère de MakeupNeutral en mètres, celui des mèches guides.
    this.root.updateWorldMatrix(true, false);
    const local = this.root.worldToLocal(PROBE_POINT.copy(center));
    physics.setProbe({ x: local.x, y: local.y, z: local.z, radius: radius / this.rootScale() });
  }
  /** Écarte localement cartes et fibres autour de la sphère, après les flexions de l'image. */
  private deformAroundProbe() {
    const probe = this.probe,
      deform = this.probeDeform;
    if (!probe || !deform || this.strandsShown) return false;
    if (!deform.apply(this.movingMeshes, probe.center, probe.radius)) return false;
    this.shadowRevision++;
    return true;
  }
  private rootScale() {
    const scale = PROBE_SCALE.setFromMatrixScale(this.root.matrixWorld);
    return (Math.abs(scale.x) + Math.abs(scale.y) + Math.abs(scale.z)) / 3 || 1;
  }
  /** Point de départ de la sphère de test (repère des cartes, mètres) converti en monde, avec son rayon. */
  probePlacement(local: readonly [number, number, number], radiusMetres: number) {
    this.root.updateWorldMatrix(true, false);
    const center = this.root.localToWorld(new THREE.Vector3(...local));
    return { center, radius: radiusMetres * this.rootScale() };
  }
  get hasProbe() {
    return this.physics?.hasProbe ?? false;
  }
  get animationTime() {
    return this.motionSeconds;
  }
  get physicsActive() {
    return this.physics?.active ?? false;
  }
  get hasAmbientBreeze() {
    const breeze = this.physics?.breeze ?? 0;
    return Number.isFinite(breeze) && breeze > 0;
  }
  animate(seconds: number) {
    if (seconds === 0) {
      this.resetMotion();
      return;
    }
    if (seconds !== this.motionSeconds) {
      this.shadowRevision++;
      this.motionSeconds = seconds;
    }
    animateHairMotion(this.movingMeshes, seconds);
    this.jewelryContact.apply();
  }
  stepPhysics(
    dt: number,
    headMotion?: HairHeadMotion | null,
    cameraImpulse?: HairCameraImpulse | null,
    seconds?: number,
  ) {
    if (!this.physics) {
      this.animate(seconds ?? this.motionSeconds + dt);
      return true;
    }
    const weights = this.physics.step(dt, headMotion, cameraImpulse),
      motion = this.cardsMoving ? this.cardMotion!.motion : this.strandMotion;
    // Les guides reprennent le mouvement des cartes en une demi-seconde, sans à-coup.
    if (this.cardsMoving && this.cardMotion!.motion.dynamics) this.handover = Math.min(1, this.handover + dt * 2);
    const left = 1 - this.handover,
      moved = applyHairMotionWeights(this.movingMeshes, left < 1 ? weights.map(weight => weight * left) : weights);
    const flowing = motion?.step(dt, headMotion, cameraImpulse, this.physics.breeze) ?? false;
    const nextTime = seconds ?? this.physics.seconds;
    if (moved) {
      this.shadowRevision++;
      this.motionSeconds = nextTime;
    } else if (this.physics.active) {
      this.motionSeconds = nextTime;
    }
    this.jewelryContact.apply();
    const parted = this.deformAroundProbe();
    return moved || parted || flowing || this.physics.active;
  }
  resetMotion() {
    const wasActive = (this.physics?.active ?? false) || this.motionSeconds !== 0;
    this.physics?.reset();
    this.tracker?.suspend();
    const changed = applyHairMotionWeights(this.movingMeshes, ZERO_WEIGHTS);
    this.strandMotion?.reset();
    this.cardMotion?.motion.reset();
    if (wasActive || changed) {
      this.shadowRevision++;
      this.motionSeconds = 0;
    }
    this.jewelryContact.apply();
    return wasActive || changed;
  }
  applyJewelryContact() {
    this.jewelryContact.apply();
    this.strandMotion?.follow();
  }
  get jewelryContactStats() {
    return this.jewelryContact.stats;
  }
  resetJewelryContact() {
    this.jewelryContact.restore();
  }
  setJewelryContact(
    root: THREE.Object3D,
    probes: readonly ContactProbe[],
    skinDistance?: (point: THREE.Vector3) => number,
  ) {
    if (this.released) return;
    this.jewelryContact.restore();
    // Les vraies mèches s'écartent dans leur shader ; leurs cartes cachées n'ont rien à éviter.
    if (this.strandsShown) {
      this.strandMotion?.follow();
      return;
    }
    // Réserver toutes les poses du ressort, sans reconstruire le picking à chaque frame.
    if (probes.length)
      for (let i = 0; i < this.movingMeshes.length; i++) {
        const mesh = this.movingMeshes[i]!,
          matrix = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
        const margin = 0.0031 * matrix.invert().getMaxScaleOnAxis(),
          previous = this.contactMargins.get(mesh) ?? 0;
        if (margin > previous) {
          const g = mesh.geometry;
          g.boundingBox!.expandByScalar(margin - previous);
          g.boundingSphere = g.boundingBox!.getBoundingSphere(new THREE.Sphere());
          this.pickers[i]!.rebuild(margin + (this.skullMargins.get(mesh) ?? 0));
          this.contactMargins.set(mesh, margin);
        }
      }
    this.jewelryContact.solve(root, this.meshes, this.strands, probes, skinDistance);
  }
  advanceJewelryContact(delta: number, speeds: ReadonlyMap<string, number>) {
    this.jewelryContact.advance(delta, speeds);
  }
  /** Initialisation à la matrice de repos de la coupe ; aucune modification des morph targets. */
  bindSkull(root: THREE.Object3D, surface: HairSkullSurface) {
    if (this.skull) return;
    this.jewelryContact.clear();
    this.skull = new HairSkullBinding(root, this.meshes, this.strands, surface);
    this.skullFrame = { matrix: root.matrixWorld.clone().invert().multiply(this.root.matrixWorld), surface };
    this.strandHair?.place(this.skullFrame.matrix, surface);
    for (let i = 0; i < this.movingMeshes.length; i++) {
      const mesh = this.movingMeshes[i]!,
        matrix = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      const margin =
        (HAIR_SKULL_FIT.maximumPush + HAIR_SKULL_FIT.maximumResidual + HAIR_SKULL_FIT.maximumExclusionPush * 2) *
        matrix.invert().getMaxScaleOnAxis();
      this.skullMargins.set(mesh, margin);
      const g = mesh.geometry;
      g.boundingBox!.expandByScalar(margin);
      g.boundingSphere = g.boundingBox!.getBoundingSphere(new THREE.Sphere());
      this.pickers[i]!.rebuild(margin + (this.contactMargins.get(mesh) ?? 0));
    }
  }
  fitSkull() {
    if (!this.skull?.needsUpdate) return false;
    this.jewelryContact.clear();
    this.skull.apply();
    if (this.skullFrame) this.strandHair?.place(this.skullFrame.matrix, this.skullFrame.surface);
    this.fitRevision++;
    this.shadowRevision++;
    return true;
  }
  get skullFitStats() {
    return this.skull?.stats ?? null;
  }
  /** Places the neutral-fitted cards on a preset face (face-hair-fit-v1), once, after the bend targets. */
  fitToFace(fit: FaceHairFit) {
    this.jewelryContact.clear();
    const pushed = applyFaceHairFit(this.root, [...this.meshes, ...this.fibreMeshes], fit);
    this.faceFit = fit;
    for (let i = 0; i < this.pickers.length; i++)
      this.pickers[i]!.rebuild(this.contactMargins.get(this.movingMeshes[i]!) ?? 0);
    this.shadowRevision++;
    return pushed;
  }
  /** Card meshes, at rest positions (after the face fit). */
  get cards(): readonly THREE.Mesh[] {
    return this.meshes;
  }
  /** Coverage atlas (Attribute R) for the deep opacity map. */
  get coverage() {
    return this.attribute;
  }
  setDensity(value: number) {
    this.density = hairAppearance(value).density;
    this.syncStrands();
  }
  /** hairline-recession-v1 : implantation frontale et recul des tempes sur les vraies mèches. */
  setHairline(settings?: Partial<HairlineSettings> | null) {
    const next = normalizeHairlineSettings(settings);
    if (sameHairlineSettings(this.hairline, next)) return false;
    this.hairline = next;
    if (this.strandHair?.setHairline(next)) {
      this.shadowRevision++;
      this.depthRevision = -1;
      return true;
    }
    return false;
  }
  /** Fibre cards shadow through the deep opacity map; the historical cards cast a binary mask into the shadow map. */
  setShading(model: HairShadingModel) {
    if (model === this.shading) return;
    if (hasCloseupHair(this.shading) || hasCloseupHair(model)) this.shadowRevision++;
    this.shading = model;
    this.setFibres(this.strandAmount);
    const fibres = hasVolumetricHair(model)
      ? this.volumetricMaterials
      : { cards: this.fibreMaterial, strands: this.strandMaterial };
    for (const mesh of this.meshes) {
      mesh.material = isFibreModel(model) ? fibres.cards : this.material;
      mesh.castShadow = !isFibreModel(model);
    }
    for (const { mesh } of this.strands) mesh.material = fibres.strands;
    this.syncStrands();
  }
  dispose() {
    this.jewelryContact.clear();
    this.contactMargins.clear();
    this.skull?.dispose();
    this.skullMargins.clear();
    this.released = true;
    this.strandHair?.dispose();
    this.strandMotion?.dispose();
    this.cardMotion?.dispose();
    this.strandHair = this.strandMotion = this.cardMotion = null;
    this.denseAbort.abort();
    this.root.removeFromParent();
    this.root.traverse(object => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    this.attribute.dispose();
    this.tangent.dispose();
    this.material.dispose();
    this.fibreMaterial.dispose();
    this.strandMaterial.dispose();
    this.scalp?.dispose();
    this.volumetric?.cards.dispose();
    this.volumetric?.strands.dispose();
    this.volume?.dispose();
  }
}

export interface HairManifestEntry {
  sourceName: string;
  geometry: string;
  attribute: string;
  tangent: string;
  triangles: number;
  files: Record<string, { bytes: number; sha256: string }>;
}
export interface HairManifest {
  version: number;
  model: string;
  atlasLayout: string;
  textureColorSpace: string;
  uvConvention: string;
  styles: Partial<Record<CardStyle, HairManifestEntry>>;
  thumbnails?: Partial<Record<HairStyleId, { file: string }>>;
}
export async function loadHairManifest(directory = HAIR_DIRECTORY): Promise<HairManifest> {
  // Le catalogue s’enrichit sans renommer ses anciens assets : relire ce petit
  // manifeste évite qu’une nouvelle coupe soit absente après une mise à jour.
  const response = await fetch(directory + 'manifest.json', { cache: 'no-store' });
  if (!response.ok) throw new Error('Les coiffures MetaHuman sont indisponibles.');
  const manifest = (await response.json()) as HairManifest;
  if (
    manifest.version !== 1 ||
    manifest.model !== 'epic-hair-cards-v1' ||
    manifest.atlasLayout !== 'compact' ||
    manifest.textureColorSpace !== 'linear' ||
    manifest.uvConvention !== 'gltf-flipY-false'
  )
    throw new Error('Convention de coiffure incompatible.');
  return manifest;
}

/** R/G de l'atlas Tangent (512² chez Epic), lus une fois pour hair-flow-v1 ; null si le canevas est indisponible. */
function readTangentAtlas(img: HTMLImageElement): HairTangentAtlas | null {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || !img.width) return null;
  context.drawImage(img, 0, 0);
  const pixels = context.getImageData(0, 0, img.width, img.height).data,
    rg = new Uint8Array(img.width * img.height * 2);
  // Le canevas prémultiplie : près des racines (A ≈ 0), R/G sont perdus. Ces texels deviennent neutres et sont ignorés.
  for (let i = 0; i < img.width * img.height; i++) {
    const kept = pixels[i * 4 + 3]! >= 26;
    rg[i * 2] = kept ? pixels[i * 4]! : 128;
    rg[i * 2 + 1] = kept ? pixels[i * 4 + 1]! : 128;
  }
  return { width: img.width, height: img.height, rg };
}

function fetchHairAhead(entry: HairManifestEntry, directory: string) {
  fetchAhead(directory + entry.geometry, entry.files[entry.geometry], 'gzbin');
  fetchAhead(directory + entry.attribute, entry.files[entry.attribute], 'webp');
}
/** One fitted style: GLB, linear atlases and the CPU coverage mask used by picking. */
export async function loadAvatarHair(
  style: CardStyle,
  entry: HairManifestEntry,
  directory = HAIR_DIRECTORY,
  compressed?: AvatarKtx2 | null,
  /** Rend la main entre deux étapes du montage (startup-early-brush-v1). */
  pace?: () => Promise<void>,
): Promise<AvatarHair> {
  if (
    !/^[\w.-]+\.glb$/.test(entry.geometry) ||
    !/^[\w.-]+\.(?:png|webp)$/.test(entry.attribute) ||
    !/^[\w.-]+\.png$/.test(entry.tangent)
  )
    throw new Error('Asset de coiffure incompatible.');
  // Les deux gros fichiers ensemble, et non l'un après l'autre.
  fetchHairAhead(entry, directory);
  const [{ GLTFLoader }, { HairMotionTracker, HairPhysics }, { CardMotion }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('./hair-physics'),
    import('./hair-card-motion'),
  ]);
  const textures: THREE.Texture[] = [];
  let scene: THREE.Object3D | undefined;
  try {
    const packed = await losslessBytes(directory + entry.geometry, entry.files[entry.geometry]);
    scene = (
      packed
        ? await new GLTFLoader().parseAsync(packed, directory)
        : await new GLTFLoader().loadAsync(directory + entry.geometry)
    ).scene;
    const loader = new THREE.TextureLoader();
    for (const file of [entry.attribute, entry.tangent])
      textures.push(
        (await losslessTexture(directory + file, entry.files[file])) ?? (await loader.loadAsync(directory + file)),
      );
    const [attribute, tangent] = textures as [THREE.Texture, THREE.Texture];
    await pace?.();
    const img = attribute.image as HTMLImageElement;
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Lecture du masque de mèches indisponible.');
    context.drawImage(img, 0, 0);
    const pixels = context.getImageData(0, 0, img.width, img.height).data;
    const red = new Uint8Array(img.width * img.height);
    for (let i = 0; i < red.length; i++) red[i] = pixels[i * 4]!;
    const bytes = [entry.geometry, entry.attribute, entry.tangent].reduce(
      (sum, file) => sum + entry.files[file]!.bytes,
      0,
    );
    const gpuAttribute = await compressed?.loadHair(directory, {
      ...entry.files[entry.attribute]!,
      file: entry.attribute,
    });
    if (gpuAttribute) {
      // L’image source fournit le masque CPU exact. Seul le jumeau est envoyé au GPU.
      attribute.dispose();
      textures[0] = gpuAttribute;
    }
    // hair-crown-density-v1 : sous-couche de cartes sous le dessus (carré court), avant flexions et fibres.
    await pace?.();
    densifyHairCrown(scene, style);
    const tangentAtlas = readTangentAtlas(tangent.image as HTMLImageElement);
    await pace?.();
    const hair = new AvatarHair(
      style,
      scene,
      gpuAttribute ?? attribute,
      tangent,
      { width: img.width, height: img.height, red },
      bytes,
      tangentAtlas,
      !!pace,
    );
    if (pace) await hair.assembled(pace);
    hair.attachPhysics(new HairPhysics(style), new HairMotionTracker());
    if (!isDrawnHair(style)) hair.attachCardMotion(new CardMotion(hair));
    try {
      await hair.prepareDenseFibres(pace);
      return hair;
    } catch (error) {
      hair.dispose();
      scene = undefined;
      textures.length = 0;
      throw error;
    }
  } catch (error) {
    textures.forEach(tex => tex.dispose());
    scene?.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry.dispose();
        for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) mat.dispose();
      }
    });
    throw error;
  }
}

/**
 * Styles are loaded on demand and kept in a small LRU cache owned by the avatar.
 * A style resolved after dispose() is released immediately.
 */
export class HairLibrary {
  private cache = new Map<CardStyle, AvatarHair>();
  private loading = new Map<CardStyle, Promise<AvatarHair>>();
  private disposed = false;
  constructor(
    readonly manifest: HairManifest,
    readonly capacity = HAIR_CACHE_STYLES,
    private loadStyle: (
      style: CardStyle,
      entry: HairManifestEntry,
      pace?: () => Promise<void>,
    ) => Promise<AvatarHair> = (style, entry, pace) => loadAvatarHair(style, entry, undefined, undefined, pace),
    /** Preset face the cards are moved onto; null for MakeupNeutral. */
    private fit: FaceHairFit | null = null,
  ) {}
  has(style: HairStyleId) {
    return style === 'none' || !!this.manifest.styles[style];
  }
  /** Télécharge les deux gros fichiers d'une coupe sans la monter : le réseau est libre pendant les shaders du visage. */
  fetchAhead(style: HairStyleId) {
    const entry = style === 'none' ? undefined : this.manifest.styles[style];
    if (entry && !this.cache.has(style as CardStyle)) fetchHairAhead(entry, HAIR_DIRECTORY);
  }
  /** Cached style, marked as most recently used. */
  get(style: CardStyle) {
    const hair = this.cache.get(style);
    if (hair) {
      this.cache.delete(style);
      this.cache.set(style, hair);
    }
    return hair;
  }
  get cached(): CardStyle[] {
    return [...this.cache.keys()];
  }
  get bytes() {
    return [...this.cache.values()].reduce((sum, hair) => sum + hair.bytes, 0);
  }
  load(style: CardStyle, pace?: () => Promise<void>): Promise<AvatarHair> {
    const cached = this.get(style);
    if (cached) return Promise.resolve(cached);
    const pending = this.loading.get(style);
    if (pending) return pending;
    const entry = this.manifest.styles[style];
    if (!entry) return Promise.reject(new Error('Coiffure absente du manifeste.'));
    const job = this.loadStyle(style, entry, pace).then(
      hair => {
        this.loading.delete(style);
        if (this.disposed) {
          hair.dispose();
          throw new Error('Avatar libéré pendant le chargement de la coiffure.');
        }
        if (this.fit) hair.fitToFace(this.fit);
        this.cache.set(style, hair);
        return hair;
      },
      (error: unknown) => {
        this.loading.delete(style);
        throw error;
      },
    );
    this.loading.set(style, job);
    return job;
  }
  /** Releases the least recently used styles beyond the capacity, never `keep`. */
  trim(keep: CardStyle | null) {
    for (const [style, hair] of this.cache) {
      if (this.cache.size <= this.capacity) break;
      if (style !== keep) {
        this.cache.delete(style);
        hair.dispose();
      }
    }
  }
  dispose() {
    this.disposed = true;
    this.cache.forEach(hair => hair.dispose());
    this.cache.clear();
  }
}

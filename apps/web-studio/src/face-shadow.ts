import * as THREE from 'three/webgpu';
import {
  Fn,
  PCFShadowFilter,
  dot,
  float,
  int,
  interleavedGradientNoise,
  ivec2,
  lights,
  mix,
  normalWorldGeometry,
  screenCoordinate,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vogelDiskSample,
} from 'three/tsl';
import { HairNodeMaterial, hairReceiverShadow, headShadowOnHair, keyShadowFilter } from './hair-shading';
import type { FaceShadow } from './studio-lighting';

/**
 * face-shadow-v1 (OP-29) : le visage projette son ombre sur lui-même — sous le nez, sous la lèvre, le menton sur le cou.
 * Jusque-là la carte d'ombre de la lumière principale ne contenait que les bijoux. Option, éteinte par défaut, chargée à
 * la demande ; éteinte, le filtre d'origine est en place et l'image est la même au bit près.
 *
 * Pénombre d'une source étendue (Fernando 2005) : la distance moyenne à ce qui cache la lumière, relevée sur `blockers`
 * lectures, fois le demi-angle de la source. L'ombre est nette au contact et se fond en s'éloignant ; elle suit la taille
 * de la source du préréglage et le réglage Douceur. Chaque lecture est comparée au plan tangent du point éclairé : une
 * surface bombée ne s'ombre jamais elle-même, et aucun décalage ne détache l'ombre du nez.
 *
 * Aucune texture de plus sur la peau : la carte d'ombre déjà liée est lue deux fois. Distances en unités du studio
 * (environ 1,1 cm). Modifier ces constantes exige un nouveau modèle.
 */
export const FACE_SHADOW = {
  model: 'face-shadow-v1',
  blockers: 12,
  taps: 24,
  /** Écart minimal au plan tangent pour compter comme cache. */
  bias: 0.05,
  /** Portée de la recherche : le relief du visage qui peut cacher la lumière, puis rayon de lecture le plus large. */
  reach: 3,
  widest: 1.2,
  /** Ombre au contact, plus fine que deux cases de la carte. */
  sharpest: 0.03,
  /** Sous cet angle, la peau est déjà dans sa propre ombre : la carte n'a plus rien à y ajouter. */
  fade: [0.06, 0.26],
  /** Jamais plus que le début du fondu : une pente bridée plus tôt ferait de la peau rasante son propre cache. */
  slope: 0.06,
  /** Cache plus proche que ces distances : un pli ou le bord d'une paupière, que l'occlusion de contact rend déjà. */
  contact: [0.06, 0.2],
  /** Cils et bord humide : posés sur la peau, ils la dépassent de moins que ce décalage. */
  thin: 0.18,
} as const;
export type FaceShadowModel = 'off' | typeof FACE_SHADOW.model;

const light = {
  right: uniform(new THREE.Vector3(1, 0, 0)),
  up: uniform(new THREE.Vector3(0, 1, 0)),
  toward: uniform(new THREE.Vector3(0, 0, 1)),
  /** Largeur et hauteur couvertes par la carte, et sa profondeur. */
  span: uniform(new THREE.Vector2(32, 32)),
  range: uniform(80),
  spread: uniform(0.2),
};
const THIN = new Set(['eyelashes', 'tearLine']);

type FloatNode = THREE.Node<'float'>;
type FilterInput = {
  depthTexture: THREE.DepthTexture;
  shadowCoord: THREE.Node<'vec3'>;
  shadow: THREE.LightShadow;
  depthLayer: FloatNode;
};
const pcf = PCFShadowFilter as unknown as (inputs: object) => FloatNode;

const faceShadowFilter = Fn((input: FilterInput, builder: THREE.NodeBuilder) => {
  // Champs lus un par un : Three passe un accès indirect, que `...` copierait vide.
  const { depthTexture, shadowCoord, shadow, depthLayer } = input,
    { material } = builder;
  // Les cheveux lisent déjà la tête dans leur propre carte : la peau ajoutée ici les ombrerait deux fois.
  if (material instanceof HairNodeMaterial)
    return headShadowOnHair({ depthTexture, shadowCoord, shadow, depthLayer }, builder);
  const hair = hairReceiverShadow(shadowCoord);
  if (THIN.has(material.userData?.makeupSurface as string))
    return pcf({
      depthTexture,
      shadowCoord: vec3(shadowCoord.xy, shadowCoord.z.sub(float(FACE_SHADOW.thin).div(light.range))),
      shadow,
      depthLayer,
    }).mul(hair);

  const facing = dot(normalWorldGeometry, light.toward).toVar(),
    // Pente du plan tangent, en profondeur de carte par unité de coordonnée ; la carte se lit de haut en bas.
    slope = vec2(dot(normalWorldGeometry, light.right), dot(normalWorldGeometry, light.up).negate())
      .mul(light.span)
      .div(facing.max(FACE_SHADOW.slope).mul(light.range))
      .toVar(),
    bias = float(FACE_SHADOW.bias).div(light.range),
    at = shadowCoord.xy,
    z = shadowCoord.z.sub(bias).toVar(),
    turn = interleavedGradientNoise(screenCoordinate.xy).mul(Math.PI * 2),
    map = texture(depthTexture),
    size = vec2(shadow.mapSize.x, shadow.mapSize.y),
    reach = light.spread.mul(FACE_SHADOW.reach).clamp(0.06, FACE_SHADOW.widest).div(light.span).toVar();

  // La lecture comparée vient d'abord : c'est elle qui choisit l'échantillonneur de la carte pour tout le shader.
  let gap: FloatNode = map.sample(at).compare(z).mul(0) as unknown as FloatNode,
    found: FloatNode = float(0);
  for (let i = 0; i < FACE_SHADOW.blockers; i++) {
    const by = vogelDiskSample(int(i), int(FACE_SHADOW.blockers), turn).mul(reach),
      depth = map.load(ivec2(at.add(by).clamp(0, 0.9999).mul(size))).r,
      behind = z.add(dot(slope, by)).sub(depth),
      hides = behind.greaterThan(0).select(float(1), float(0));
    gap = gap.add(z.sub(depth).max(0).mul(hides)) as unknown as FloatNode;
    found = found.add(hides) as unknown as FloatNode;
  }
  const far = gap.div(found.max(1)).mul(light.range).toVar(),
    radius = far.mul(light.spread).clamp(FACE_SHADOW.sharpest, FACE_SHADOW.widest).div(light.span).toVar();
  let lit: FloatNode = float(0);
  for (let i = 0; i < FACE_SHADOW.taps; i++) {
    const by = vogelDiskSample(int(i), int(FACE_SHADOW.taps), turn).mul(radius);
    lit = lit.add(map.sample(at.add(by)).compare(z.add(dot(slope, by)))) as unknown as FloatNode;
  }
  const shown = smoothstep(FACE_SHADOW.fade[0], FACE_SHADOW.fade[1], facing).mul(
    smoothstep(FACE_SHADOW.contact[0], FACE_SHADOW.contact[1], far),
  );
  return mix(float(1), lit.div(FACE_SHADOW.taps), shown).mul(hair);
});

/**
 * glint-shadow-v1 (OP-32) : à l'ombre du nez ou d'une mèche, une paillette ne renvoie plus la lampe principale ; le
 * décor qu'elle reflète reste. Suit les Ombres du visage : `glintShadow: 'off'` ne sert qu'à comparer.
 */
export const GLINT_SHADOW = { model: 'glint-shadow-v1' } as const;

type LampNode = {
  shadowNode: FloatNode | null;
  setupShadow(builder: THREE.NodeBuilder): void;
};
/**
 * Part de la lampe reçue ici, entre 0 et 1 : le nœud d'ombre que la peau utilise déjà, donc la même carte. Un second
 * nœud ferait une seconde carte, jamais remise à jour après la première. Three garde un nœud par lampe et le rend à
 * toute liste qui la contient ; la liste de la scène ne convient pas, car la passe du halo n'y voit aucune lampe.
 */
const lampShare = (key: THREE.DirectionalLight) => {
  const only = lights([key]) as unknown as { setupLightsNode(builder: object): LampNode[] };
  return Fn((builder: THREE.NodeBuilder) => {
    const [lamp] = only.setupLightsNode({ getDataFromNode: () => ({}), context: { materialLightings: [] } });
    if (!lamp || !key.castShadow) return float(1);
    if (!lamp.shadowNode) lamp.setupShadow(builder);
    return lamp.shadowNode ? float(lamp.shadowNode) : float(1);
  })() as unknown as FloatNode;
};

type Filtered = { filterNode: unknown };
export const faceShadow: FaceShadow = {
  attach(key) {
    (key.shadow as unknown as Filtered).filterNode = faceShadowFilter;
  },
  glints: lampShare,
  detach(key) {
    const shadow = key.shadow as unknown as Filtered;
    if (shadow.filterNode === faceShadowFilter) shadow.filterNode = keyShadowFilter;
  },
  /** Après la mise à jour de la caméra d'ombre, à chaque image présentée. */
  update(key, spread) {
    const camera = key.shadow.camera as THREE.OrthographicCamera;
    camera.matrixWorld.extractBasis(light.right.value, light.up.value, light.toward.value);
    for (const axis of [light.right, light.up, light.toward]) axis.value.normalize();
    light.span.value.set(camera.right - camera.left, camera.top - camera.bottom);
    light.range.value = camera.far - camera.near;
    light.spread.value = Math.max(0.01, Math.min(1.2, spread));
  },
};

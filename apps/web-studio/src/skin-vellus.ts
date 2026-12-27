/**
 * skin-vellus-v1 : duvet du visage en vrais poils (OP-22). skin-shading-v1 n'en montrait qu'un voile lumineux : de près,
 * aucune fibre n'existait. Chaque poil est un ruban tourné vers la caméra, posé sur un triangle de peau : lèvre
 * supérieure, tempes, joues, mâchoire, menton, front. Module chargé seulement quand l'option est active.
 *
 * - Rien n'est ajouté à la peau : ni texture, ni attribut. La surimpression est un enfant du maillage de peau.
 * - Les racines suivent la morphologie (relues quand les positions changent) et les expressions (déplacement de chaque
 *   morph lu à la racine, dans une texture propre à la surimpression).
 * - Un poil plus fin qu'un pixel garde sa couverture réelle. Vu de loin, le duvet s'efface : le voile existant suffit.
 * - Hors look et hors projet ; le pinceau ne le voit pas.
 * Densités, longueurs et teintes sont des choix visuels versionnés, non mesurés.
 */
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  attribute,
  cameraProjectionMatrix,
  cameraWorldMatrix,
  exp,
  float,
  instanceIndex,
  int,
  ivec2,
  mix,
  modelViewMatrix,
  modelWorldMatrixInverse,
  positionGeometry,
  screenSize,
  smoothstep,
  textureLoad,
  transformNormalToView,
  uniform,
  uniformArray,
  varying,
  varyingProperty,
  vec3,
  vec4,
} from 'three/tsl';
import { regionAt, type CanonicalFace } from '../../../packages/face-canonical/src/model';
import type { CanonicalUV } from '../../../packages/domain/src';
import type { BrowMelanin } from './brow-material';
import { HAIR_SHADING, createHairMaterial } from './hair-shading';

export const SKIN_VELLUS = {
  model: 'skin-vellus-v1',
  /** Poils dessinés au plus, à 100 %. */
  most: 14_000,
  segments: 4,
  /** Rayon à la racine, en mètres : un duvet fait 17 à 33 µm de diamètre (jusqu'à ~50 µm sur la moustache). */
  radius: [0.0000085, 0.0000165],
  tip: 0.35,
  /** Largeur minimale à l'écran ; la couverture baisse d'autant. */
  minPixels: 1.2,
  /** Millimètres de peau par pixel : plein en dessous du premier, éteint au-dessus du second. */
  fade: [0.15, 0.3],
  /** Angle avec la peau (tangente) à la racine, part du chemin où le poil se recouche, courbure de côté. */
  lift: [0.22, 0.55],
  settle: 0.62,
  bend: 0.3,
  /** Écart de direction, en radians. */
  spread: 0.42,
  /** Mélanine par rapport aux sourcils : le duvet est plus clair. */
  pigment: 0.5,
  /** Sur une peau foncée, le duvet l'est aussi : mélanine multipliée, entre ces deux clartés de peau (0 à 1). */
  deep: { gain: 6, light: [0.03, 0.11] },
  roughness: 0.42,
} as const;

/** Une zone : poils par cm², longueur (mm), sens de pousse dans le plan canonique (dehors, haut), part de pigment. */
export interface VellusSpot {
  density: number;
  length: [number, number];
  out: number;
  up: number;
  pigment: number;
}
const smooth = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const band = (x: number, a: number, b: number, c: number, d: number) => smooth(x, a, b) * (1 - smooth(x, c, d));

/** Duvet attendu en un point du visage canonique (u, v vers le haut), symétrique. */
export function vellusAt(u: number, v: number): VellusSpot {
  const s = Math.abs(u - 0.5),
    // Bord supérieur du rouge : 0,347 au milieu, 0,305 à la commissure.
    lip = 0.347 - 0.042 * Math.min(1.3, (s / 0.118) ** 2),
    base = 0.398 + 0.02 * smooth(s, 0.05, 0.11);
  const moustache =
      band(v, lip - 0.004, lip + 0.008, base - 0.006, base + 0.012) *
      (1 - smooth(s, 0.125, 0.165)) *
      // Le creux du philtrum est moins fourni que ses côtés.
      (0.6 + 0.4 * smooth(s, 0.012, 0.045)),
    temple = smooth(s, 0.385, 0.455) * band(v, 0.4, 0.47, 0.66, 0.76),
    jaw = smooth(s, 0.12, 0.3) * band(v, 0.05, 0.1, 0.24, 0.36),
    chin = (1 - smooth(s, 0.1, 0.18)) * band(v, 0.05, 0.09, 0.2, 0.245),
    cheek = smooth(s, 0.15, 0.4) * band(v, 0.2, 0.3, 0.5, 0.6),
    hairline = Math.max(smooth(v, 0.8, 0.88), smooth(s, 0.33, 0.42) * smooth(v, 0.66, 0.74)),
    forehead = smooth(v, 0.71, 0.76),
    // Ni nez, ni narines, ni contour de l'œil.
    nose = (1 - smooth(s, 0.1, 0.135)) * band(v, 0.4, 0.41, 0.66, 0.7),
    eye = band(s, 0.05, 0.09, 0.31, 0.35) * band(v, 0.5, 0.53, 0.68, 0.72);
  const parts: [number, VellusSpot][] = [
    [moustache, { density: 340, length: [1.8, 4.0], out: 0.35 + 5 * s, up: -1, pigment: 1.85 }],
    [temple, { density: 95, length: [3.2, 6.5], out: 0.12, up: -1, pigment: 0.9 }],
    [jaw, { density: 60, length: [1.8, 3.8], out: 0.35, up: -1, pigment: 0.55 }],
    [chin, { density: 48, length: [1.2, 2.4], out: 2 * s, up: -1, pigment: 0.6 }],
    [cheek, { density: 42, length: [1.4, 3.2], out: 0.7, up: -1, pigment: 0.45 }],
    [hairline, { density: 65, length: [2, 4.5], out: 0.9, up: 0.5, pigment: 0.8 }],
    [forehead, { density: 18, length: [0.9, 2], out: 0.8, up: 0.55, pigment: 0.45 }],
  ];
  const spot: VellusSpot = { density: 0, length: [0, 0], out: 0, up: 0, pigment: 0 };
  let weight = 0;
  for (const [share, part] of parts) {
    const w = share * part.density;
    spot.density = Math.max(spot.density, w);
    spot.length[0] += w * part.length[0];
    spot.length[1] += w * part.length[1];
    spot.out += w * part.out;
    spot.up += w * part.up;
    spot.pigment += w * part.pigment;
    weight += w;
  }
  if (weight > 0) {
    spot.length = [spot.length[0] / weight, spot.length[1] / weight];
    spot.out /= weight;
    spot.up /= weight;
    spot.pigment /= weight;
  }
  spot.density *= (1 - nose) * (1 - eye);
  return spot;
}

/** Racines tirées une fois par visage : triangle, position dans le triangle, sens et tirages propres au poil. */
export interface VellusRoots {
  count: number;
  corners: Uint32Array;
  weights: Float32Array;
  /** Sens de pousse, exprimé sur deux arêtes du triangle : il suit la peau sans relire les UV. */
  along: Float32Array;
  length: Float32Array;
  pigment: Float32Array;
  seed: Float32Array;
}
/** Tirage déterministe : même visage, mêmes poils. */
function generator(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const GROWS = new Set(['faceSkin', 'rightCheek', 'leftCheek']);

/**
 * `perMetre` : unités locales de la peau pour un mètre. `lidUV` porte l'UV canonique et sa validité ; un triangle partiel
 * ou étiré (intérieur des narines, plis de paupière) n'est jamais semé.
 */
export function sowVellus(
  geometry: THREE.BufferGeometry,
  face: CanonicalFace,
  perMetre: number,
  most: number = SKIN_VELLUS.most,
): VellusRoots {
  const position = geometry.getAttribute('position'),
    canonical = geometry.getAttribute('lidUV'),
    index = geometry.index!,
    random = generator(0x5e11),
    corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const,
    [a, b, c] = corners,
    ab = new THREE.Vector3(),
    ac = new THREE.Vector3(),
    cm = perMetre / 100;
  const hairs: { ids: number[]; weights: number[]; along: number[]; length: number; pigment: number; seed: number }[] =
    [];
  for (let t = 0; t < index.count; t += 3) {
    const ids = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (ids.some(id => canonical.getZ(id) < 0.99999)) continue;
    const uv = ids.map(id => ({ u: canonical.getX(id), v: 1 - canonical.getY(id) })),
      [p, q, r] = uv as [CanonicalUV, CanonicalUV, CanonicalUV],
      u1 = q.u - p.u,
      v1 = q.v - p.v,
      u2 = r.u - p.u,
      v2 = r.v - p.v,
      det = u1 * v2 - u2 * v1;
    if (Math.abs(det) < 1e-9) continue;
    ids.forEach((id, k) => corners[k]!.fromBufferAttribute(position, id));
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    const area = ab.clone().cross(ac).length() / 2 / (cm * cm),
      peak = Math.max(...uv.map(({ u, v }) => vellusAt(u, v).density));
    if (peak <= 0) continue;
    // Trop de peau pour si peu d'UV : pli ou retour, invisible de face.
    if (area / Math.abs(det) > 8000) continue;
    for (let n = Math.floor(area * peak + random()); n > 0; n--) {
      let s = random(),
        w = random();
      if (s + w > 1) [s, w] = [1 - s, 1 - w];
      const u = p.u + u1 * s + u2 * w,
        v = p.v + v1 * s + v2 * w,
        spot = vellusAt(u, v),
        keep = random(),
        turn = (random() + random() - 1) * SKIN_VELLUS.spread,
        size = random(),
        seed = random();
      if (keep * peak >= spot.density) continue;
      const region = regionAt(face, { u, v }, 'p1-regions-v9');
      if (!region || !GROWS.has(region)) continue;
      const out = spot.out * (u < 0.5 ? -1 : 1),
        du = out * Math.cos(turn) - spot.up * Math.sin(turn),
        dv = out * Math.sin(turn) + spot.up * Math.cos(turn);
      hairs.push({
        ids,
        weights: [1 - s - w, s, w],
        along: [(du * v2 - dv * u2) / det, (dv * u1 - du * v1) / det],
        length: ((spot.length[0] + (spot.length[1] - spot.length[0]) * size * size) / 1000) * perMetre,
        pigment: spot.pigment,
        seed,
      });
    }
  }
  // Ordre mêlé : tout préfixe couvre le visage, la quantité ne fait que raccourcir la liste.
  for (let i = hairs.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [hairs[i], hairs[j]] = [hairs[j]!, hairs[i]!];
  }
  const kept = hairs.slice(0, most);
  return {
    count: kept.length,
    corners: Uint32Array.from(kept.flatMap(hair => hair.ids)),
    weights: Float32Array.from(kept.flatMap(hair => hair.weights)),
    along: Float32Array.from(kept.flatMap(hair => hair.along)),
    length: Float32Array.from(kept, hair => hair.length),
    pigment: Float32Array.from(kept, hair => hair.pigment),
    seed: Float32Array.from(kept, hair => hair.seed),
  };
}

/** Pose les racines sur la peau actuelle : point, normale et sens de pousse (dans le plan de la peau). */
export function rootVellus(
  roots: VellusRoots,
  geometry: THREE.BufferGeometry,
  into: { root: Float32Array; normal: Float32Array; tangent: Float32Array },
) {
  const position = geometry.getAttribute('position'),
    normals = geometry.getAttribute('normal'),
    corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const,
    [a, b, c] = corners,
    point = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    way = new THREE.Vector3(),
    part = new THREE.Vector3();
  for (let i = 0; i < roots.count; i++) {
    point.set(0, 0, 0);
    normal.set(0, 0, 0);
    for (let k = 0; k < 3; k++) {
      const id = roots.corners[i * 3 + k]!,
        w = roots.weights[i * 3 + k]!;
      point.addScaledVector(corners[k]!.fromBufferAttribute(position, id), w);
      normal.addScaledVector(part.fromBufferAttribute(normals, id), w);
    }
    normal.normalize();
    way
      .copy(b)
      .sub(a)
      .multiplyScalar(roots.along[i * 2]!)
      .addScaledVector(part.copy(c).sub(a), roots.along[i * 2 + 1]!);
    way.addScaledVector(normal, -way.dot(normal)).normalize();
    point.toArray(into.root, i * 4);
    into.root[i * 4 + 3] = roots.seed[i]!;
    normal.toArray(into.normal, i * 4);
    into.normal[i * 4 + 3] = roots.pigment[i]!;
    way.toArray(into.tangent, i * 4);
    into.tangent[i * 4 + 3] = roots.length[i]!;
  }
}

/** Clarté linéaire moyenne de la couleur de peau ; `null` si l'image n'est pas lisible. */
function skinLightness(skin: THREE.Mesh): number | null {
  try {
    const image = (skin.material as THREE.MeshStandardMaterial).map?.image as CanvasImageSource | undefined,
      canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.drawImage(image!, 0, 0, 8, 8);
    // Le visage occupe le milieu de la planche ; les bords portent le crâne et le remplissage.
    const { data } = context.getImageData(2, 2, 4, 4),
      color = new THREE.Color();
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      color.setRGB(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255, THREE.SRGBColorSpace);
      sum += 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
    }
    return sum / (data.length / 4);
  } catch {
    return null;
  }
}
/** Mélanine du duvet selon la clarté de la peau : 1 sur peau claire, `deep.gain` sur peau très foncée. */
export function vellusDepth(lightness: number | null) {
  const { gain, light } = SKIN_VELLUS.deep;
  return lightness === null ? 1 : gain ** (1 - smooth(lightness, light[0], light[1]));
}

type F = THREE.Node<'float'>;
type V3 = THREE.Node<'vec3'>;
type V4 = THREE.Node<'vec4'>;
const cover = varyingProperty('float', 'vellusCover') as unknown as F,
  tone = varyingProperty('float', 'vellusTone') as unknown as F,
  fibreView = varyingProperty('vec3', 'vellusFibre') as unknown as V3;
/** Largeur de la texture des déplacements, en texels. */
const ROW = 1024;

export class SkinVellus {
  private roots: VellusRoots;
  private mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private material: ReturnType<typeof createHairMaterial>;
  private moves: THREE.DataTexture;
  private channels: number;
  private version = -1;
  private amount = uniform(1);
  private weights: { array: unknown[] };
  private moving = uniform(0);
  /** Clarté de peau lue à la création (preuves). */
  readonly lightness: number | null;
  private arrays: { root: Float32Array; normal: Float32Array; tangent: Float32Array };
  constructor(
    readonly skin: THREE.Mesh,
    face: CanonicalFace,
    perMetre: number,
    pigments: BrowMelanin,
  ) {
    const source = skin.geometry;
    this.lightness = skinLightness(skin);
    this.roots = sowVellus(source, face, perMetre);
    const { count } = this.roots;
    this.arrays = {
      root: new Float32Array(count * 4),
      normal: new Float32Array(count * 4),
      tangent: new Float32Array(count * 4),
    };
    const { geometry, moves, channels } = this.build(source);
    this.moves = moves;
    this.channels = channels;
    const weights = uniformArray<'float'>(new Array(Math.max(1, channels)).fill(0), 'float');
    this.weights = weights as unknown as { array: unknown[] };
    this.material = this.shade(perMetre, pigments, weights as unknown as { element(i: unknown): F });
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = SKIN_VELLUS.model;
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.userData.skipAOPrepass = true;
    this.mesh.raycast = () => {};
    // Lu à chaque rendu, boucle d'image ou non : la pose affichée est toujours celle de la peau.
    this.mesh.onBeforeRender = () => this.follow();
    this.follow();
    skin.add(this.mesh);
  }
  private build(source: THREE.BufferGeometry) {
    const { count, corners, weights } = this.roots,
      { segments } = SKIN_VELLUS,
      geometry = new THREE.InstancedBufferGeometry(),
      strip = new Float32Array((segments + 1) * 6),
      uv = new Float32Array((segments + 1) * 4),
      index: number[] = [];
    for (let i = 0; i <= segments; i++)
      for (let side = 0; side < 2; side++) {
        const v = i * 2 + side;
        strip[v * 3] = i / segments;
        strip[v * 3 + 1] = side ? 1 : -1;
        uv[v * 2] = i / segments;
        uv[v * 2 + 1] = 0.5;
        if (side && i < segments) index.push(v - 1, v, v + 1, v + 1, v, v + 2);
      }
    geometry.setAttribute('position', new THREE.BufferAttribute(strip, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(index);
    geometry.setAttribute('vellusRoot', new THREE.InstancedBufferAttribute(this.arrays.root, 4));
    geometry.setAttribute('vellusNormal', new THREE.InstancedBufferAttribute(this.arrays.normal, 4));
    geometry.setAttribute('vellusWay', new THREE.InstancedBufferAttribute(this.arrays.tangent, 4));
    geometry.instanceCount = count;
    const morphs = source.morphAttributes.position ?? [],
      channels = morphs.length,
      data = new Float32Array(ROW * Math.max(1, Math.ceil((count * channels) / ROW)) * 4);
    morphs.forEach((morph, channel) => {
      for (let i = 0; i < count; i++)
        for (let k = 0; k < 3; k++) {
          const id = corners[i * 3 + k]!,
            w = weights[i * 3 + k]!,
            at = (i * channels + channel) * 4;
          data[at] = data[at]! + morph.getX(id) * w;
          data[at + 1] = data[at + 1]! + morph.getY(id) * w;
          data[at + 2] = data[at + 2]! + morph.getZ(id) * w;
        }
    });
    const moves = new THREE.DataTexture(data, ROW, data.length / 4 / ROW, THREE.RGBAFormat, THREE.FloatType);
    moves.minFilter = moves.magFilter = THREE.NearestFilter;
    moves.needsUpdate = true;
    return { geometry, moves, channels };
  }
  private shade(perMetre: number, pigments: BrowMelanin, weights: { element(i: unknown): F }) {
    const blank = new THREE.Texture(),
      material = createHairMaterial(blank, blank, true, false),
      { radius, tip, minPixels, fade, lift, settle, bend, pigment, roughness } = SKIN_VELLUS,
      root = attribute('vellusRoot', 'vec4') as unknown as V4,
      normal = attribute('vellusNormal', 'vec4') as unknown as V4,
      way = attribute('vellusWay', 'vec4') as unknown as V4,
      projection = cameraProjectionMatrix as unknown as { element(i: number): V4 },
      channels = this.channels;
    material.filterReflections = false;
    material.alphaToCoverage = false;
    material.transparent = true;
    material.depthWrite = false;
    // Ruban toujours face à la caméra : une seule passe, pas l'envers puis l'endroit.
    material.forceSinglePass = true;
    material.positionNode = Fn(() => {
      const along = positionGeometry.x,
        side = positionGeometry.y,
        seed = root.w,
        other = seed.mul(57.31).fract(),
        third = seed.mul(913.7).fract(),
        start = root.xyz.toVar();
      if (channels)
        If(this.moving.greaterThan(0), () => {
          Loop(channels, ({ i }) => {
            const texel = instanceIndex.toInt().mul(channels).add(int(i));
            start.addAssign(textureLoad(this.moves, ivec2(texel.mod(ROW), texel.div(ROW))).xyz.mul(weights.element(i)));
          });
        });
      const across = normal.xyz.cross(way.xyz),
        size = way.w.mul(mix(float(0.8), float(1.15), this.amount)),
        rise = mix(float(lift[0]), float(lift[1]), other),
        curl = third.sub(0.5).mul(2 * bend);
      // Le poil sort de la peau, puis se recouche : hauteur t − settle·t², jamais sous la peau.
      const point = start
          .add(way.xyz.mul(size.mul(along)))
          .add(normal.xyz.mul(size.mul(rise).mul(along.sub(along.mul(along).mul(settle)))))
          .add(across.mul(size.mul(curl).mul(along).mul(along)))
          .toVar(),
        fibre = way.xyz
          .add(normal.xyz.mul(rise.mul(float(1).sub(along.mul(2 * settle)))))
          .add(across.mul(curl.mul(along).mul(2)))
          .normalize();
      const view = modelViewMatrix.mul(vec4(point, 1)).xyz.toVar(),
        axis = modelViewMatrix.mul(vec4(fibre, 0)).xyz.normalize().toVar(),
        scale = modelViewMatrix.mul(vec4(1, 0, 0, 0)).xyz.length(),
        pixel = view.z.negate().mul(2).div(projection.element(1).y.mul(screenSize.y)),
        width = mix(float(radius[0]), float(radius[1]), other)
          .mul(mix(float(1), float(1.55), smoothstep(0.85, 1.6, normal.w)))
          .mul(2 * perMetre)
          .mul(scale)
          .mul(mix(float(1), float(tip), smoothstep(0.35, 1, along)))
          .toVar(),
        drawn = width.max(pixel.mul(minPixels)).toVar(),
        near = float(1).sub(smoothstep(fade[0], fade[1], pixel.div(scale).mul(1000 / perMetre)));
      fibreView.assign(axis);
      cover.assign(width.div(drawn).mul(near));
      tone.assign(normal.w.mul(other.mul(0.5).add(0.75)));
      const offset = axis.cross(view.normalize()).normalize().mul(drawn.mul(0.5)).mul(side);
      return point.add(modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(offset, 0))).xyz);
    })() as unknown as V3;
    material.opacityNode = cover;
    material.fibreNode = fibreView.normalize() as unknown as V3;
    material.normalNode = varying(transformNormalToView(normal.xyz)).normalize() as unknown as V3;
    // Ni ombre propre ni ombre de chevelure : un duvet isolé n'en a pas.
    material.opacityTowardLightNode = float(0);
    const vector = (values: readonly number[]) => vec3(values[0]!, values[1]!, values[2]!),
      sigma = vector(HAIR_SHADING.eumelaninSigma)
        .mul(pigments.eumelanin)
        .add(vector(HAIR_SHADING.pheomelaninSigma).mul(pigments.pheomelanin))
        .mul(tone)
        .mul(pigment * vellusDepth(this.lightness))
        .mul(mix(float(0.7), float(1.35), this.amount)) as unknown as V3,
      f0 = ((1 - HAIR_SHADING.ior) / (1 + HAIR_SHADING.ior)) ** 2,
      forward = exp(sigma.mul(-HAIR_SHADING.meanChord)).mul((1 - f0) ** 2) as unknown as V3;
    material.absorptionNode = sigma;
    material.widthNode = float(roughness);
    material.roughnessNode = null;
    material.roughness = 0.5;
    material.forwardAlbedoNode = forward;
    // Sans le gris d'une masse de cheveux : un poil isolé n'en renvoie pas.
    material.backwardAlbedoNode = forward.mul(forward).mul(HAIR_SHADING.volume.gain) as unknown as V3;
    material.colorNode = material.backwardAlbedoNode;
    material.name = SKIN_VELLUS.model;
    return material;
  }
  /** Morphologie et expression du moment. */
  private follow() {
    const { geometry } = this.skin,
      { version } = geometry.getAttribute('position') as THREE.BufferAttribute;
    if (version !== this.version) {
      this.version = version;
      rootVellus(this.roots, geometry, this.arrays);
      for (const name of ['vellusRoot', 'vellusNormal', 'vellusWay'])
        this.mesh.geometry.getAttribute(name).needsUpdate = true;
    }
    const influences = this.skin.morphTargetInfluences ?? [];
    let moving = 0;
    for (let i = 0; i < this.channels; i++) {
      const weight = influences[i] ?? 0;
      this.weights.array[i] = weight;
      if (weight) moving = 1;
    }
    this.moving.value = moving;
  }
  /** Quantité de 0 à 1 : nombre, longueur et teinte. */
  set(amount: number) {
    this.amount.value = amount;
    this.mesh.geometry.instanceCount = Math.round(this.roots.count * (0.35 + 0.65 * amount));
  }
  show(visible: boolean) {
    this.mesh.visible = visible;
  }
  get count() {
    return this.mesh.geometry.instanceCount;
  }
  get object(): THREE.Object3D {
    return this.mesh;
  }
  /** Peau, visage et géométrie d'origine toujours affichés. */
  fits(skin: THREE.Mesh) {
    return this.skin === skin;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.moves.dispose();
  }
}

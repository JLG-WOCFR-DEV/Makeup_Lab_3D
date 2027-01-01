/**
 * hair-strands-v1 : cheveux dessinés mèche par mèche, en option de rendu (essai). Les mèches viennent des grooms Epic
 * installés (scripts/prepare-epic-strands.mjs), posées sur le crâne de MakeupNeutral ; chaque mèche est un ruban tourné
 * vers la caméra, éclairé par hair-shading-v17. Chargé à la demande : ni look, ni projet, ni démarrage ne le connaissent.
 *
 * Les cartes de la coupe restent en place, invisibles : pinceau, bijoux, volume et physique continuent de les lire. Les
 * mèches suivent le visage et le crâne par les mêmes mesures que les cartes (face-hair-fit-v1, hair-skull-fit-v3). Leur
 * mouvement vient de guides simulés (hair-dynamics-v1), lus par le shader avec les bijoux qui les écartent.
 */
import * as THREE from 'three/webgpu';
import {
  Fn,
  attribute,
  cameraProjectionMatrix,
  cameraWorldMatrix,
  float,
  max,
  mix,
  modelViewMatrix,
  modelWorldMatrixInverse,
  positionLocal,
  screenSize,
  select,
  smoothstep,
  uniform,
  uv,
  varyingProperty,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { HAIR_STRAND_COVERAGE, pixelFootprintNode, unbiasedStrandAlphaNode } from './hair-strand-coverage';
import { HEAD_CENTRE, headPolar, profileSample } from './hair-scalp-geometry';
import { HAIR_LOCKS, lockField } from './hair-locks';
import { ROUNDED, roundStrands } from './hair-strand-curve';
import { HAIR_ROOTS } from './hair-color';
import { HAIR_LAYER, strandTangent } from './hair-shading';
import { HAIR_DRAPE, HAIR_DRAPE_WAVES, bustField, drapeStrands } from './hair-drape';
import type { SkinField } from './hair-salon-skin';
import { HairMotionBuffer } from './hair-strand-motion';
import type { HairRig } from './hair-dynamics';
import { computeHairDepth, type DepthStrands } from './hair-depth-map';
import type { HairSkullSurface } from './hair-skull-fit';
import type { FaceHairFit } from './face-hair-fit';
import {
  HAIRLINE_DEFAULTS,
  evaluateHairlineMask,
  measureHairlineProfile,
  normalizeHairlineSettings,
  sameHairlineSettings,
  type HairlineProfile,
  type HairlineSettings,
} from './hairline-recession';

export const HAIR_STRANDS = {
  model: 'hair-strands-v1',
  /** Mèches affichées à 100 % de fibres, et plancher des niveaux bas : moins de mèches, plus larges, même couverture. */
  full: 20_000,
  least: 5_000,
  /** Échantillon des passes d'ombre profonde ; son poids compense. */
  shadow: 8_000,
  /** Largeur minimale à l'écran. En dessous, une part des mèches s'efface pour garder la même couverture. */
  minPixels: 1.5,
  /** Largeur relative à la racine et à la pointe. */
  root: 0.6,
  tip: 0.35,
  /** Garde au-dessus de la peau, hors racine ; la racine descend sous elle pour sortir du crâne sans jour. */
  clearance: 0.0006,
  rootDepth: 0.0004,
  /** Au-delà de cette profondeur sous l'enveloppe du crâne, un point est derrière l'oreille, pas dans la tête. */
  behind: 0.003,
} as const;

/**
 * hair-back-fit-v1 : les coupes dessinées ici le sont sur le buste de MakeupNeutral ; d'autres dos avancent de plus d'un
 * centimètre dans la queue. Les longueurs tombantes reculent d'un bloc, du haut de la nuque vers les pointes.
 */
export const HAIR_BACK_FIT = {
  model: 'hair-back-fit-v1',
  /** Une mèche est une longueur tombante à partir de cette longueur, en mètres : ni nuque ni tempes. */
  long: 0.2,
  /** Hauteur sous laquelle le dos compte (repère des cartes) ; au-dessus, hair-skull-fit-v3 garde déjà le crâne. */
  below: 1.52,
  /** Le recul part de zéro ici et vaut `lean` en bas. */
  top: 1.64,
  bottom: 1.46,
  /** Garde au-dessus de la peau : le tissu du t-shirt en occupe 7,5 mm. */
  clearance: 0.011,
  maximum: 0.06,
  cell: 0.003,
  /** Mèches courtes de nuque : posées sur la peau du cou, sous le crâne que suit déjà hair-skull-fit-v3. */
  neck: 0.0012,
  neckBehind: 0.02,
  /** Nuques courtes : sur un cou plus fin, la pointe revient à cette distance de la peau ; la racine ne bouge pas. */
  close: 0.008,
} as const;
/**
 * hair-nape-fit-v1 : hair-skull-fit-v3 s'éteint sous l'occiput et hair-back-fit-v1 ne garde que le cou. Entre les deux, une
 * nuque plus pleine que celle du dessin avalait les racines. Les racines disent où était la peau d'origine : l'écart avec
 * celle du visage ouvert, lissé, déplace toute l'épaisseur des cheveux, vers le dehors ou vers le dedans.
 */
export const HAIR_NAPE_FIT = {
  model: 'hair-nape-fit-v1',
  /** Axe vertical d'où l'on mesure la peau (z, repère des cartes), et grille : pas en radians et en mètres. */
  axis: 0.008,
  turn: Math.PI / 36,
  rise: 0.006,
  low: 1.5,
  high: 1.656,
  /** Angle depuis l'arrière : plein, puis nul derrière l'oreille. */
  sides: [1.08, 1.4],
  /** Relais avec le suivi du crâne (angle polaire), puis avec les longueurs libres du bas (hauteur). */
  skull: [1.6, 1.85],
  hem: [1.48, 1.54],
  /** Profondeur d'une racine dessinée, écart ignoré, écart suivi au plus. */
  root: 0.0005,
  slack: 0.0005,
  maximum: 0.012,
  /** Une longueur qui passe loin de la nuque (queue de cheval) ne la suit pas. */
  far: [0.04, 0.08],
  clearance: 0.0004,
} as const;
/** Longueurs qui s'arrêtent aux épaules : sur un buste plus haut, elles se posent dessus au lieu d'y entrer. */
export const HAIR_SHOULDER_FIT = {
  model: 'hair-shoulder-fit-v1',
  /** Garde au-dessus de la peau, tissu du t-shirt compris, comptée le long de la normale. */
  clearance: 0.011,
  /** Une épaule est une peau tournée vers le haut, sous cette hauteur. */
  top: 1.52,
  upward: 0.35,
  /** Relèvement plein sous le premier contact, puis fondu sur cette longueur, en mètres. */
  fade: 0.1,
  maximum: 0.05,
  cell: 0.003,
} as const;

/** Mèches prêtes à dessiner, dans l'ordre d'affichage : tout préfixe couvre la tête. Mètres, repère des cartes. */
export interface StrandSet {
  count: number;
  /** Premier point de chaque mèche, plus une borne finale. */
  starts: Uint32Array;
  points: Float32Array;
  /** Largeur d'une mèche quand toutes sont affichées. */
  width: number;
  /** Largeur relative de chaque mèche, 1 à 255 ; absente : toutes pareilles. */
  widths?: Uint8Array;
}
/** Formats MTS1 et MTS2 de scripts/hair-strands/mts1.mjs : positions 16 bits, en différences ; MTS2 ajoute les largeurs. */
export function parseEpicStrands(buffer: ArrayBuffer): StrandSet {
  const view = new DataView(buffer);
  const magic = buffer.byteLength < 32 ? 0 : view.getUint32(0, true),
    varied = magic === 0x3253544d;
  if (magic !== 0x3153544d && !varied) throw new Error('En-tête MTS1 absent.');
  const count = view.getUint32(4, true),
    total = view.getUint32(8, true),
    at = 32 + (count + (count % 2)) * (varied ? 2 : 1);
  if (buffer.byteLength !== at + total * 6) throw new Error('Fichier de mèches incomplet.');
  const counts = new Uint8Array(buffer, 32, count),
    delta = new Uint16Array(buffer, at, total * 3),
    origin = [12, 16, 20].map(o => view.getFloat32(o, true)),
    step = view.getFloat32(24, true),
    starts = new Uint32Array(count + 1),
    points = new Float32Array(total * 3);
  for (let s = 0; s < count; s++) starts[s + 1] = starts[s]! + counts[s]!;
  if (starts[count] !== total) throw new Error('Nombre de points incohérent.');
  for (let s = 0; s < count; s++) {
    const q = [0, 0, 0];
    for (let i = starts[s]!; i < starts[s + 1]!; i++)
      for (let c = 0; c < 3; c++) {
        q[c] = (q[c]! + delta[i * 3 + c]!) & 65535;
        points[i * 3 + c] = origin[c]! + q[c]! * step;
      }
  }
  const widths = varied ? { widths: new Uint8Array(buffer, 32 + count + (count % 2), count) } : {};
  return { count, starts, points, width: view.getFloat32(28, true), ...widths };
}
interface StrandManifest {
  model: string;
  styles: Record<string, { file: string; bytes: number } | undefined>;
}
/** Mèches locales d'une coupe, ou null quand elle n'en a pas (coupe dérivée ou générée, assets absents). */
export async function loadStrandSet(style: string, directory: string): Promise<StrandSet | null> {
  // Les coupes dessinées ici ont leur propre manifeste : la préparation des mèches Epic réécrit le sien.
  const drawn = style.startsWith('atelier-'),
    listed = await fetch(`${directory}${drawn ? 'atelier' : 'manifest'}.json`, {
      cache: 'no-store',
    });
  // Un serveur d'application peut répondre la page d'accueil pour un fichier absent.
  if (!listed.ok || !listed.headers.get('content-type')?.includes('json')) return null;
  const manifest = (await listed.json()) as StrandManifest,
    entry = manifest.styles[style];
  if (
    manifest.model !== (drawn ? 'atelier-strands-v1' : 'epic-strands-v1') ||
    !entry ||
    !/^[\w.-]+\.bin$/.test(entry.file)
  )
    return null;
  const response = await fetch(directory + entry.file);
  if (!response.ok) return null;
  const set = parseEpicStrands(await response.arrayBuffer());
  return ROUNDED.has(style) ? roundStrands(set) : set;
}

const unit = (x: number) => {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
const smooth = THREE.MathUtils.smoothstep;

/** Longueur parcourue à chaque point. */
export function strandLengths(path: ArrayLike<number>, from = 0, size = path.length / 3) {
  const along = [0];
  for (let i = from + 1; i < from + size; i++)
    along.push(
      along.at(-1)! +
        Math.hypot(
          path[i * 3]! - path[i * 3 - 3]!,
          path[i * 3 + 1]! - path[i * 3 - 2]!,
          path[i * 3 + 2]! - path[i * 3 - 1]!,
        ),
    );
  return along;
}
/** Indices à dessiner pour les `shown` premières mèches. */
export const strandIndices = ({ starts }: StrandSet, shown: number) => (starts[shown]! - shown) * 6;

interface StrandArrays {
  position: Float32Array;
  normal: Int8Array;
  tangent: Int16Array;
  coordinates: Uint16Array;
  lock: Int8Array;
}
/** Écrit les sommets d'une mèche ; la même fonction sert à la construction et aux retouches du salon. */
function strandWriter(
  { starts, points, widths }: StrandSet,
  { position, normal, tangent, coordinates, lock }: StrandArrays,
) {
  const p = new THREE.Vector3(),
    t = new THREE.Vector3(),
    n = new THREE.Vector3(),
    root = new THREE.Vector3(),
    { tone, hue } = HAIR_LOCKS.fieldSize;
  return (s: number) => {
    const from = starts[s]!,
      size = starts[s + 1]! - from,
      along = strandLengths(points, from, size),
      length = along[size - 1]! || 1e-9,
      // Largeur relative dans la valeur de tangente.w, côté du ruban dans son signe.
      wide = Math.round(((widths?.[s] ?? 255) / 255) * 32767);
    root.fromArray(points, from * 3);
    // Multiple de 3 : hair-shading-v14 écarte deux graines sur trois dans la moitié haute (frisottis des fibres).
    const seed = Math.floor(unit(s * 7 + 3) * 21845) * 3;
    // Mèche : racines voisines de moins de 12 mm, comme une carte de hair-locks-v1.
    const cell = [root.x, root.y, root.z].map(v => Math.round(v / 0.012)),
      clump = unit(Math.imul(cell[0]!, 73856093) ^ Math.imul(cell[1]!, 19349663) ^ Math.imul(cell[2]!, 83492791));
    const locks = [
      clump * 2 - 1,
      lockField(root.x / tone, root.y / tone, root.z / tone, 0x51ed),
      lockField(root.x / hue, root.y / hue, root.z / hue, 0x27b3),
    ].map(v => Math.round(v * 127));
    for (let i = 0; i < size; i++) {
      p.fromArray(points, (from + i) * 3);
      t.fromArray(points, (from + Math.min(size - 1, i + 1)) * 3)
        .sub(n.fromArray(points, (from + Math.max(0, i - 1)) * 3))
        .normalize();
      // Vers l'extérieur de la masse : le crâne au-dessus de son centre, l'axe du cou en dessous.
      n.set(p.x - HEAD_CENTRE.x, Math.max(0, p.y - HEAD_CENTRE.y), p.z - HEAD_CENTRE.z);
      n.addScaledVector(t, -n.dot(t)).normalize();
      const distance = Math.round(Math.min(1, along[i]! / HAIR_ROOTS.range) * 254) - 127;
      for (let side = 0; side < 2; side++) {
        const v = (from + i) * 2 + side;
        p.toArray(position, v * 3);
        normal[v * 4] = Math.round(n.x * 127);
        normal[v * 4 + 1] = Math.round(n.y * 127);
        normal[v * 4 + 2] = Math.round(n.z * 127);
        tangent[v * 4] = Math.round(t.x * 32767);
        tangent[v * 4 + 1] = Math.round(t.y * 32767);
        tangent[v * 4 + 2] = Math.round(t.z * 32767);
        tangent[v * 4 + 3] = side ? wide : -wide;
        coordinates[v * 2] = Math.round((along[i]! / length) * 65535);
        coordinates[v * 2 + 1] = seed;
        lock[v * 4] = locks[0]!;
        lock[v * 4 + 1] = locks[1]!;
        lock[v * 4 + 2] = locks[2]!;
        lock[v * 4 + 3] = distance;
      }
    }
  };
}
/** hair-depth-v1 au repos : toute la lumière, sans surplus. */
const openDepth = (vertices: number, out: Uint8Array = new Uint8Array(vertices * 4)) => {
  for (let i = 0; i < out.length; i += 4) out.set([255, 0, 0, 0], i);
  return out;
};
/** Rubans : deux sommets par point, écartés dans le shader. `hairStrand` vaut 1 : une vraie fibre, sans atlas. */
export function buildStrands(set: StrandSet) {
  const { count, starts } = set,
    total = starts[count]!,
    vertices = total * 2;
  const position = new Float32Array(vertices * 3),
    normal = new Int8Array(vertices * 4),
    tangent = new Int16Array(vertices * 4),
    coordinates = new Uint16Array(vertices * 2),
    lock = new Int8Array(vertices * 4),
    strand = new Float32Array(vertices).fill(1),
    index = new Uint32Array((total - count) * 6),
    write = strandWriter(set, {
      position,
      normal,
      tangent,
      coordinates,
      lock,
    });
  for (let s = 0, quad = 0; s < count; s++) {
    write(s);
    for (let i = starts[s]! + 1; i < starts[s + 1]!; i++) {
      const a = (i - 1) * 2,
        q = quad++ * 6;
      index[q] = a;
      index[q + 1] = index[q + 4] = a + 1;
      index[q + 2] = index[q + 3] = a + 2;
      index[q + 5] = a + 3;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  geometry.setAttribute('tangent', new THREE.BufferAttribute(tangent, 4, true));
  geometry.setAttribute('uv', new THREE.BufferAttribute(coordinates, 2, true));
  geometry.setAttribute('hairLock', new THREE.BufferAttribute(lock, 4, true));
  geometry.setAttribute('hairStrand', new THREE.BufferAttribute(strand, 1));
  // Guides de hair-dynamics-v1 : à zéro, la mèche ne bouge pas ; `bindMotion` les remplit.
  geometry.setAttribute('hairGuide', new THREE.BufferAttribute(new Uint8Array(vertices * 4), 4, true));
  // hair-depth-v1 : tout est dégagé tant que la mesure n'est pas faite.
  geometry.setAttribute('hairDepth', new THREE.BufferAttribute(openDepth(vertices), 4, true));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}

/**
 * Bandes pour le calcul du cuir chevelu (hair-scalp-v1) : les cartes du modèle remplacées par les mèches elles-mêmes.
 * Un échantillon plus large garde la même surface ; seuls les points proches du crâne comptent.
 */
export function scalpRibbons({ count, starts, points, width }: StrandSet, limit = 12_000, kept?: Uint8Array | null) {
  const shown = Math.min(limit, count),
    half = (width * count) / shown / 2;
  let segments = 0;
  for (let s = 0; s < shown; s++) if (!kept || kept[s]) segments += starts[s + 1]! - starts[s]! - 1;
  const positions = new Float32Array(segments * 18),
    p = new THREE.Vector3(),
    q = new THREE.Vector3(),
    side = new THREE.Vector3();
  let at = 0;
  for (let s = 0; s < shown; s++) {
    if (kept && !kept[s]) continue;
    for (let i = starts[s]! + 1; i < starts[s + 1]!; i++) {
      p.fromArray(points, (i - 1) * 3);
      q.fromArray(points, i * 3);
      // À plat sur le crâne : la bande couvre la peau qu'elle surplombe.
      side.copy(p).sub(HEAD_CENTRE);
      side.set(
        (q.y - p.y) * side.z - (q.z - p.z) * side.y,
        (q.z - p.z) * side.x - (q.x - p.x) * side.z,
        (q.x - p.x) * side.y - (q.y - p.y) * side.x,
      );
      side.setLength(half);
      for (let corner = 0; corner < 6; corner++) {
        const point = corner < 2 || corner === 4 ? p : q,
          sign = corner === 1 || corner > 3 ? 1 : -1;
        positions[at++] = point.x + side.x * sign;
        positions[at++] = point.y + side.y * sign;
        positions[at++] = point.z + side.z * sign;
      }
    }
  }
  return positions;
}

/** Descente au-delà de la racine à partir de laquelle une mèche pend, en radians autour de la tête. */
const HANGING = 0.2;
/**
 * Pour chaque bande de `scalpRibbons`, 1 si elle pend plus bas que sa racine : une longueur posée sur la joue n'y a pas
 * de racines, et le mouvement découvre cette peau.
 */
export function hangingRibbons({ count, starts, points }: StrandSet, limit = 12_000, kept?: Uint8Array | null) {
  const shown = Math.min(limit, count);
  let segments = 0;
  for (let s = 0; s < shown; s++) if (!kept || kept[s]) segments += starts[s + 1]! - starts[s]! - 1;
  const hanging = new Uint8Array(segments),
    p = new THREE.Vector3();
  let at = 0;
  for (let s = 0; s < shown; s++) {
    if (kept && !kept[s]) continue;
    const root = headPolar(p.fromArray(points, starts[s]! * 3));
    for (let i = starts[s]! + 1; i < starts[s + 1]!; i++)
      hanging[at++] = headPolar(p.fromArray(points, i * 3)) > root + HANGING ? 1 : 0;
  }
  return hanging;
}

export interface StrandUniforms {
  /** Largeur réelle d'une mèche, en mètres. */
  width: { value: number };
}
export const strandMinPixels = uniform(HAIR_STRANDS.minPixels as number);
/** 0 = hair-strands-v1 ; 1 = hair-strand-coverage-v1 (empreinte directionnelle |cx|+|cy| + rampe non biaisée). */
export const strandCoverageMode = uniform(HAIR_STRAND_COVERAGE.defaultMode as number);
/** Largeur de la rampe non biaisée de hair-strand-coverage-v1 (0 < ramp <= 1). */
export const strandCoverageRamp = uniform(HAIR_STRAND_COVERAGE.ramp as number);

const strandCover = varyingProperty('float', 'strandCover') as unknown as THREE.Node<'float'>;

/** Ruban orienté caméra et couverture directionnelle sous le pixel, posés sur un matériau de fibres géométriques. */
export function applyStrandNodes(material: THREE.NodeMaterial, motion: HairMotionBuffer): StrandUniforms {
  const strandWidth = uniform(0.0005);
  const along = uv().x,
    projection = cameraProjectionMatrix as unknown as {
      element(i: number): THREE.Node<'vec4'>;
    },
    tangent = attribute('tangent', 'vec4') as unknown as THREE.Node<'vec4'>;
  // Caméra d'ombre orthographique : largeur réelle, sans élargissement, sinon la masse s'épaissirait dans la carte.
  const perspective = projection.element(2).w.abs().greaterThan(0.5);
  material.positionNode = Fn(() => {
    const position = positionLocal.toVar(),
      fibre = tangent.xyz.toVar();
    motion.displace(position, fibre, along);
    strandTangent.assign(fibre);
    const viewPosition = modelViewMatrix.mul(vec4(position, 1)).xyz.toVar(),
      axis = modelViewMatrix.mul(vec4(fibre, 0)).xyz.normalize(),
      toward = select(perspective, viewPosition, vec3(0, 0, -1)).normalize();
    const side = axis.cross(toward).normalize(),
      scale = modelViewMatrix.mul(vec4(1, 0, 0, 0)).xyz.length();
    const profile = mix(float(HAIR_STRANDS.root), float(1), smoothstep(0, 0.08, along)).mul(
      mix(float(1), float(HAIR_STRANDS.tip), smoothstep(0.55, 1, along)),
    );
    const width = strandWidth.mul(profile).mul(scale).mul(tangent.w.abs()).toVar(),
      depth = viewPosition.z.negate().max(1e-4),
      pixel = depth.mul(2).div(projection.element(1).y.mul(screenSize.y)),
      tScreen = vec2(
        axis.x.mul(depth).add(viewPosition.x.mul(axis.z)),
        axis.y.mul(depth).add(viewPosition.y.mul(axis.z)),
      ),
      tLen = tScreen.length(),
      dirScreen = select(tLen.greaterThan(1e-6), tScreen.div(tLen.max(1e-6)), vec2(0, 1)),
      useCoverageV1 = strandCoverageMode.greaterThan(0.5),
      footprint = pixelFootprintNode(dirScreen).mul(HAIR_STRAND_COVERAGE.minFootprints / HAIR_STRANDS.minPixels),
      least = select(perspective, pixel.mul(strandMinPixels).mul(select(useCoverageV1, footprint, float(1))), float(0)),
      drawn = max(width, least).toVar();
    // Part du ruban minimal réellement couverte : 1 dès que la vraie largeur atteint le plancher.
    strandCover.assign(width.div(drawn.max(1e-9)));
    const offset = side.mul(drawn.mul(0.5)).mul(tangent.w.sign());
    return position.add(modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(offset, 0))).xyz);
  })() as unknown as THREE.Node<'vec3'>;
  // Seuil stable par mèche : ni bruit d'écran ni changement d'une image à l'autre à vue fixe.
  const seed = uv().y.mul(7919.37).fract(),
    threshold = seed.mul(0.9).add(0.05),
    legacyOpacity = select(
      strandCover.greaterThan(0.999),
      float(1),
      strandCover.sub(threshold).div(0.12).add(0.5).clamp(),
    ),
    unbiasedOpacity = select(
      strandCover.greaterThan(0.999),
      float(1),
      unbiasedStrandAlphaNode(
        strandCover,
        seed as unknown as THREE.Node<'float'>,
        strandCoverageRamp as unknown as THREE.Node<'float'>,
      ),
    );
  material.opacityNode = select(
    strandCoverageMode.greaterThan(0.5),
    unbiasedOpacity,
    legacyOpacity,
  ) as unknown as THREE.Node<'float'>;
  material.alphaToCoverage = true;
  return { width: strandWidth } as unknown as StrandUniforms;
}

const backWeight = (y: number) => 1 - THREE.MathUtils.smoothstep(y, HAIR_BACK_FIT.bottom, HAIR_BACK_FIT.top);
type BackWall = (x: number, y: number) => number;
/** Dos et nuque vus de derrière : profondeur de la première peau (repère des mèches), l'infini là où il n'y en a pas. */
function backWall(skin: THREE.BufferGeometry): BackWall {
  const { top, cell } = HAIR_BACK_FIT,
    position = skin.getAttribute('position'),
    index = skin.getIndex()!,
    wall = new Map<number, number>(),
    key = (x: number, y: number) => Math.round(x / cell) * 4096 + Math.round(y / cell),
    corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const,
    [a, b, c] = corners;
  for (let t = 0; t < index.count; t += 3) {
    corners.forEach((v, k) => v.fromBufferAttribute(position, index.getX(t + k)));
    if (Math.min(a.y, b.y, c.y) > top || Math.max(a.z, b.z, c.z) > HEAD_CENTRE.z) continue;
    const steps = Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / (cell * 0.6)) || 1;
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps - i; j++) {
        const u = i / steps,
          v = j / steps,
          w = 1 - u - v,
          k = key(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v);
        wall.set(k, Math.min(wall.get(k) ?? Infinity, a.z * w + b.z * u + c.z * v));
      }
  }
  return (x, y) => wall.get(key(x, y)) ?? Infinity;
}
/** Recule en place les longueurs qui entreraient dans ce dos (peau dans le repère des mèches) ; rend le recul, en mètres. */
export function fitStrandsToBack(set: StrandSet, points: Float32Array, skin: THREE.BufferGeometry, closeNape = false) {
  return leanOnBack(set, points, backWall(skin), closeNape);
}
/** `only` : mèches retouchées, sur le recul `known` déjà choisi pour toute la coupe. */
function leanOnBack(
  { count, starts }: StrandSet,
  points: Float32Array,
  wall: BackWall,
  closeNape: boolean,
  only?: ArrayLike<number>,
  known = 0,
  shoulders: ShoulderTop | null = null,
) {
  const { long: least, below, clearance, maximum, neck, neckBehind, close } = HAIR_BACK_FIT,
    // Posée sur l'épaule, une pointe est devant le trapèze sans être dedans.
    rests = (i: number) => {
      const y = shoulders ? shoulders(points[i]!, points[i + 2]!) : -Infinity;
      return y > -Infinity && points[i + 1]! > y - HAIR_SHOULDER_FIT.cell;
    },
    depth = (i: number, gap: number) =>
      rests(i) ? -Infinity : points[i + 2]! + gap - wall(points[i]!, points[i + 1]!),
    long: number[] = [];
  let lean = known;
  for (let n = 0; n < (only?.length ?? count); n++) {
    const s = only ? only[n]! : n;
    const from = starts[s]! * 3,
      to = starts[s + 1]! * 3;
    if (points[to - 1]! < HEAD_CENTRE.z && strandLengths(points, starts[s]!, (to - from) / 3).at(-1)! > least) {
      long.push(s);
      for (let i = from; i < to; i += 3)
        if (points[i + 1]! < below) lean = Math.max(lean, depth(i, clearance) / backWeight(points[i + 1]!));
    } else {
      // Écart de la pointe au cou, en profondeur ; seules les mèches qui finissent sur la nuque sont ramenées.
      const tip = to - 3,
        far = closeNape && points[tip + 1]! < below + 0.04 && points[tip + 2]! < HEAD_CENTRE.z - neckBehind;
      const pull = far ? Math.max(0, -depth(tip, close)) : 0;
      if (pull > 0 && pull < maximum)
        for (let i = from + 3; i < to; i += 3)
          points[i + 2] = points[i + 2]! + pull * ((i - from) / (to - 3 - from)) ** 2;
      for (let i = from + 3; i < to; i += 3)
        if (points[i + 1]! < below + 0.04 && points[i + 2]! < HEAD_CENTRE.z - neckBehind)
          points[i + 2] = points[i + 2]! - Math.max(0, depth(i, neck));
    }
  }
  lean = Math.min(lean, maximum);
  if (lean)
    for (const s of long)
      for (let i = starts[s]! * 3; i < starts[s + 1]! * 3; i += 3)
        points[i + 2] = points[i + 2]! - lean * backWeight(points[i + 1]!);
  return lean;
}

interface NapeField {
  /** Rayon de la peau du visage et déplacement à suivre, par nœud (hauteur, puis angle depuis l'arrière). */
  skin: Float64Array;
  shift: Float64Array;
}
const NAPE_COLUMNS = 2 * Math.ceil(HAIR_NAPE_FIT.sides[1] / HAIR_NAPE_FIT.turn) + 1,
  NAPE_ROWS = Math.round((HAIR_NAPE_FIT.high - HAIR_NAPE_FIT.low) / HAIR_NAPE_FIT.rise) + 1;
/** Quatre nœuds autour d'un point de la nuque et leurs poids ; faux hors de la grille. */
const napeCell = {
  at: [0, 0, 0, 0],
  weight: [0, 0, 0, 0],
  radius: 0,
  angle: 0,
};
function napeAt(x: number, y: number, z: number) {
  const { axis, turn, rise, low } = HAIR_NAPE_FIT,
    behind = axis - z;
  if (behind <= 0) return false;
  const angle = Math.atan2(x, behind),
    u = angle / turn + (NAPE_COLUMNS - 1) / 2,
    v = Math.max(0, (y - low) / rise),
    i = Math.floor(u),
    j = Math.floor(v);
  if (i < 0 || i >= NAPE_COLUMNS - 1 || j >= NAPE_ROWS - 1) return false;
  const k = j * NAPE_COLUMNS + i,
    fu = u - i,
    fv = v - j;
  napeCell.at = [k, k + 1, k + NAPE_COLUMNS, k + NAPE_COLUMNS + 1];
  napeCell.weight = [(1 - fu) * (1 - fv), fu * (1 - fv), (1 - fu) * fv, fu * fv];
  napeCell.radius = Math.hypot(x, behind);
  napeCell.angle = Math.abs(angle);
  return true;
}
const napeRead = (map: Float64Array) => napeCell.at.reduce((sum, k, i) => sum + map[k]! * napeCell.weight[i]!, 0);
/** Écart entre la nuque du dessin, lue aux racines, et celle du visage ouvert ; null si la coupe n'a aucune racine là. */
function napeField({ count, starts }: StrandSet, points: Float32Array, skin: THREE.BufferGeometry): NapeField | null {
  const { axis, turn, rise, low, high, root, slack, maximum } = HAIR_NAPE_FIT,
    position = skin.getAttribute('position'),
    index = skin.getIndex()!,
    radius = new Float64Array(NAPE_COLUMNS * NAPE_ROWS).fill(Infinity),
    rows: number[][] = Array.from({ length: NAPE_ROWS }, () => []),
    corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const,
    [a, b, c] = corners,
    ray = new THREE.Ray(),
    hit = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    corners.forEach((v, k) => v.fromBufferAttribute(position, index.getX(t + k)));
    const bottom = Math.min(a.y, b.y, c.y),
      top = Math.max(a.y, b.y, c.y);
    if (top < low || bottom > high || Math.min(a.z, b.z, c.z) > axis) continue;
    for (let j = Math.max(0, Math.ceil((bottom - low) / rise)); j < NAPE_ROWS && low + j * rise <= top; j++)
      rows[j]!.push(t);
  }
  // Première peau depuis l'axe : le crâne, jamais le pavillon de l'oreille.
  rows.forEach((list, j) => {
    for (const t of list) {
      corners.forEach((v, k) => v.fromBufferAttribute(position, index.getX(t + k)));
      for (let i = 0; i < NAPE_COLUMNS; i++) {
        const angle = (i - (NAPE_COLUMNS - 1) / 2) * turn;
        ray.origin.set(0, low + j * rise, axis);
        ray.direction.set(Math.sin(angle), 0, -Math.cos(angle));
        if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
        const at = j * NAPE_COLUMNS + i;
        radius[at] = Math.min(radius[at]!, hit.distanceTo(ray.origin));
      }
    }
  });
  // Médiane par nœud : quelques mèches (attache, tempes) ne partent pas de la peau.
  const gaps: number[][] = Array.from(radius, () => []);
  for (let s = 0; s < count; s++) {
    const i = starts[s]! * 3;
    if (points[i + 1]! < low || !napeAt(points[i]!, points[i + 1]!, points[i + 2]!)) continue;
    const gap = napeRead(radius) - napeCell.radius - root;
    if (Number.isFinite(gap)) napeCell.at.forEach((k, n) => napeCell.weight[n]! > 0.1 && gaps[k]!.push(gap));
  }
  if (!gaps.some(list => list.length)) return null;
  // Nœuds sans racine : valeur des voisins, de proche en proche ; puis deux lissages, sans marche entre les nœuds.
  let shift = Float64Array.from(gaps, list => (list.length ? list.sort((a, b) => a - b)[list.length >> 1]! : NaN));
  const around = (k: number) => {
    const i = k % NAPE_COLUMNS,
      near = [k - NAPE_COLUMNS, k + NAPE_COLUMNS];
    if (i) near.push(k - 1);
    if (i < NAPE_COLUMNS - 1) near.push(k + 1);
    return near.map(n => shift[n]!).filter(v => v !== undefined && !Number.isNaN(v));
  };
  const mean = (list: number[]) => list.reduce((total, v) => total + v, 0) / list.length;
  for (let pass = 0; pass < NAPE_COLUMNS + NAPE_ROWS && shift.some(Number.isNaN); pass++)
    shift = shift.map((v, k) => {
      const near = Number.isNaN(v) ? around(k) : [];
      return near.length ? mean(near) : v;
    });
  for (let pass = 0; pass < 2; pass++) shift = shift.map((v, k) => (v + mean(around(k))) / 2);
  return {
    skin: radius,
    shift: shift.map(v => Math.sign(v) * Math.min(maximum, Math.max(0, Math.abs(v) - slack)) || 0),
  };
}
/** Pose en place une coupe sur cette nuque (peau dans le repère des mèches) ; rend le plus grand déplacement, en mètres. */
export function fitStrandsToNape(set: StrandSet, points: Float32Array, skin: THREE.BufferGeometry) {
  const field = napeField(set, points, skin);
  return field ? followNape(set, points, field) : 0;
}
/** Suit la nuque du visage ouvert ; rend le plus grand déplacement, en mètres. */
function followNape({ count, starts }: StrandSet, points: Float32Array, field: NapeField, only?: ArrayLike<number>) {
  const { axis, sides, skull, hem, far, clearance, high } = HAIR_NAPE_FIT,
    ease = THREE.MathUtils.smoothstep;
  let most = 0;
  for (let n = 0; n < (only?.length ?? count); n++) {
    const s = only ? only[n]! : n;
    for (let p = starts[s]!, first = p; p < starts[s + 1]!; p++) {
      const i = p * 3,
        [x, y, z] = [points[i]!, points[i + 1]!, points[i + 2]!];
      if (y < hem[0] || y > high || !napeAt(x, y, z)) continue;
      const up = y - HEAD_CENTRE.y,
        polar = Math.acos(up / Math.hypot(x - HEAD_CENTRE.x, up, z - HEAD_CENTRE.z)),
        weight = ease(polar, ...skull) * ease(y, ...hem) * (1 - ease(napeCell.angle, ...sides));
      if (!weight) continue;
      const { radius } = napeCell,
        skin = napeRead(field.skin),
        gap = radius - skin;
      let move = napeRead(field.shift) * (1 - ease(gap, ...far));
      // Reste d'écart, plus fin que la grille : le point ressort juste au-dessus de la peau.
      if (p > first && gap + move < 0) move = clearance - gap;
      move *= weight;
      if (!Number.isFinite(move) || !move) continue;
      most = Math.max(most, Math.abs(move));
      points[i] = x + (x / radius) * move;
      points[i + 2] = z + ((z - axis) / radius) * move;
    }
  }
  return most;
}

/**
 * hair-nape-clear-v1 : une pointe relevée à la verticale sur une épaule haute entre dans la base du cou. Elle ressort
 * juste au-dessus de la peau, avec la garde et les fondus de hair-nape-fit-v1 ; un point déjà libre ne bouge pas.
 */
function clearNape({ count, starts }: StrandSet, points: Float32Array, { skin }: NapeField, only?: ArrayLike<number>) {
  const { axis, sides, hem, clearance, high } = HAIR_NAPE_FIT,
    ease = THREE.MathUtils.smoothstep;
  for (let n = 0; n < (only?.length ?? count); n++) {
    const s = only ? only[n]! : n;
    for (let i = (starts[s]! + 1) * 3; i < starts[s + 1]! * 3; i += 3) {
      const [x, y, z] = [points[i]!, points[i + 1]!, points[i + 2]!];
      if (y < hem[0] || y > high || !napeAt(x, y, z)) continue;
      const { radius } = napeCell,
        gap = radius - napeRead(skin);
      if (!(gap < 0) || !Number.isFinite(gap)) continue;
      const move = ((clearance - gap) * ease(y, ...hem) * (1 - ease(napeCell.angle, ...sides))) / radius;
      points[i] = x + x * move;
      points[i + 2] = z + (z - axis) * move;
    }
  }
}

type ShoulderTop = (x: number, z: number) => number;
/** Dessus des épaules : hauteur à dégager, tissu compris, sous chaque point ; moins l'infini ailleurs. */
function shoulderTop(skin: THREE.BufferGeometry): ShoulderTop {
  const { clearance, top, upward, cell } = HAIR_SHOULDER_FIT,
    position = skin.getAttribute('position'),
    index = skin.getIndex()!,
    floor = new Map<number, number>(),
    key = (x: number, z: number) => Math.round(x / cell) * 4096 + Math.round(z / cell),
    triangle = new THREE.Triangle(),
    normal = new THREE.Vector3(),
    { a, b, c } = triangle;
  for (let t = 0; t < index.count; t += 3) {
    triangle.setFromAttributeAndIndices(position, index.getX(t), index.getX(t + 1), index.getX(t + 2));
    if (Math.min(a.y, b.y, c.y) > top || triangle.getNormal(normal).y < upward) continue;
    const steps = Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / (cell * 0.6)) || 1,
      gap = clearance / normal.y;
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= steps - i; j++) {
        const u = i / steps,
          v = j / steps,
          w = 1 - u - v,
          k = key(a.x * w + b.x * u + c.x * v, a.z * w + b.z * u + c.z * v);
        floor.set(k, Math.max(floor.get(k) ?? -Infinity, a.y * w + b.y * u + c.y * v + gap));
      }
  }
  return (x, z) => floor.get(key(x, z)) ?? -Infinity;
}
/** Relève en place les pointes qui entreraient dans l'épaule (peau dans le repère des mèches) ; rend le plus grand écart. */
export function fitStrandsToShoulders(set: StrandSet, points: Float32Array, skin: THREE.BufferGeometry) {
  return liftOnShoulders(set, points, shoulderTop(skin));
}
function liftOnShoulders(
  { count, starts }: StrandSet,
  points: Float32Array,
  floor: ShoulderTop,
  only?: ArrayLike<number>,
) {
  const { top, fade, maximum } = HAIR_SHOULDER_FIT;
  let most = 0;
  for (let n = 0; n < (only?.length ?? count); n++) {
    const s = only ? only[n]! : n,
      from = starts[s]! * 3,
      to = starts[s + 1]! * 3;
    let first = -1,
      lift = 0;
    for (let i = from + 3; i < to; i += 3) {
      if (points[i + 1]! > top) continue;
      const need = floor(points[i]!, points[i + 2]!) - points[i + 1]!;
      if (need <= 0) continue;
      if (first < 0) first = i;
      lift = Math.max(lift, need);
    }
    if (first < 0) continue;
    lift = Math.min(lift, maximum);
    most = Math.max(most, lift);
    for (let i = first; i < to; i += 3) points[i + 1] = points[i + 1]! + lift;
    // Au-dessus du contact, la longueur se tasse un peu : ni pli ni marche. Distances mesurées avant de bouger.
    let along = 0,
      [x, y, z] = [points[first]!, points[first + 1]! - lift, points[first + 2]!];
    for (let i = first - 3; i > from; i -= 3) {
      const [px, py, pz] = [points[i]!, points[i + 1]!, points[i + 2]!];
      along += Math.hypot(px - x, py - y, pz - z);
      if (along >= fade) break;
      points[i + 1] = py + lift * (1 - THREE.MathUtils.smoothstep(along, 0, fade));
      [x, y, z] = [px, py, pz];
    }
  }
  return most;
}

/** Où la chevelure est assez dense pour arrêter le pinceau : brins comptés par cases de 6 mm. */
class StrandCover {
  private static readonly cell = 0.006;
  private readonly cells = new Map<number, number>();
  private readonly box = new THREE.Box3();
  constructor({ points, starts, count }: StrandSet) {
    const p = new THREE.Vector3(),
      q = new THREE.Vector3(),
      at = new THREE.Vector3();
    for (let s = 0; s < count; s++) {
      let last = -1;
      for (let i = starts[s]! + 1; i < starts[s + 1]!; i++) {
        p.fromArray(points, (i - 1) * 3);
        q.fromArray(points, i * 3);
        const steps = Math.ceil(p.distanceTo(q) / StrandCover.cell) || 1;
        for (let k = 0; k < steps; k++) {
          const key = this.key(at.lerpVectors(p, q, k / steps));
          if (key === last) continue;
          last = key;
          this.box.expandByPoint(at);
          this.cells.set(key, (this.cells.get(key) ?? 0) + 1);
        }
      }
    }
  }
  private key({ x, y, z }: THREE.Vector3) {
    const { cell } = StrandCover;
    return (Math.round(x / cell) + 512) * 1048576 + (Math.round(y / cell) + 512) * 1024 + Math.round(z / cell) + 512;
  }
  hit(raycaster: THREE.Raycaster, mesh: THREE.Mesh): THREE.Intersection | null {
    const ray = raycaster.ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert()),
      point = new THREE.Vector3(),
      inside = this.box.containsPoint(ray.origin);
    if (!inside && !ray.intersectBox(this.box, point)) return null;
    const start = inside ? 0 : ray.origin.distanceTo(point);
    let seen = 0;
    for (let t = start; t < start + 0.9; t += StrandCover.cell / 1.5) {
      ray.at(t, point);
      seen = seen * 0.6 + (this.cells.get(this.key(point)) ?? 0);
      // Une mèche folle ne protège pas la peau.
      if (seen < 5) continue;
      point.applyMatrix4(mesh.matrixWorld);
      const distance = raycaster.ray.origin.distanceTo(point);
      return distance >= raycaster.near && distance <= raycaster.far ? { distance, point, object: mesh } : null;
    }
    return null;
  }
}

/** Mèches d'une coupe sur le visage ouvert. Libérées avec la coupe, ou dès qu'elle n'est plus affichée. */
export class HairStrands {
  readonly mesh: THREE.Mesh;
  readonly uniforms: StrandUniforms;
  readonly motion = new HairMotionBuffer();
  /** Mèches du salon : elles arrêtent elles-mêmes le pinceau, à la place des cartes de la coupe d'origine. */
  blocking = false;
  private cover: StrandCover | null = null;
  /** Un tampon entier attend d'être envoyé : une retouche partielle ne doit pas le réduire. */
  private whole = true;
  /** Points affichés, adaptés au visage et au crâne : lus par la mesure du cuir chevelu. */
  set: StrandSet;
  shown = 0;
  density = 1;
  readonly stats = {
    buildMs: 0,
    placeMs: 0,
    pushed: 0,
    maximumShift: 0,
    lean: 0,
    lift: 0,
    drape: 0,
    nape: 0,
  };
  private base: Float32Array;
  private back: boolean;
  private restIndex: Uint32Array;
  private hairlineProfile: HairlineProfile | null = null;
  private hairlineMask: Uint8Array | null = null;
  private hairline: HairlineSettings = { ...HAIRLINE_DEFAULTS };
  private wall: BackWall | null = null;
  private nape: NapeField | null = null;
  private shoulders: ShoulderTop | null = null;
  private bust: SkinField | null = null;
  private readonly closeNape: boolean;
  private readonly onShoulders: boolean;
  private readonly drape: boolean | 'waves';
  private readonly fit: FaceHairFit | null;
  private placement: {
    frame: THREE.Matrix4;
    surface: HairSkullSurface;
  } | null = null;
  constructor(
    source: StrandSet,
    readonly material: THREE.NodeMaterial,
    {
      fit = null,
      back = false,
      closeNape = false,
      onShoulders = false,
      drape = false,
    }: {
      fit?: FaceHairFit | null;
      back?: boolean;
      closeNape?: boolean;
      onShoulders?: boolean;
      /** Longueurs lâchées devant et derrière : hair-drape-fit remplace l'épaule et le dos ; v2 pour de grandes ondulations. */
      drape?: boolean | 'waves';
    } = {},
  ) {
    const started = performance.now();
    this.base = source.points;
    this.back = back;
    this.fit = fit;
    this.closeNape = closeNape;
    this.onShoulders = onShoulders;
    this.drape = drape;
    this.uniforms = applyStrandNodes(material, this.motion);
    const geometry = buildStrands(source);
    this.restIndex = (geometry.index!.array as Uint32Array).slice();
    this.fitToFace();
    this.set = { ...source, points: this.base.slice() };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = HAIR_STRANDS.model;
    this.mesh.layers.enable(HAIR_LAYER);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.userData.skipAOPrepass = true;
    // Le pinceau lit les cartes de la coupe, dont la couverture est connue sur CPU.
    this.mesh.raycast = (raycaster, hits) => {
      if (!this.blocking || !this.mesh.visible) return;
      const hit = (this.cover ??= new StrandCover(this.set)).hit(raycaster, this.mesh);
      if (hit) hits.push(hit);
    };
    this.mesh.onBeforeRender = () => {
      this.whole = false;
    };
    this.write();
    this.show(HAIR_STRANDS.full);
    this.stats.buildMs = performance.now() - started;
  }
  /** face-hair-fit-v1 : écart radial entre les deux crânes ; la similitude est déjà portée par la racine de la coupe. */
  private fitToFace(from = 0, to = this.base.length) {
    const { fit } = this;
    if (!fit) return;
    const point = new THREE.Vector3(),
      direction = new THREE.Vector3();
    for (let i = from; i < to; i += 3) {
      point.fromArray(this.base, i);
      direction.subVectors(point, HEAD_CENTRE).normalize();
      point.addScaledVector(direction, profileSample(fit.radialOffsetMetres, point)).toArray(this.base, i);
    }
  }
  /**
   * Suit le crâne vivant par la cage de hair-skull-fit-v3 : mêmes déplacements que les cartes, même conservation du volume.
   * `frame` place le repère de la coupe au repos dans celui de l'avatar. Les enveloppes d'oreilles et de pommettes des
   * cartes ne servent pas ici : une mèche passée derrière l'oreille dans le groom d'origine doit y rester.
   */
  place(frame: THREE.Matrix4, surface: HairSkullSurface) {
    const started = performance.now(),
      fitBack = this.back && !this.wall && !this.bust;
    this.placement = { frame, surface };
    if (fitBack) {
      const skin = surface.neutralSkin.clone().applyMatrix4(frame.clone().invert());
      this.nape = napeField(this.set, this.base, skin);
      if (this.drape) this.bust = bustField(skin.getAttribute('position').array, skin.getIndex()!.array);
      else {
        this.wall = backWall(skin);
        if (this.onShoulders) this.shoulders = shoulderTop(skin);
      }
      this.settle(this.set);
      skin.dispose();
    }
    const { pushed, maximumShift } = this.follow();
    this.write();
    // Couchées sur une autre épaule, les mèches ne reçoivent plus la lumière du dessin d'origine.
    if (fitBack && this.stats.drape > 1e-3) this.relight();
    if (fitBack) this.mesh.geometry.computeBoundingBox();
    Object.assign(this.stats, {
      placeMs: performance.now() - started,
      pushed,
      maximumShift,
    });
  }
  /** Déplacement du crâne vivant, pour toute la coupe ou pour les mèches retouchées. */
  private follow(only?: ArrayLike<number>) {
    const { starts, count, points } = this.set,
      { base } = this,
      { clearance, rootDepth, behind } = HAIR_STRANDS,
      { frame, surface } = this.placement!,
      m = frame.elements,
      inverse = new THREE.Matrix3().setFromMatrix4(frame.clone().invert()).elements,
      { centre, columns, rows, maxPolar, envelope, offsets } = surface.guard(m, inverse, clearance, 0);
    let pushed = 0,
      maximum = 0;
    for (let k = 0; k < (only?.length ?? count); k++) {
      const s = only ? only[k]! : k;
      for (let i = starts[s]!, first = i; i < starts[s + 1]!; i++) {
        const x = base[i * 3]!,
          y = base[i * 3 + 1]!,
          z = base[i * 3 + 2]!,
          dx = m[0]! * x + m[4]! * y + m[8]! * z + m[12]! - centre[0],
          dy = m[1]! * x + m[5]! * y + m[9]! * z + m[13]! - centre[1],
          dz = m[2]! * x + m[6]! * y + m[10]! * z + m[14]! - centre[2],
          radius = Math.hypot(dx, dy, dz),
          polar = Math.acos(Math.max(-1, Math.min(1, dy / radius))),
          fade = 1 - smooth(polar, 1.6, maxPolar);
        let mx = 0,
          my = 0,
          mz = 0;
        if (fade > 0) {
          const u = (((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI)) % 1) * columns,
            v = Math.min(rows - 1e-8, (polar / maxPolar) * rows),
            x0 = Math.floor(u),
            y0 = Math.floor(v),
            fx = u - x0,
            fy = v - y0,
            x1 = (x0 + 1) % columns,
            a = y0 * columns + x0,
            b = y0 * columns + x1,
            c = (y0 + 1) * columns + x0,
            d = (y0 + 1) * columns + x1,
            wa = (1 - fx) * (1 - fy),
            wb = fx * (1 - fy),
            wc = (1 - fx) * fy,
            wd = fx * fy;
          const at = (k: number) =>
            offsets[a * 3 + k]! * wa + offsets[b * 3 + k]! * wb + offsets[c * 3 + k]! * wc + offsets[d * 3 + k]! * wd;
          mx = at(0) * fade;
          my = at(1) * fade;
          mz = at(2) * fade;
          const skull = (mx * dx + my * dy + mz * dz) / radius,
            gap = radius - (envelope[a]! * wa + envelope[b]! * wb + envelope[c]! * wc + envelope[d]! * wd),
            // Contraction radiale atténuée loin du crâne : la chevelure garde son volume.
            follow = skull < 0 ? skull * (1 - 0.65 * smooth(Math.max(0, gap), 0.004, 0.032)) : skull,
            floor = i === first ? -rootDepth : clearance,
            // Un point franchement sous l'enveloppe au repos passe derrière l'oreille : il garde sa profondeur.
            least = gap < floor ? gap + (floor - gap) * smooth(gap, -2 * behind, -behind) : floor,
            push = Math.max(0, least - (gap + follow - skull)) * fade,
            radial = (follow - skull + push) / radius;
          mx += dx * radial;
          my += dy * radial;
          mz += dz * radial;
          if (push > 1e-6) pushed++;
        }
        const shift = Math.hypot(mx, my, mz);
        if (shift > maximum) maximum = shift;
        points[i * 3] = x + inverse[0]! * mx + inverse[3]! * my + inverse[6]! * mz;
        points[i * 3 + 1] = y + inverse[1]! * mx + inverse[4]! * my + inverse[7]! * mz;
        points[i * 3 + 2] = z + inverse[2]! * mx + inverse[5]! * my + inverse[8]! * mz;
      }
    }
    return { pushed, maximumShift: maximum };
  }
  /** Active le recul du dos sur une coupe Epic retouchée au salon, avant `retouch` ou `adopt`. */
  enableBackFit() {
    if (this.back) return;
    this.back = true;
    if (this.placement && !this.wall && !this.bust) {
      const { frame, surface } = this.placement,
        skin = surface.neutralSkin.clone().applyMatrix4(frame.clone().invert());
      this.wall = backWall(skin);
      this.nape = napeField(this.set, this.base, skin);
      skin.dispose();
    }
  }
  /** Pose les longueurs sur le buste ouvert : d'abord sur les épaules, puis contre le dos. */
  private settle(set: StrandSet, only?: ArrayLike<number>) {
    // La nuque d'abord, le buste ensuite : les longueurs posées sur l'épaule ont le dernier mot.
    if (this.nape) {
      const moved = followNape(set, this.base, this.nape, only);
      this.stats.nape = only ? Math.max(this.stats.nape, moved) : moved;
    }
    if (this.bust) {
      const moved = drapeStrands(
        set,
        this.base,
        this.bust,
        only,
        this.drape === 'waves' ? HAIR_DRAPE_WAVES : HAIR_DRAPE,
      );
      this.stats.drape = only ? Math.max(this.stats.drape, moved) : moved;
      return;
    }
    if (this.shoulders) {
      const lift = liftOnShoulders(set, this.base, this.shoulders, only);
      this.stats.lift = only ? Math.max(this.stats.lift, lift) : lift;
    }
    if (!this.wall) return;
    if (only) {
      const lean = leanOnBack(set, this.base, this.wall, this.closeNape, only, this.stats.lean, this.shoulders);
      this.stats.lean = Math.max(this.stats.lean, lean);
    } else this.stats.lean = leanOnBack(set, this.base, this.wall, this.closeNape, undefined, 0, this.shoulders);
    if (this.shoulders && this.nape) clearNape(set, this.base, this.nape, only);
  }
  /** Salon : la même coupe avec d'autres points (repère neutre) ; tous les tampons sont refaits. */
  adopt(source: StrandSet) {
    this.cover = null;
    this.base = source.points.slice();
    this.fitToFace();
    this.settle(source);
    this.set = {
      ...source,
      starts: source.starts.slice(),
      points: this.base.slice(),
    };
    if (this.placement) this.follow();
    const old = this.mesh.geometry,
      density = this.density,
      shown = this.shown;
    this.mesh.geometry = buildStrands(this.bust ? { ...source, points: this.base } : source);
    // Même découpage : la profondeur d'avant reste affichée jusqu'à la nouvelle mesure, sans éclair.
    const depth = old.getAttribute('hairDepth').array as Uint8Array,
      next = this.mesh.geometry.getAttribute('hairDepth').array as Uint8Array;
    if (depth.length === next.length) next.set(depth);
    this.restIndex = (this.mesh.geometry.index!.array as Uint32Array).slice();
    this.hairlineProfile = null;
    this.hairlineMask = null;
    this.write();
    this.mesh.geometry.computeBoundingBox();
    old.dispose();
    this.applyHairline();
    this.show(shown, density);
  }
  /** hairline-recession-v1 : applique implantation frontale, recul des tempes et densité globale en < 1 ms. */
  setHairline(settings?: Partial<HairlineSettings> | null) {
    const next = normalizeHairlineSettings(settings);
    if (sameHairlineSettings(this.hairline, next)) return false;
    this.hairline = next;
    this.applyHairline();
    return true;
  }
  private applyHairline() {
    const index = this.mesh.geometry.index;
    if (!index) return;
    const out = index.array as Uint32Array,
      mask = evaluateHairlineMask((this.hairlineProfile ??= measureHairlineProfile(this.set)), this.hairline);
    this.hairlineMask = mask;
    out.set(this.restIndex);
    if (mask) {
      const { starts, count } = this.set;
      for (let s = 0; s < count; s++) {
        if (mask[s]) continue;
        const from = (starts[s]! - s) * 6,
          to = (starts[s + 1]! - s - 1) * 6;
        out.fill(0, from, to);
      }
    }
    index.needsUpdate = true;
  }
  /** Salon : mèches déplacées, coupées ou rallongées sans changer leur nombre de points. */
  retouch(source: StrandSet, strands: ArrayLike<number>) {
    this.cover = null;
    const { base, set } = this,
      { starts } = set,
      { attributes } = this.mesh.geometry,
      array = <T>(name: string) => (attributes[name] as THREE.BufferAttribute).array as T,
      position = array<Float32Array>('position'),
      write = strandWriter(this.bust ? { ...source, points: base } : source, {
        position,
        normal: array('normal'),
        tangent: array('tangent'),
        coordinates: array('uv'),
        lock: array('hairLock'),
      });
    for (let k = 0; k < strands.length; k++) {
      const from = starts[strands[k]!]! * 3,
        to = starts[strands[k]! + 1]! * 3;
      base.set(source.points.subarray(from, to), from);
      this.fitToFace(from, to);
    }
    this.settle(set, strands);
    if (this.placement) this.follow(strands);
    for (let k = 0; k < strands.length; k++) {
      const s = strands[k]!,
        from = starts[s]!,
        to = starts[s + 1]!;
      if (!this.placement) set.points.set(base.subarray(from * 3, to * 3), from * 3);
      write(s);
      for (let i = from; i < to; i++)
        for (let c = 0; c < 3; c++) position[i * 6 + c] = position[i * 6 + 3 + c] = set.points[i * 3 + c]!;
    }
    // Quelques centaines de mèches éparses : des envois partiels ; au-delà, le tampon entier coûte moins.
    this.whole ||= strands.length >= 1_500;
    for (const name of ['position', 'normal', 'tangent', 'hairLock']) {
      const attribute = attributes[name] as THREE.BufferAttribute;
      if (this.whole) attribute.clearUpdateRanges();
      else
        for (let k = 0; k < strands.length; k++) {
          const from = starts[strands[k]!]! * 2;
          attribute.addUpdateRange(
            from * attribute.itemSize,
            (starts[strands[k]! + 1]! * 2 - from) * attribute.itemSize,
          );
        }
      attribute.needsUpdate = true;
    }
  }
  /** Tangentes et normales refaites depuis la pose au repos sur ce buste. */
  private relight() {
    const { attributes } = this.mesh.geometry,
      array = <T>(name: string) => (attributes[name] as THREE.BufferAttribute).array as T,
      write = strandWriter(
        { ...this.set, points: this.base },
        {
          position: new Float32Array(this.base.length * 2),
          normal: array('normal'),
          tangent: array('tangent'),
          coordinates: array('uv'),
          lock: array('hairLock'),
        },
      );
    for (let s = 0; s < this.set.count; s++) write(s);
    for (const name of ['normal', 'tangent', 'uv', 'hairLock']) attributes[name]!.needsUpdate = true;
  }
  private write() {
    const attribute = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute,
      out = attribute.array as Float32Array,
      { points } = this.set;
    for (let i = 0, o = 0; i < points.length; i += 3, o += 6) {
      out[o] = out[o + 3] = points[i]!;
      out[o + 1] = out[o + 4] = points[i + 1]!;
      out[o + 2] = out[o + 5] = points[i + 2]!;
    }
    this.whole = true;
    this.cover = null;
    attribute.clearUpdateRanges();
    attribute.needsUpdate = true;
  }
  /** Affiche les `count` premières mèches, élargies pour garder la même couverture ; `density` agit sur la largeur. */
  show(count: number, density = this.density) {
    const shown = Math.max(1, Math.min(this.set.count, Math.round(count))),
      width = (this.set.width * this.set.count * density) / shown,
      changed = shown !== this.shown || width !== this.uniforms.width.value;
    this.shown = shown;
    this.density = density;
    this.mesh.geometry.setDrawRange(0, strandIndices(this.set, shown));
    this.uniforms.width.value = width;
    return changed;
  }
  /** Mèches affichées, copiées pour la mesure de hair-depth-v1. */
  private depthInput(): DepthStrands {
    const { points, starts, count, width, widths } = this.set,
      kept = this.hairlineMask;
    return {
      count,
      width,
      points: points.slice(),
      starts: starts.slice(),
      ...(widths ? { widths: widths.slice() } : {}),
      kept: kept ? kept.slice() : null,
    };
  }
  /** hair-depth-v1 des mèches affichées, mesurée hors du fil de rendu. */
  measureDepth(): Promise<Uint8Array> {
    const input = this.depthInput();
    if (typeof Worker === 'undefined') return Promise.resolve(computeHairDepth(input));
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./hair-depth-worker.ts', import.meta.url), { type: 'module' }),
        timer = setTimeout(() => fail('La mesure de la profondeur des cheveux a dépassé dix secondes.'), 10_000),
        finish = () => {
          clearTimeout(timer);
          worker.terminate();
        },
        fail = (message: string) => {
          finish();
          reject(new Error(message));
        };
      worker.onmessage = ({ data }: MessageEvent<{ depth?: Uint8Array<ArrayBuffer>; error?: string }>) => {
        if (!data.depth) return fail(data.error ?? 'Mesure de la profondeur des cheveux impossible.');
        finish();
        resolve(data.depth);
      };
      worker.onerror = () => fail('La mesure de la profondeur des cheveux est indisponible.');
      worker.postMessage(input, [input.points.buffer, input.starts.buffer]);
    });
  }
  /** Pose la profondeur mesurée, deux octets par point ; `null` rend le rendu d'avant, tout dégagé. */
  setDepth(depth: Uint8Array | null) {
    const attribute = this.mesh.geometry.getAttribute('hairDepth') as THREE.BufferAttribute,
      out = attribute.array as Uint8Array;
    if (depth && depth.length * 4 !== out.length) return false;
    if (depth)
      for (let i = 0, o = 0; i < depth.length; i += 2, o += 8) {
        out[o] = out[o + 4] = depth[i]!;
        out[o + 1] = out[o + 5] = depth[i + 1]!;
      }
    else openDepth(out.length / 4, out);
    attribute.needsUpdate = true;
    return true;
  }
  /** Mèches affichées, copiées pour le calcul des guides. */
  chains() {
    const { points, starts, count } = this.set;
    return { points: points.slice(), starts: starts.slice(), count };
  }
  /** Attache chaque point à ses deux guides (hair-dynamics-v1). */
  bind({ bind }: HairRig) {
    const attribute = this.mesh.geometry.getAttribute('hairGuide') as THREE.BufferAttribute,
      out = attribute.array as Uint8Array;
    if (out.length !== bind.length * 2) return;
    for (let i = 0; i < bind.length; i += 4)
      for (let o = i * 2; o < i * 2 + 8; o += 4) {
        out[o] = bind[i]! & 255;
        out[o + 1] = bind[i]! >> 8;
        out[o + 2] = bind[i + 1]! >> 8;
        out[o + 3] = bind[i + 2]! >> 8;
      }
    attribute.needsUpdate = true;
  }
  get triangles() {
    return strandIndices(this.set, this.shown) / 3;
  }
  get bytes() {
    const { geometry } = this.mesh;
    return Object.values(geometry.attributes).reduce(
      (sum, a) => sum + a.array.byteLength,
      geometry.index!.array.byteLength + this.set.points.byteLength + this.base.byteLength,
    );
  }
  ribbons() {
    return scalpRibbons(this.set, 12_000, this.hairlineMask);
  }
  hanging() {
    return hangingRibbons(this.set, 12_000, this.hairlineMask);
  }
  /** Passes d'ombre profonde : un préfixe réparti, dont le poids rend l'opacité de toute la chevelure. */
  beginShadow(full = false) {
    const sampled = full ? this.shown : Math.min(this.shown, HAIR_STRANDS.shadow),
      { geometry } = this.mesh;
    geometry.setDrawRange(0, strandIndices(this.set, sampled));
    return {
      weight: this.shown / sampled,
      restore: () => geometry.setDrawRange(0, strandIndices(this.set, this.shown)),
    };
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.motion.dispose();
  }
}

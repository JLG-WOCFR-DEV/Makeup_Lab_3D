/**
 * ear-light-v1 (OP-35) : à contre-jour, l'oreille laisse passer la lumière selon son épaisseur. Réglage de rendu, hors
 * look et hors projet, éteint par défaut et chargé à la demande.
 * - skin-translucency-v2 devine la finesse par la courbure : seules les arêtes s'allument, et une partie fine mais plate
 *   reste éteinte. Ici l'épaisseur est mesurée une fois sur le maillage : le diamètre de la plus grande boule qui touche
 *   la peau en ce point sans en sortir (Hildebrand et Rüegsegger 1997, « local thickness »).
 * - Le rouge traverse quelques millimètres, le vert et le bleu bien moins : un lobe épais est plus sombre et plus rouge.
 *   À l'épaisseur de référence, la lumière est exactement celle de SKIN_SHADING.
 * - Une grande zone claire ne doit pas s'allumer à travers le crâne ni sous une mèche : la tête est un ellipsoïde ajusté
 *   au visage, les cheveux et les bijoux sont lus dans l'ombre déjà calculée pour la peau.
 * Hors des oreilles, et là où la mesure n'est pas sûre, le calcul d'origine reste. Constantes : choix visuels, dans
 * l'ordre des profondeurs publiées (rouge 1 à 3 mm, vert quelques dixièmes). Les modifier exige un nouveau modèle.
 */
import * as THREE from 'three/webgpu';
import {
  cameraWorldMatrix,
  lightShadowMatrix,
  mix,
  normalWorld,
  positionWorld,
  reference,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { hairReceiverShadow, keyShadowFilter } from './hair-shading';
import type { SkinNodeMaterial, SkinThrough } from './skin-shading';
import { weldSkin } from './skin-translucency';

export const EAR_LIGHT = {
  model: 'ear-light-v1',
  /** Épaisseur, en mm, qui laisse passer autant de lumière que le bord d'oreille d'origine, puis la plus fine comptée. */
  reference: 2.5,
  least: 2,
  /** Longueur d'absorption par canal, en mm. */
  length: [2.6, 0.9, 0.6],
  /** Au-delà, on entre dans l'attache de l'oreille : la mesure laisse la place au calcul d'origine. */
  trust: [10, 14],
  /** Deux points dont les normales se ressemblent plus que cela sont sur la même face. */
  sameSide: 0.5,
  /** Crâne : passage de l'ombre à la lumière, en rayons de l'ellipsoïde. */
  skull: [0.9, 1.04],
} as const;

/** UV0 du bas des deux lobes, communs aux neuf visages. */
const LOBES = [
  [0.835399121, 0.5285822299],
  [0.165273568, 0.5285822299],
] as const;
/** Boîte autour du lobe qui contient l'oreille et la peau voisine, en mm : vers l'intérieur, en hauteur, en profondeur. */
const AROUND = { inward: 22, down: 25, up: 80, back: 55, front: 20 } as const;

/** Abords des deux oreilles, coutures UV soudées, en millimètres dans le repère du visage au repos. */
export interface EarSkin {
  points: Float64Array;
  normals: Float64Array;
  neighbors: readonly ReadonlySet<number>[];
  /** Point le plus proche du bas de chaque lobe, gauche puis droite. */
  lobes: number[];
  /** Point soudé de chaque sommet de la peau ; -1 loin des oreilles. */
  groups: Int32Array;
}
export function earSkin(geometry: THREE.BufferGeometry, millimetres: THREE.Matrix4): EarSkin {
  const position = geometry.getAttribute('position'),
    normal = geometry.getAttribute('normal'),
    uv0 = geometry.getAttribute('uv'),
    { count } = position,
    at = new Float64Array(count * 3),
    point = new THREE.Vector3(),
    nearest = LOBES.map(() => ({ vertex: 0, gap: Infinity }));
  for (let i = 0; i < count; i++) {
    point
      .fromBufferAttribute(position, i)
      .applyMatrix4(millimetres)
      .toArray(at, i * 3);
    LOBES.forEach(([u, v], k) => {
      const gap = (uv0.getX(i) - u) ** 2 + (uv0.getY(i) - v) ** 2;
      if (gap < nearest[k]!.gap) nearest[k] = { vertex: i, gap };
    });
  }
  // La soudure ne porte que sur ces abords : un dixième de la peau.
  const kept: number[] = [],
    rank = new Int32Array(count).fill(-1);
  for (let i = 0; i < count; i++)
    for (const { vertex } of nearest) {
      const [lx, ly, lz] = [at[vertex * 3]!, at[vertex * 3 + 1]!, at[vertex * 3 + 2]!],
        y = at[i * 3 + 1]! - ly,
        z = at[i * 3 + 2]! - lz;
      if ((at[i * 3]! - lx) * Math.sign(lx) < -AROUND.inward || y < -AROUND.down || y > AROUND.up) continue;
      if (z < -AROUND.back || z > AROUND.front) continue;
      rank[i] = kept.length;
      kept.push(i);
      break;
    }
  const part = new THREE.BufferGeometry(),
    pick = (from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) =>
      new THREE.Float32BufferAttribute(
        kept.flatMap(i => [from.getX(i), from.getY(i), from.getZ(i)]),
        3,
      ),
    faces: number[] = [],
    { index } = geometry;
  for (let i = 0, end = index?.count ?? count; i < end; i += 3) {
    const face = [0, 1, 2].map(k => rank[index ? index.getX(i + k) : i + k]!);
    if (face.every(v => v >= 0)) faces.push(...face);
  }
  part.setAttribute('position', pick(position));
  part.setAttribute('normal', pick(normal));
  part.setIndex(faces);
  const { points, directions, neighbors, groups } = weldSkin(part, millimetres),
    flat = (list: THREE.Vector3[]) => Float64Array.from(list.flatMap(v => [v.x, v.y, v.z]));
  return {
    points: flat(points),
    normals: flat(directions),
    neighbors,
    lobes: nearest.map(({ vertex }) => groups[rank[vertex]!]!),
    groups: Int32Array.from(rank, r => (r < 0 ? -1 : groups[r]!)),
  };
}

/** Lumière transmise par `mm` d'épaisseur, par canal, relative à l'épaisseur de référence. */
export const passedThrough = (mm: number) =>
  EAR_LIGHT.length.map(l => Math.exp((EAR_LIGHT.reference - Math.max(mm, EAR_LIGHT.least)) / l));

/**
 * Épaisseur locale, en mm, aux points `at` : diamètre de la plus grande boule tangente à la peau en ce point et qui ne
 * contient aucun autre point de `at`. Les voisins de la même face sont ignorés : ils ne diraient que la courbure.
 */
export function localThickness({ points, normals }: Pick<EarSkin, 'points' | 'normals'>, at: ArrayLike<number>) {
  const n = at.length,
    p = new Float64Array(n * 6),
    out = new Float32Array(n);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) {
      p[i * 6 + c] = points[at[i]! * 3 + c]!;
      p[i * 6 + 3 + c] = normals[at[i]! * 3 + c]!;
    }
  for (let a = 0; a < p.length; a += 6) {
    const x = p[a]!,
      y = p[a + 1]!,
      z = p[a + 2]!,
      nx = p[a + 3]!,
      ny = p[a + 4]!,
      nz = p[a + 5]!;
    let least = Infinity;
    for (let b = 0; b < p.length; b += 6) {
      const dx = x - p[b]!,
        dy = y - p[b + 1]!,
        dz = z - p[b + 2]!,
        inside = dx * nx + dy * ny + dz * nz;
      if (inside <= 1e-6 || nx * p[b + 3]! + ny * p[b + 4]! + nz * p[b + 5]! > EAR_LIGHT.sameSide) continue;
      least = Math.min(least, (dx * dx + dy * dy + dz * dz) / inside);
    }
    out[a / 6] = least;
  }
  return out;
}

export interface EarThickness {
  /** Par point soudé : épaisseur en mm et confiance de 0 (calcul d'origine) à 1. */
  thickness: Float32Array;
  trust: Float32Array;
  /** Points de chaque oreille, gauche puis droite. */
  ears: number[][];
}
/** Mesure les deux oreilles. */
export function measureEars(skin: EarSkin): EarThickness {
  const { points, neighbors, lobes } = skin,
    count = points.length / 3,
    thickness = new Float32Array(count),
    trust = new Float32Array(count),
    ears: number[][] = [];
  for (const lobe of lobes) {
    const [lx, ly, lz] = [points[lobe * 3]!, points[lobe * 3 + 1]!, points[lobe * 3 + 2]!],
      near: number[] = [];
    for (let i = 0; i < count; i++) if (points[i * 3]! * lx > 0) near.push(i);
    const measured = new Map<number, number>(),
      values = localThickness(skin, near);
    near.forEach((i, k) => measured.set(i, values[k]!));
    // L'oreille : les points fins reliés au lobe de proche en proche. Un pli fin ailleurs n'en fait pas partie.
    const fine = (i: number) => (measured.get(i) ?? Infinity) < EAR_LIGHT.trust[1];
    let start = -1,
      best = Infinity;
    for (const i of near) {
      const d = (points[i * 3]! - lx) ** 2 + (points[i * 3 + 1]! - ly) ** 2 + (points[i * 3 + 2]! - lz) ** 2;
      if (fine(i) && d < best) {
        best = d;
        start = i;
      }
    }
    if (start < 0) {
      ears.push([]);
      continue;
    }
    const ear = new Set([start]),
      queue = [start];
    for (let i = queue.pop(); i !== undefined; i = queue.pop())
      for (const j of neighbors[i]!)
        if (!ear.has(j) && fine(j)) {
          ear.add(j);
          queue.push(j);
        }
    ears.push([...ear]);
    // Moyenne avec les voisins : pas de facette, et un passage doux vers le calcul d'origine.
    const [sure, unsure] = EAR_LIGHT.trust;
    let own = new Map<number, [number, number]>();
    for (const i of near) {
      const mm = Math.min(measured.get(i)!, unsure),
        t = Math.min(1, Math.max(0, (unsure - mm) / (unsure - sure)));
      own.set(i, [mm, ear.has(i) ? t * t * (3 - 2 * t) : 0]);
    }
    for (let pass = 0; pass < 2; pass++) {
      const next: typeof own = new Map();
      for (const [i, [mm, sureness]] of own) {
        let a = 0,
          b = 0,
          n = 0;
        for (const j of neighbors[i]!) {
          const other = own.get(j);
          if (!other) continue;
          a += other[0];
          b += other[1];
          n++;
        }
        next.set(i, n ? [(mm + a / n) / 2, (sureness + b / n) / 2] : [mm, sureness]);
      }
      own = next;
    }
    for (const [i, [mm, sureness]] of own) {
      thickness[i] = mm;
      trust[i] = sureness;
    }
  }
  return { thickness, trust, ears };
}

export interface Skull {
  centre: [number, number, number];
  radii: [number, number, number];
}
/** Ellipsoïde de l'arrière du crâne, en mm, d'après la largeur derrière les oreilles, la profondeur et le sommet. */
export function fitSkull(
  geometry: THREE.BufferGeometry,
  millimetres: THREE.Matrix4,
  skin: EarSkin,
  { ears }: EarThickness,
): Skull {
  const ear = new Set(ears.flat()),
    position = geometry.getAttribute('position'),
    p = new THREE.Vector3();
  let ey = 0,
    ez = 0,
    top = -Infinity,
    back = Infinity,
    front = -Infinity,
    width = 0;
  for (const i of ear) {
    ey += skin.points[i * 3 + 1]! / ear.size;
    ez += skin.points[i * 3 + 2]! / ear.size;
  }
  for (let i = 0; i < position.count; i++) {
    const { x, y, z } = p.fromBufferAttribute(position, i).applyMatrix4(millimetres);
    top = Math.max(top, y);
    if (y < ey - 10) continue;
    back = Math.min(back, z);
    if (y > ey + 40) front = Math.max(front, z);
    if (z < ez && y < ey + 60 && !ear.has(skin.groups[i]!)) width = Math.max(width, Math.abs(x));
  }
  // Ajusté une fois, sur 4 050 rayons lancés vers une lampe de contre-jour à travers les neuf maillages : la bonne
  // réponse à 5 % près en moyenne. L'arrière de la tête compte, pas le visage.
  return {
    centre: [0, ey + 60, (back + front) / 2 - 37],
    radii: [width * 0.95, (top - ey - 10) * 1.25, (front - back) * 0.29],
  };
}
/** Part de la lampe venue de `toward` que le crâne laisse arriver en `at` (mm, repère du visage). */
export function pastSkull(skull: Skull, at: readonly number[], toward: readonly number[]) {
  const o = at.map((v, c) => (v - skull.centre[c]!) / skull.radii[c]!),
    d = toward.map((v, c) => v / skull.radii[c]!),
    dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!,
    t = Math.max(0, -dot(o, d) / dot(d, d)),
    near = Math.hypot(...o.map((v, c) => v + d[c]! * t));
  return THREE.MathUtils.smoothstep(near, ...EAR_LIGHT.skull);
}

type Vec3Node = THREE.Node<'vec3'>;
/** Prépare la peau d'un visage, une étape à la fois : `pace` rend la main entre deux. `geometry` est le visage neutre. */
export async function earLight(
  material: SkinNodeMaterial,
  geometry: THREE.BufferGeometry,
  millimetres: THREE.Matrix4,
  pace: () => Promise<unknown>,
): Promise<SkinThrough | null> {
  const skin = earSkin(geometry, millimetres);
  await pace();
  const measured = measureEars(skin);
  if (measured.ears.some(ear => !ear.length)) return null;
  await pace();
  const { centre, radii } = fitSkull(geometry, millimetres, skin, measured),
    // Repère où le crâne est la boule unité.
    toSkull = new THREE.Matrix4()
      .makeScale(1 / radii[0], 1 / radii[1], 1 / radii[2])
      .multiply(new THREE.Matrix4().makeTranslation(-centre[0], -centre[1], -centre[2]))
      .multiply(millimetres),
    perVertex = (values: Float32Array, away: number) =>
      Float32Array.from(skin.groups, group => (group < 0 ? away : values[group]!)),
    reads = material.extendCurvature(perVertex(measured.thickness, EAR_LIGHT.trust[1]), perVertex(measured.trust, 0));
  if (!reads) return null;
  const { first: mm, second: trust } = reads,
    fromWorld = uniform('mat4').onObjectUpdate((frame, self) =>
      (self as unknown as { value: THREE.Matrix4 }).value
        .copy((frame as unknown as { object: THREE.Object3D }).object.matrixWorld)
        .invert()
        .premultiply(toSkull),
    ),
    length = vec3(...EAR_LIGHT.length);
  return {
    trust,
    color: mm.max(EAR_LIGHT.least).negate().add(EAR_LIGHT.reference).div(length).exp() as unknown as Vec3Node,
    lamp(input, open) {
      const { light } = input.lightNode as unknown as { light: THREE.DirectionalLight },
        toward = cameraWorldMatrix.mul(vec4(input.lightDirection as Vec3Node, 0)),
        o = fromWorld.mul(vec4(positionWorld, 1)).xyz.toVar(),
        d = fromWorld.mul(vec4(toward.xyz, 0)).xyz.toVar(),
        t = o.dot(d).negate().div(d.dot(d)).max(0),
        past = smoothstep(EAR_LIGHT.skull[0], EAR_LIGHT.skull[1], o.add(d.mul(t)).length());
      const shadow = light.shadow as unknown as { filterNode?: unknown } | undefined;
      let reached: Vec3Node = input.lightColor as Vec3Node;
      if (light.castShadow && shadow?.filterNode && shadow.filterNode !== keyShadowFilter) {
        // Ombres du visage : l'oreille est dans sa propre ombre. Seuls les cheveux sont relus ici.
        // Même point que l'ombre de la peau, décalages compris.
        const at = lightShadowMatrix(light).mul(
          vec4(positionWorld.add(normalWorld.mul(reference('normalBias', 'float', light.shadow))), 1),
        );
        reached = open.mul(
          hairReceiverShadow(vec3(at.x, at.y.oneMinus(), at.z.add(reference('bias', 'float', light.shadow)))),
        );
      }
      return mix(vec3(0), reached, past) as unknown as Vec3Node;
    },
  };
}

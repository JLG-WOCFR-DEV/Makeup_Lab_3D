import * as THREE from 'three/webgpu';
import type { CardStyle } from './avatar-hair';
import { HEAD_CENTRE, headPolar, scalpGap } from './hair-scalp-geometry';
import './hair-scalp-radii';

/**
 * hair-crown-density-v1 : sous-couche de cartes sous le dessus d'une coupe, à la demande de l'utilisateur
 * (« densifie la géométrie du dessus du carré court »). Chaque carte qui passe sur le dessus du crâne reçoit
 * une copie tournée autour d'un axe passant par le centre de la tête et parallèle à la carte : la copie glisse
 * sur le côté d'une fraction de sa largeur, donc dans l'espace entre deux mèches, puis s'enfonce un peu sous la
 * couche d'origine. Mêmes UV, même atlas : aucune texture, aucun attribut. Les copies sont ajoutées après les
 * sommets et triangles d'origine, qui restent identiques au bit près ; tout le reste du chargement (flexions,
 * couverture, mèches, fibres, cuir chevelu, adaptation au crâne et au visage) les traite comme des cartes.
 * Modifier ces constantes exige un nouveau modèle versionné.
 */
export interface CrownDensityModel {
  model: string;
  styles: readonly CardStyle[];
  crownPolar: number;
  crownGap: number;
  shift: number;
  fadePolar: readonly [number, number];
  sink: number;
  clearance: number;
  /** v2 : seconde copie de l'autre côté de la carte, et son enfoncement. */
  opposite?: { sink: number };
  /** v3 : hauteur maximale (m) des copies au-dessus du crâne, sur le dessus. */
  press?: { gap: number };
}

export const HAIR_CROWN_DENSITY = {
  model: 'hair-crown-density-v1',
  styles: ['bob'] as readonly CardStyle[],
  /** Angle polaire (rad, depuis le haut de la tête) que la carte doit atteindre pour être copiée. */
  crownPolar: 0.9,
  /**
   * Distance au crâne (m) de son point le plus haut : seule la couche posée sur le cuir chevelu est copiée
   * (384 cartes sur 1 145 pour le carré court ; les couches extérieures, déjà denses, ne le sont pas).
   */
  crownGap: 0.006,
  /** Glissement latéral de la copie, en largeurs de carte. */
  shift: 0.5,
  /**
   * Angles polaires (rad) entre lesquels le glissement s'éteint : en descendant vers les tempes, la nuque et le
   * front, la copie rejoint sa carte (sous elle, à l'enfoncement près) et le contour de la coupe ne change pas.
   */
  fadePolar: [0.9, 1.25],
  /** Enfoncement vers le crâne (m), sans descendre à moins de `clearance` du profil du crâne. */
  sink: 0.0015,
  clearance: 0.0015,
} as const satisfies CrownDensityModel;

/**
 * hair-crown-density-v2, à la demande de l'utilisateur (« ajoute une seconde copie de l'autre côté ») : v1, plus
 * une seconde copie de chaque carte glissée du côté opposé, d'autant, et enfoncée un peu plus (2,5 mm) pour ne
 * pas se superposer à la même profondeur que la copie v1 de la carte voisine qui comble le même espace. Les
 * copies v1 restent identiques au bit près et en tête ; les secondes copies suivent, dans le même ordre.
 */
export const HAIR_CROWN_DENSITY_V2 = {
  ...HAIR_CROWN_DENSITY,
  model: 'hair-crown-density-v2',
  opposite: { sink: 0.0025 },
} as const satisfies CrownDensityModel;

/**
 * hair-crown-density-v3, après le diagnostic du 9 décembre (« cherche du côté de la raie et des couches
 * au-dessus ») : le cuir chevelu vu de dessus passe surtout à l'avant du dessus, près de la raie, sous des cartes
 * soulevées à 8 mm environ ; leurs copies v1/v2 suivent la même hauteur et laissent le même vide dessous. v3 = v2,
 * plus chaque copie ramenée à 3 mm au plus du profil du crâne, au même poids que le glissement (plein sur le
 * dessus, éteint vers le front, les tempes et la nuque). Une copie déjà plus basse ne remonte jamais.
 */
export const HAIR_CROWN_DENSITY_V3 = {
  ...HAIR_CROWN_DENSITY_V2,
  model: 'hair-crown-density-v3',
  press: { gap: 0.003 },
} as const satisfies CrownDensityModel;

export interface CrownDensityStats {
  model: string;
  cards: number;
  copied: number;
  sourceVertices: number;
  sourceIndices: number;
  addedTriangles: number;
}

const hash = (n: number) => (Math.imul(n + 1, 2654435761) >>> 0) / 4294967296;

/** Remplace la géométrie de chaque maillage par une géométrie complétée ; à appeler avant prepareHairMotion. */
export function densifyHairCrown(
  scene: THREE.Object3D,
  style: CardStyle,
  model: CrownDensityModel = HAIR_CROWN_DENSITY_V3,
): CrownDensityStats | null {
  if (!model.styles.includes(style)) return null;
  scene.updateMatrixWorld(true);
  const total: CrownDensityStats = {
    model: model.model,
    cards: 0,
    copied: 0,
    sourceVertices: 0,
    sourceIndices: 0,
    addedTriangles: 0,
  };
  scene.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const result = densifyGeometry(mesh.geometry, mesh.matrixWorld, model);
    if (!result) return;
    mesh.geometry.dispose();
    mesh.geometry = result.geometry;
    total.cards += result.stats.cards;
    total.copied += result.stats.copied;
    total.sourceVertices += result.stats.sourceVertices;
    total.sourceIndices += result.stats.sourceIndices;
    total.addedTriangles += result.stats.addedTriangles;
  });
  return total;
}

interface CardCopy {
  vertices: number[];
  /** Rotation monde et point de départ de l'enfoncement. */
  rotation: THREE.Quaternion;
  root: THREE.Vector3;
  length: number;
  sink: number;
  /** 0 : copie v1 ; 1 : seconde copie, de l'autre côté. */
  side: number;
}

/** Fonction pure : la géométrie source n'est jamais modifiée. `null` si aucune carte ne passe sur le dessus. */
export function densifyGeometry(
  geometry: THREE.BufferGeometry,
  matrixWorld: THREE.Matrix4,
  model: CrownDensityModel = HAIR_CROWN_DENSITY_V3,
): { geometry: THREE.BufferGeometry; stats: CrownDensityStats; sources: Uint32Array } | null {
  const position = geometry.getAttribute('position'),
    uv = geometry.getAttribute('uv'),
    index = geometry.index;
  // Groupes de matériaux : les triangles ajoutés en fin d'index n'appartiendraient à aucun.
  if (!position || !uv || geometry.groups.length) return null;
  const count = position.count,
    indexCount = index?.count ?? count;
  const parents = Int32Array.from({ length: count }, (_, i) => i);
  const find = (vertex: number): number => {
    let root = vertex;
    while (parents[root] !== root) root = parents[root]!;
    while (parents[vertex] !== vertex) {
      const next = parents[vertex]!;
      parents[vertex] = root;
      vertex = next;
    }
    return root;
  };
  const at = (i: number) => (index ? index.getX(i) : i);
  for (let i = 0; i < indexCount; i += 3) {
    const a = find(at(i));
    parents[find(at(i + 1))] = a;
    parents[find(at(i + 2))] = a;
  }
  const cards = new Map<number, number[]>();
  for (let i = 0; i < count; i++) {
    const card = find(i),
      list = cards.get(card);
    if (list) list.push(i);
    else cards.set(card, [i]);
  }
  const world = new Float64Array(count * 3),
    p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
    world[i * 3] = p.x;
    world[i * 3 + 1] = p.y;
    world[i * 3 + 2] = p.z;
  }
  const { crownPolar, crownGap, shift } = model;
  const copies: CardCopy[] = [];
  const low = new THREE.Vector3(),
    high = new THREE.Vector3(),
    top = new THREE.Vector3(),
    radial = new THREE.Vector3(),
    axis = new THREE.Vector3(),
    across = new THREE.Vector3();
  for (const [card, vertices] of cards) {
    let minV = Infinity,
      maxV = -Infinity,
      bestPolar = Infinity;
    for (const i of vertices) {
      minV = Math.min(minV, uv.getY(i));
      maxV = Math.max(maxV, uv.getY(i));
      p.fromArray(world, i * 3);
      const polar = headPolar(p);
      if (polar < bestPolar) {
        bestPolar = polar;
        top.copy(p);
      }
    }
    if (bestPolar > crownPolar || !(maxV - minV > 1e-5)) continue;
    if (!(scalpGap(top) < crownGap)) continue;
    // Bouts de la carte (rangées V extrêmes) : la racine est le bout le plus proche du crâne.
    low.set(0, 0, 0);
    high.set(0, 0, 0);
    let lows = 0,
      highs = 0;
    for (const i of vertices) {
      p.fromArray(world, i * 3);
      if (uv.getY(i) <= minV + 1e-5) {
        low.add(p);
        lows++;
      } else if (uv.getY(i) >= maxV - 1e-5) {
        high.add(p);
        highs++;
      }
    }
    if (!lows || !highs) continue;
    low.divideScalar(lows);
    high.divideScalar(highs);
    const root = low.distanceTo(HEAD_CENTRE) <= high.distanceTo(HEAD_CENTRE) ? low.clone() : high.clone();
    // Axe : direction de la carte, rendue tangente au crâne à son point le plus haut.
    radial.copy(top).sub(HEAD_CENTRE).normalize();
    axis.copy(high).sub(low);
    const length = axis.length();
    axis.addScaledVector(radial, -axis.dot(radial));
    if (axis.lengthSq() < 1e-12 || length < 1e-4) continue;
    axis.normalize();
    // Largeur : étendue des sommets perpendiculairement à l'axe, sur la tangente au crâne.
    across.copy(axis).cross(radial).normalize();
    let minAcross = Infinity,
      maxAcross = -Infinity;
    for (const i of vertices) {
      const d = p
        .fromArray(world, i * 3)
        .sub(top)
        .dot(across);
      minAcross = Math.min(minAcross, d);
      maxAcross = Math.max(maxAcross, d);
    }
    const width = maxAcross - minAcross,
      radius = top.distanceTo(HEAD_CENTRE);
    if (!(width > 1e-4)) continue;
    const sign = hash(card) < 0.5 ? -1 : 1;
    copies.push({
      vertices,
      rotation: new THREE.Quaternion().setFromAxisAngle(axis, (sign * shift * width) / radius),
      root,
      length,
      sink: model.sink,
      side: 0,
    });
  }
  if (!copies.length) return null;
  if (model.opposite)
    for (const copy of copies.slice())
      copies.push({ ...copy, rotation: copy.rotation.clone().invert(), sink: model.opposite.sink, side: 1 });
  const added = copies.reduce((sum, copy) => sum + copy.vertices.length, 0);
  const sides = model.opposite ? 2 : 1,
    remaps = Array.from({ length: sides }, () => new Int32Array(count).fill(-1));
  let next = count;
  for (const copy of copies) for (const i of copy.vertices) remaps[copy.side]![i] = next++;
  const out = new THREE.BufferGeometry();
  const toLocal = new THREE.Matrix4().copy(matrixWorld).invert(),
    normalWorld = new THREE.Matrix3().getNormalMatrix(matrixWorld),
    normalLocal = new THREE.Matrix3().copy(normalWorld).invert(),
    direction = new THREE.Vector3();
  const { clearance } = model;
  // Positions monde des copies : rotation autour du centre de la tête, puis même hauteur au-dessus du profil
  // du crâne que le sommet d'origine, moins l'enfoncement, sans descendre sous la garde (ni sous l'origine).
  const moved = new Float64Array(added * 3),
    turns = new Float64Array(added * 4),
    turn = new THREE.Quaternion(),
    origin = new THREE.Vector3();
  const [fadeFrom, fadeTo] = model.fadePolar;
  {
    let k = 0;
    for (const copy of copies)
      for (const i of copy.vertices) {
        origin.fromArray(world, i * 3);
        const weight = 1 - THREE.MathUtils.smoothstep(headPolar(origin), fadeFrom, fadeTo);
        turn.identity().slerp(copy.rotation, weight);
        turn.toArray(turns, k * 4);
        p.copy(origin).sub(HEAD_CENTRE).applyQuaternion(turn).add(HEAD_CENTRE);
        const along = Math.min(1, origin.distanceTo(copy.root) / Math.max(copy.length, 1e-4));
        const before = scalpGap(origin),
          after = scalpGap(p);
        if (Number.isFinite(after)) {
          // Origine sous le profil connu (nuque) : la copie, qui y entre, reste seulement hors du crâne.
          let target = Number.isFinite(before)
            ? Math.max(before - copy.sink * THREE.MathUtils.smoothstep(along, 0, 0.25), Math.min(before, clearance))
            : Math.max(after, clearance);
          // v3 : copie plaquée sous une carte soulevée, jamais remontée, jamais sous la garde.
          if (model.press)
            target = Math.min(target, THREE.MathUtils.lerp(target, Math.max(model.press.gap, clearance), weight));
          p.add(
            radial
              .copy(p)
              .sub(HEAD_CENTRE)
              .normalize()
              .multiplyScalar(target - after),
          );
        }
        p.toArray(moved, k * 3);
        k++;
      }
  }
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const source = attribute as THREE.BufferAttribute,
      size = source.itemSize;
    const ArrayType = source.array.constructor as new (length: number) => THREE.TypedArray;
    const array = new ArrayType((count + added) * size);
    if ((attribute as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
      for (let i = 0; i < count; i++) for (let c = 0; c < size; c++) array[i * size + c] = source.getComponent(i, c);
    } else array.set(source.array);
    const target = new THREE.BufferAttribute(array, size, source.normalized);
    let k = 0;
    for (const copy of copies)
      for (const i of copy.vertices) {
        const o = count + k;
        if (name === 'position') {
          p.fromArray(moved, k * 3).applyMatrix4(toLocal);
          target.setXYZ(o, p.x, p.y, p.z);
        } else if (name === 'normal' || name === 'tangent') {
          direction
            .fromBufferAttribute(source, i)
            .applyMatrix3(normalWorld)
            .applyQuaternion(turn.fromArray(turns, k * 4))
            .applyMatrix3(normalLocal)
            .normalize();
          target.setXYZ(o, direction.x, direction.y, direction.z);
          if (size === 4) target.setW(o, source.getW(i));
        } else for (let c = 0; c < size; c++) target.setComponent(o, c, source.getComponent(i, c));
        k++;
      }
    out.setAttribute(name, target);
  }
  // Déplacements relatifs éventuels de l'asset : tournés comme des vecteurs du repère monde.
  const linear = new THREE.Matrix3().setFromMatrix4(matrixWorld),
    linearInverse = linear.clone().invert();
  for (const [name, list] of Object.entries(geometry.morphAttributes)) {
    out.morphAttributes[name as 'position'] = list.map(attribute => {
      const source = attribute as THREE.BufferAttribute,
        array = new Float32Array((count + added) * 3);
      for (let i = 0; i < count; i++) {
        array[i * 3] = source.getX(i);
        array[i * 3 + 1] = source.getY(i);
        array[i * 3 + 2] = source.getZ(i);
      }
      let k = 0;
      for (const copy of copies)
        for (const i of copy.vertices) {
          direction
            .fromBufferAttribute(source, i)
            .applyMatrix3(linear)
            .applyQuaternion(turn.fromArray(turns, k * 4))
            .applyMatrix3(linearInverse)
            .toArray(array, (count + k++) * 3);
        }
      return new THREE.BufferAttribute(array, 3);
    });
  }
  out.morphTargetsRelative = geometry.morphTargetsRelative;
  // Triangles : ceux d'origine dans leur ordre, puis ceux de chaque copie dans l'ordre des cartes copiées.
  // v2 : triangles des secondes copies ensuite, dans le même ordre.
  const copied = new Set<number>();
  for (const copy of copies) copied.add(find(copy.vertices[0]!));
  const extra: number[] = [];
  for (const remap of remaps)
    for (let i = 0; i < indexCount; i += 3) {
      const a = at(i);
      if (!copied.has(find(a))) continue;
      extra.push(remap[a]!, remap[at(i + 1)]!, remap[at(i + 2)]!);
    }
  const vertices = count + added,
    indices =
      vertices > 65535 ? new Uint32Array(indexCount + extra.length) : new Uint16Array(indexCount + extra.length);
  for (let i = 0; i < indexCount; i++) indices[i] = at(i);
  indices.set(extra, indexCount);
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  out.name = geometry.name;
  const stats: CrownDensityStats = {
    model: model.model,
    cards: cards.size,
    copied: copies.length,
    sourceVertices: count,
    sourceIndices: indexCount,
    addedTriangles: extra.length / 3,
  };
  out.userData = { ...geometry.userData, hairCrownDensity: stats };
  out.computeBoundingBox();
  out.computeBoundingSphere();
  // Sommet d'origine de chaque sommet ajouté, dans l'ordre des copies.
  const sources = new Uint32Array(added);
  {
    let k = 0;
    for (const copy of copies) for (const i of copy.vertices) sources[k++] = i;
  }
  return { geometry: out, stats, sources };
}

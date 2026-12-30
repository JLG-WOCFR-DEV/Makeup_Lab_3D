import * as THREE from 'three/webgpu';
import { Fn, ivec2, textureLoad, varying, vec3, vertexIndex } from 'three/tsl';

/** skin-translucency-v2 : courbure au repos, continue aux arêtes et indépendante de la caméra.
 * Texture indexée par sommet : aucun tampon d'attribut supplémentaire sur la peau WebGPU.
 */
export const SKIN_TRANSLUCENCY_MODEL = 'skin-translucency-v2';

/** Peau sans ses coutures UV : un point par position, sa normale et ses voisins. `groups` donne le point d'un sommet. */
export function weldSkin(geometry: THREE.BufferGeometry, world: THREE.Matrix4) {
  const positions = geometry.getAttribute('position'),
    normals = geometry.getAttribute('normal');
  const count = positions.count,
    groups = new Int32Array(count),
    welded = new Map<string, number>();
  const points: THREE.Vector3[] = [],
    directions: THREE.Vector3[] = [];
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(world);
  // Les coutures UV du GLB dupliquent les sommets. Elles doivent partager la même courbure.
  for (let i = 0; i < count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(world);
    const key = p
      .toArray()
      .map(v => Math.round(v * 1e6))
      .join(',');
    let group = welded.get(key);
    if (group === undefined) {
      group = points.length;
      welded.set(key, group);
      points.push(p);
      directions.push(new THREE.Vector3());
    }
    groups[i] = group;
    directions[group]!.add(new THREE.Vector3().fromBufferAttribute(normals, i).applyMatrix3(normalMatrix).normalize());
  }
  directions.forEach(n => n.normalize());
  const neighbors = points.map(() => new Set<number>()),
    index = geometry.index;
  for (let i = 0, end = index?.count ?? count; i < end; i += 3) {
    const tri = [0, 1, 2].map(j => groups[index ? index.getX(i + j) : i + j]!);
    for (let j = 0; j < 3; j++) {
      const a = tri[j]!,
        b = tri[(j + 1) % 3]!;
      if (a !== b) {
        neighbors[a]!.add(b);
        neighbors[b]!.add(a);
      }
    }
  }
  return { points, directions, neighbors, groups };
}

export function skinCurvature(geometry: THREE.BufferGeometry, world: THREE.Matrix4): Float32Array {
  const { points, directions, neighbors, groups } = weldSkin(geometry, world);
  let values = new Float32Array(points.length);
  for (let a = 0; a < points.length; a++) {
    let delta = 0,
      length = 0;
    for (const b of neighbors[a]!) {
      delta += directions[a]!.distanceTo(directions[b]!);
      length += points[a]!.distanceTo(points[b]!);
    }
    values[a] = length > 1e-8 ? delta / length : 0;
  }
  // Deux anneaux réduisent le bruit de tessellation tout en conservant les plis fins.
  for (let pass = 0; pass < 2; pass++) {
    const smoothed = new Float32Array(values.length);
    for (let a = 0; a < values.length; a++) {
      let sum = 0;
      for (const b of neighbors[a]!) sum += values[b]!;
      smoothed[a] = neighbors[a]!.size ? 0.5 * (values[a]! + sum / neighbors[a]!.size) : values[a]!;
    }
    values = smoothed;
  }
  return Float32Array.from(groups, group => values[group]!);
}

/** Texture lue par numéro de sommet. Des mesures de plus s'y rangent à la suite : aucune texture ajoutée à la peau. */
function vertexTable(planes: readonly Float32Array[]) {
  const { length } = planes[0]!,
    width = Math.min(1024, length),
    rows = Math.ceil(length / width),
    data = new Float32Array(width * rows * planes.length);
  planes.forEach((values, k) => data.set(values, k * width * rows));
  const map = new THREE.DataTexture(data, width, rows * planes.length, THREE.RedFormat, THREE.FloatType);
  map.minFilter = map.magFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return { map, width, rows };
}

export function skinCurvatureTexture(geometry: THREE.BufferGeometry, world: THREE.Matrix4) {
  const values = skinCurvature(geometry, world),
    { map, width, rows } = vertexTable([values]);
  const source = textureLoad(map, ivec2(vertexIndex.mod(width).toInt(), vertexIndex.div(width).toInt()));
  const alone = varying(source.r);
  let packed: THREE.Node<'vec3'> | null = null;
  return {
    map,
    /** Courbure interpolée. Des mesures ajoutées voyagent avec elle : la peau n'a plus de place pour une autre valeur. */
    node: Fn((builder: THREE.NodeBuilder) =>
      packed && (builder.material as { skinThrough?: unknown }).skinThrough ? packed.x : alone,
    )() as unknown as THREE.Node<'float'>,
    /** Remplace la table par une plus grande, courbure comprise, et rend la lecture des deux mesures ajoutées. */
    extend(first: Float32Array, second: Float32Array) {
      const larger = vertexTable([values, first, second]).map,
        read = (plane: number) =>
          source.load(
            ivec2(
              vertexIndex.mod(width).toInt(),
              vertexIndex
                .div(width)
                .add(plane * rows)
                .toInt(),
            ),
          ).r;
      source.value = larger;
      const all = varying(vec3(source.r, read(1), read(2))) as unknown as THREE.Node<'vec3'>;
      packed = all;
      return { map: larger, first: all.y, second: all.z };
    },
  };
}
export type SkinCurvatureMap = ReturnType<typeof skinCurvatureTexture>;

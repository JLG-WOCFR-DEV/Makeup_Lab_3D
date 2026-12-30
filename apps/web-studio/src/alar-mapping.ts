import * as THREE from 'three/webgpu';

/** alar-mapping-v1 : seules les deux poches externes fermées, jamais les narines. */
export const ALAR_MAPPING = { model: 'alar-mapping-v1', maxVertices: 80, iterations: 400, tolerance: 1e-10 } as const;
interface Node {
  point: THREE.Vector3;
  ids: number[];
  uv: THREE.Vector2 | null;
  edges: Set<number>;
}
export interface AlarMapping {
  source: THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  coordinates: THREE.BufferAttribute;
  ids: Uint32Array;
  original: Float32Array;
  components: number[];
}
const cache = new WeakMap<THREE.BufferGeometry, AlarMapping>();
const valid = (uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) =>
  uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1;

/** Préparer au neutre. Aucun UV source, indice, morph ou buffer GPU supplémentaire n'est modifié. */
export function prepareAlarMapping(geometry: THREE.BufferGeometry): AlarMapping {
  if (!geometry.hasAttribute('lidUV')) {
    const uv = geometry.getAttribute('uv1'),
      validity = geometry.getAttribute('facePaintValid');
    if (!uv) throw new Error('Le raccord alaire exige le mapping de peau.');
    const merged = new Float32Array(uv.count * 4);
    for (let i = 0; i < uv.count; i++)
      merged.set([uv.getX(i), uv.getY(i), validity ? validity.getX(i) : valid(uv, i) ? 1 : 0, 0], i * 4);
    // Même support dérivé que le rig, à animation nulle. UV1 reste immuable.
    geometry.setAttribute('lidUV', new THREE.BufferAttribute(merged, 4));
  }
  const source = geometry.getAttribute('lidUV');
  if (!source || !geometry.index) throw new Error('Le raccord alaire exige une peau indexée et un mapping.');
  const cached = cache.get(geometry);
  if (cached?.source === source) return cached;
  const positions = geometry.getAttribute('position'),
    index = geometry.index;
  const nodes: Node[] = [],
    weld = new Map<string, number>(),
    nodeOf = new Uint32Array(positions.count);
  for (let i = 0; i < positions.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(positions, i),
      key = point
        .toArray()
        .map(value => Math.round(value * 1e7))
        .join('/');
    let n = weld.get(key);
    if (n === undefined) {
      n = nodes.length;
      weld.set(key, n);
      nodes.push({ point, ids: [], uv: null, edges: new Set() });
    }
    nodes[n]!.ids.push(i);
    nodeOf[i] = n;
    if (valid(source, i)) nodes[n]!.uv ??= new THREE.Vector2(source.getX(i), source.getY(i));
  }
  for (let i = 0; i < index.count; i += 3) {
    const ids = [nodeOf[index.getX(i)]!, nodeOf[index.getX(i + 1)]!, nodeOf[index.getX(i + 2)]!];
    for (const a of ids) for (const b of ids) if (a !== b) nodes[a]!.edges.add(b);
  }
  const result = new Float32Array(source.count * 2);
  for (let i = 0; i < source.count; i++) {
    result[i * 2] = source.getX(i);
    result[i * 2 + 1] = source.getY(i);
  }
  const seen = new Set<number>(),
    selected = new Set<number>(),
    components: number[] = [];
  for (let n = 0; n < nodes.length; n++)
    if (!nodes[n]!.uv && !seen.has(n)) {
      const list = [n],
        boundary = new Set<number>();
      seen.add(n);
      for (let at = 0; at < list.length; at++)
        for (const other of nodes[list[at]!]!.edges) {
          if (nodes[other]!.uv) boundary.add(other);
          else if (!seen.has(other)) {
            seen.add(other);
            list.push(other);
          }
        }
      if (list.length < 3 || list.length > ALAR_MAPPING.maxVertices || boundary.size < 6) continue;
      const rim = [...boundary].map(id => nodes[id]!.uv!);
      const side = rim[0]!.x < 0.5 ? 0 : 1;
      // Le bord de chaque poche est entièrement sur l'aile externe du nez. Les ouvertures
      // internes, plus centrales, ne peuvent pas satisfaire cette condition de composante entière.
      if (
        !rim.every(
          uv => uv.x >= (side ? 0.565 : 0.38) && uv.x <= (side ? 0.62 : 0.435) && 1 - uv.y >= 0.4 && 1 - uv.y <= 0.49,
        )
      )
        continue;
      const mean = rim.reduce((sum, uv) => sum.add(uv), new THREE.Vector2()).multiplyScalar(1 / rim.length);
      const solved = new Map<number, THREE.Vector2>(list.map(id => [id, mean.clone()]));
      const weights = new Map(
        list.map(id => [
          id,
          [...nodes[id]!.edges].map(other => ({
            other,
            weight: 1 / Math.max(1e-12, nodes[id]!.point.distanceTo(nodes[other]!.point)),
          })),
        ]),
      );
      for (let iteration = 0; iteration < ALAR_MAPPING.iterations; iteration++) {
        let error = 0;
        for (const id of list) {
          const next = new THREE.Vector2();
          let sum = 0;
          for (const { other, weight } of weights.get(id)!) {
            next.addScaledVector(nodes[other]!.uv ?? solved.get(other)!, weight);
            sum += weight;
          }
          next.multiplyScalar(1 / sum);
          error = Math.max(error, next.distanceTo(solved.get(id)!));
          solved.get(id)!.copy(next);
        }
        if (error < ALAR_MAPPING.tolerance) break;
      }
      components.push(list.length);
      // Les doublons de couture possèdent la même solution, y compris le bord déjà valide
      // dont une copie de sommet porte le sentinel de la face exclue.
      for (const id of [...list, ...boundary])
        for (const vertex of nodes[id]!.ids)
          if (!valid(source, vertex)) {
            const uv = nodes[id]!.uv ?? solved.get(id)!;
            result[vertex * 2] = uv.x;
            result[vertex * 2 + 1] = uv.y;
            selected.add(vertex);
          }
    }
  const ids = Uint32Array.from(selected),
    original = new Float32Array(ids.length * 3);
  ids.forEach((id, i) => {
    original[i * 3] = source.getX(id);
    original[i * 3 + 1] = source.getY(id);
    original[i * 3 + 2] = source.itemSize > 2 ? source.getZ(id) : 0;
  });
  const mapping = { source, coordinates: new THREE.BufferAttribute(result, 2), ids, original, components };
  geometry.setAttribute('alarUV', mapping.coordinates);
  cache.set(geometry, mapping);
  return mapping;
}

/** Activer seulement avec le nouveau geste versionné ; undo/ancien look retrouvent le sentinel. */
export function setAlarMapping(geometry: THREE.BufferGeometry, enabled: boolean) {
  const mapping = prepareAlarMapping(geometry),
    lid = geometry.getAttribute('lidUV');
  if (!lid) return;
  let changed = false;
  for (let i = 0; i < mapping.ids.length; i++) {
    const id = mapping.ids[i]!,
      before = [lid.getX(id), lid.getY(id), lid.getZ(id)];
    lid.setXYZ(
      id,
      enabled ? mapping.coordinates.getX(id) : mapping.original[i * 3]!,
      enabled ? mapping.coordinates.getY(id) : mapping.original[i * 3 + 1]!,
      enabled ? 2 : mapping.original[i * 3 + 2]!,
    );
    changed ||= before[0] !== lid.getX(id) || before[1] !== lid.getY(id) || before[2] !== lid.getZ(id);
  }
  // Appelé à chaque début de geste : sans vrai changement, ni renvoi à la carte graphique ni table de largeur à refaire.
  if (changed) lid.needsUpdate = true;
  // skin-uv1-repair-v1 relit cet état pour recopier ses poches corrigées.
  geometry.userData.alarMapping = enabled;
}

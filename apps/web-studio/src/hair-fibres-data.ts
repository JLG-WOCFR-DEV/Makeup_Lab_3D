import * as THREE from 'three/webgpu';
import { buildHairFibres, HAIR_FIBRES_V2, type FibreGeometry } from './hair-fibres';

export interface FibreSource {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  index: Uint32Array;
  bends: Float32Array[];
  matrix: number[];
  budget: number;
}
interface PackedAttribute {
  array: Float32Array | Int16Array | Uint16Array | Uint8Array;
  size: number;
  normalized: boolean;
}
export interface PackedFibres extends Omit<FibreGeometry, 'geometry'> {
  attributes: Record<string, PackedAttribute>;
  index: Uint16Array | Uint32Array;
  bends: Float32Array[];
  box: number[];
}
/** Copies transférables, avant l'ajustement au visage ; aucun buffer du rendu n'est détaché. */
export function fibreSources(meshes: readonly THREE.Mesh[]): FibreSource[] {
  const triangles = meshes.reduce(
    (sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count),
    0,
  );
  return meshes.map(mesh => {
    const g = mesh.geometry,
      count = g.index?.count ?? g.getAttribute('position').count;
    const copy = (name: string) => new Float32Array(g.getAttribute(name).array);
    return {
      position: copy('position'),
      normal: copy('normal'),
      uv: copy('uv'),
      index: Uint32Array.from({ length: count }, (_, i) => (g.index ? g.index.getX(i) : i)),
      bends: (g.morphAttributes.position ?? []).map(a => new Float32Array(a.array)),
      matrix: mesh.matrixWorld.toArray(),
      budget: Math.floor((HAIR_FIBRES_V2.maxPerStyle * count) / Math.max(1, triangles)),
    };
  });
}
/** Fonction pure utilisable dans le worker et les tests, sans DOM ni GPU. */
export function generateFibreData(sources: FibreSource[]): PackedFibres[] {
  return sources.map(source => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(source.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(source.normal, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(source.uv, 2));
    g.setIndex(new THREE.BufferAttribute(source.index, 1));
    g.morphAttributes.position = source.bends.map(bend => new THREE.BufferAttribute(bend, 3));
    g.morphTargetsRelative = true;
    const mesh = new THREE.Mesh(g);
    mesh.matrixWorld.fromArray(source.matrix);
    const result = buildHairFibres(mesh, source.budget, true),
      geometry = result.geometry;
    const attributes = Object.fromEntries(
      Object.entries(geometry.attributes).map(([name, a]) => [
        name,
        { array: a.array, size: a.itemSize, normalized: a.normalized },
      ]),
    ) as Record<string, PackedAttribute>;
    const packed = {
      count: result.count,
      hairline: result.hairline,
      interior: result.interior,
      samples: result.samples,
      binding: result.binding,
      trianglesPerFibre: result.trianglesPerFibre,
      attributes,
      index: geometry.index!.array as Uint16Array | Uint32Array,
      bends: geometry.morphAttributes.position!.map(a => a.array as Float32Array),
      box: [...geometry.boundingBox!.min.toArray(), ...geometry.boundingBox!.max.toArray()],
    };
    geometry.dispose();
    g.dispose();
    (mesh.material as THREE.Material).dispose();
    return packed;
  });
}
export function unpackFibres(packed: PackedFibres): FibreGeometry {
  const geometry = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(packed.attributes))
    geometry.setAttribute(name, new THREE.BufferAttribute(a.array, a.size, a.normalized));
  geometry.setIndex(new THREE.BufferAttribute(packed.index, 1));
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = packed.bends.map(a => new THREE.BufferAttribute(a, 3));
  geometry.boundingBox = new THREE.Box3(
    new THREE.Vector3().fromArray(packed.box),
    new THREE.Vector3().fromArray(packed.box, 3),
  );
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  return {
    geometry,
    count: packed.count,
    hairline: packed.hairline,
    interior: packed.interior,
    samples: packed.samples,
    trianglesPerFibre: packed.trianglesPerFibre,
    binding: packed.binding,
  };
}

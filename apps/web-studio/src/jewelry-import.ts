import * as THREE from 'three/webgpu';
import data from './data/grab3d-earrings.json';
import pear from './data/atelier-pear.json';
import crossover from './data/atelier-crossover.json';
import links from './data/atelier-links.json';
import blossom from './data/atelier-blossom.json';
import fan from './data/atelier-fan.json';
import twist from './data/atelier-twist.json';
import pearlChain from './data/atelier-pearl-chain.json';
import type { JewelryStyle } from './jewelry';

/** Géométrie téléchargée, préparée par scripts/jewelry/prepare-grab3d.py. CC0-1.0. */
export const IMPORTED_JEWELRY = { id: 'grab3d-drop', label: 'Perle et pierre · Grab3D', author: data.author, source: data.source, license: data.license } as const;
function geometry(source: typeof data.attachment) {
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(source.position, 3));
  result.setAttribute('normal', new THREE.Float32BufferAttribute(source.normal, 3));
  result.setAttribute('uv', new THREE.Float32BufferAttribute(source.uv, 2));
  result.setIndex(source.index);
  for (const group of source.groups) result.addGroup(group.start, group.count, group.materialIndex);
  result.userData.jewelryRoles = source.roles;
  result.computeBoundingBox(); result.computeBoundingSphere(); return result;
}
const modeledSources: Partial<Record<JewelryStyle, typeof pear>> = { 'atelier-pear': pear, 'atelier-crossover': crossover, 'atelier-links': links, 'atelier-blossom': blossom, 'atelier-fan': fan, 'atelier-twist': twist, 'atelier-pearl-chain': pearlChain };
export const MODELED_JEWELRY = Object.values(modeledSources).map(source => ({ model: source.model, author: source.author, source: source.source, referencePhoto: source.referencePhoto, license: source.license, animated: source.animated }));
/** Corps exportés depuis Blender ; les groupes de matériaux restent séparés. */
interface ImportedAssembly { attachment: THREE.BufferGeometry; pendant: THREE.BufferGeometry; pivot: THREE.Vector3; animated: boolean }
export function importedPendant(): ImportedAssembly;
export function importedPendant(style: JewelryStyle): ImportedAssembly | null;
export function importedPendant(style: JewelryStyle = 'grab3d-drop') {
  const source = style === 'grab3d-drop' ? data : modeledSources[style];
  if (!source) return null;
  return { attachment: geometry(source.attachment), pendant: geometry(source.pendant), pivot: new THREE.Vector3(...source.pivot as [number, number, number]), animated: 'animated' in source ? source.animated : true };
}

/** Lots d'indices de l'export Blender atelier-pearl-chain-v1 (ordre des objets de chaque matériau).
 * Le dernier anneau reste solidaire de la chaîne. La tige, la calotte et la perle pivotent ensemble. */
export function articulatedPearl() {
  const source = pearlChain.pendant;
  const section = (metal: readonly (readonly [number, number])[], withPearl: boolean) => {
    const part: typeof source = { position: [], normal: [], uv: [], index: [], groups: [], roles: [] };
    const vertices = new Map<number, number>();
    const copy = (ranges: readonly (readonly [number, number])[], role: string) => {
      const start = part.index.length;
      for (const [first, end] of ranges) for (let i = first; i < end; i++) {
        const id = source.index[i]!;
        let dest = vertices.get(id);
        if (dest === undefined) {
          dest = vertices.size; vertices.set(id, dest);
          part.position.push(...source.position.slice(id * 3, id * 3 + 3));
          part.normal.push(...source.normal.slice(id * 3, id * 3 + 3));
          part.uv.push(...source.uv.slice(id * 2, id * 2 + 2));
        }
        part.index.push(dest);
      }
      part.groups.push({ start, count: part.index.length - start, materialIndex: part.roles.length });
      part.roles.push(role);
    };
    copy(metal, 'metal');
    if (withPearl) copy([[12396, source.index.length]], 'pearl');
    return geometry(part);
  };
  const pivot = new THREE.Vector3(0, -.0234, 0);
  const pearl = section([[3456, 4992], [12288, 12396]], true).translate(0, -pivot.y, 0);
  return { pivot, chain: section([[0, 3456], [4992, 12288]], false), pearl };
}

import * as THREE from 'three/webgpu';
import type { JewelrySettings, JewelryStyle } from './jewelry';

/** Géométrie téléchargée, préparée par scripts/jewelry/prepare-grab3d.py. CC0-1.0. */
export const IMPORTED_JEWELRY = {
  id: 'grab3d-drop',
  label: 'Perle et pierre · Grab3D',
  author: 'Grab3D',
  source: 'https://grab3d.com/models/props/earrings/',
  license: 'CC0-1.0',
} as const;

interface Part {
  position: number[];
  normal: number[];
  uv: number[];
  index: number[];
  groups: { start: number; count: number; materialIndex: number }[];
  roles: string[];
}
type Packed = Omit<Source, 'attachment' | 'pendant'> & Record<'attachment' | 'pendant', Part & { minus: number[][] }>;
interface Source {
  model: string;
  author: string;
  source: string;
  license: string;
  referencePhoto?: string;
  animated?: boolean;
  pivot: number[];
  attachment: Part;
  pendant: Part;
}
/** jewelry-pack-v1 : retrouve au bit près les nombres de la source (scripts/jewelry/pack-geometry.mjs). */
function unpack({ minus, ...part }: Part & { minus: number[][] }): Part {
  const sum = (values: number[], step: number) => {
      const out = values.slice();
      for (let i = step; i < out.length; i++) out[i]! += out[i - step]!;
      return out;
    },
    signed = (values: number[], zeros: number[]) => {
      for (const i of sum(zeros, 1)) values[i] = -0;
      return values;
    },
    vertices = part.normal.length / 3,
    xy = sum(part.normal.slice(0, vertices * 2), 2),
    normal: number[] = [];
  for (let i = 0; i < vertices; i++) {
    const x = xy[i * 2]!,
      y = xy[i * 2 + 1]!,
      code = part.normal[vertices * 2 + i]!,
      guess = Math.round(Math.sqrt(Math.max(0, 1e12 - x * x - y * y)));
    normal.push(x / 1e6, y / 1e6, (code % 2 ? (code + 1) / 2 - guess : guess + code / 2) / 1e6);
  }
  return {
    ...part,
    position: signed(
      sum(part.position, 3).map(v => v / 1e9),
      minus[0]!,
    ),
    normal: signed(normal, minus[1]!),
    uv: signed(
      sum(part.uv, 2).map(v => v / 1e6),
      minus[2]!,
    ),
    index: sum(part.index, 3),
  };
}
export const unpackJewelry = (packed: Packed): Source => ({
  ...packed,
  attachment: unpack(packed.attachment),
  pendant: unpack(packed.pendant),
});
/** Géométries lues à la demande, un fichier par modèle : aucune n'est dans le premier téléchargement. */
const files = {
  'grab3d-drop': () => import('./data/packed/grab3d-earrings.json'),
  'atelier-pear': () => import('./data/packed/atelier-pear.json'),
  'atelier-crossover': () => import('./data/packed/atelier-crossover.json'),
  'atelier-links': () => import('./data/packed/atelier-links.json'),
  'atelier-blossom': () => import('./data/packed/atelier-blossom.json'),
  'atelier-fan': () => import('./data/packed/atelier-fan.json'),
  'atelier-twist': () => import('./data/packed/atelier-twist.json'),
  'atelier-pearl-chain': () => import('./data/packed/atelier-pearl-chain.json'),
} as const;
type ImportedStyle = keyof typeof files;
const isImported = (style: JewelryStyle): style is ImportedStyle => Object.hasOwn(files, style);
const sources = new Map<ImportedStyle, Source>(),
  jobs = new Map<ImportedStyle, Promise<void>>();
/** Vrai pour un modèle procédural, ou dont la géométrie est déjà en mémoire. */
export const jewelryReady = (style: JewelryStyle) => !isImported(style) || sources.has(style);
/** Une seule lecture par modèle ; un échec sera retenté à la prochaine demande. */
export function loadJewelry(style: JewelryStyle): Promise<void> {
  if (!isImported(style) || sources.has(style)) return Promise.resolve();
  let job = jobs.get(style);
  if (!job) {
    job = files[style]()
      .then(module => {
        sources.set(style, unpackJewelry(module.default as Packed));
      })
      .finally(() => {
        jobs.delete(style);
      });
    jobs.set(style, job);
  }
  return job;
}
/** Avant la première présentation : les bijoux mémorisés sont prêts avec le visage. Un échec laisse le studio ouvrir. */
export async function preloadJewelry(settings?: JewelrySettings) {
  await Promise.allSettled([...new Set(Object.values(settings?.slots ?? {}))].map(loadJewelry));
}
/** Bancs et tests : tous les modèles, pour leurs parcours synchrones. */
export const loadAllJewelry = () => Promise.all((Object.keys(files) as ImportedStyle[]).map(loadJewelry));
function sourceOf(style: ImportedStyle) {
  const source = sources.get(style);
  if (!source) throw new Error('Géométrie de bijou non chargée.');
  return source;
}
function geometry(source: Part) {
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(source.position, 3));
  result.setAttribute('normal', new THREE.Float32BufferAttribute(source.normal, 3));
  result.setAttribute('uv', new THREE.Float32BufferAttribute(source.uv, 2));
  result.setIndex(source.index);
  for (const group of source.groups) result.addGroup(group.start, group.count, group.materialIndex);
  result.userData.jewelryRoles = source.roles;
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}
/** Provenance des modèles Blender déjà chargés. */
export const modeledJewelry = () =>
  (Object.keys(files) as ImportedStyle[])
    .filter(style => style !== 'grab3d-drop')
    .map(sourceOf)
    .map(source => ({
      model: source.model,
      author: source.author,
      source: source.source,
      referencePhoto: source.referencePhoto!,
      license: source.license,
      animated: source.animated!,
    }));
/** Corps exportés depuis Blender ; les groupes de matériaux restent séparés. */
interface ImportedAssembly {
  attachment: THREE.BufferGeometry;
  pendant: THREE.BufferGeometry;
  pivot: THREE.Vector3;
  animated: boolean;
}
export function importedPendant(): ImportedAssembly;
export function importedPendant(style: JewelryStyle): ImportedAssembly | null;
export function importedPendant(style: JewelryStyle = 'grab3d-drop') {
  if (!isImported(style)) return null;
  const source = sourceOf(style);
  return {
    attachment: geometry(source.attachment),
    pendant: geometry(source.pendant),
    pivot: new THREE.Vector3(...(source.pivot as [number, number, number])),
    animated: source.animated ?? true,
  };
}

/** Lots d'indices de l'export Blender atelier-pearl-chain-v1 (ordre des objets de chaque matériau).
 * Le dernier anneau reste solidaire de la chaîne. La tige, la calotte et la perle pivotent ensemble. */
export function articulatedPearl() {
  const source = sourceOf('atelier-pearl-chain').pendant;
  const section = (metal: readonly (readonly [number, number])[], withPearl: boolean) => {
    const part: typeof source = { position: [], normal: [], uv: [], index: [], groups: [], roles: [] };
    const vertices = new Map<number, number>();
    const copy = (ranges: readonly (readonly [number, number])[], role: string) => {
      const start = part.index.length;
      for (const [first, end] of ranges)
        for (let i = first; i < end; i++) {
          const id = source.index[i]!;
          let dest = vertices.get(id);
          if (dest === undefined) {
            dest = vertices.size;
            vertices.set(id, dest);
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
  const pivot = new THREE.Vector3(0, -0.0234, 0);
  const pearl = section(
    [
      [3456, 4992],
      [12288, 12396],
    ],
    true,
  ).translate(0, -pivot.y, 0);
  return {
    pivot,
    chain: section(
      [
        [0, 3456],
        [4992, 12288],
      ],
      false,
    ),
    pearl,
  };
}

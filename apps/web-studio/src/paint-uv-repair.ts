import * as THREE from 'three/webgpu';
import { setAlarMapping } from './alar-mapping';

/**
 * skin-uv1-repair-v1 (lot 6) : correctif local des triangles retournés ou qui se recouvrent de l'UV de peinture de la
 * peau MetaHuman, préparé hors ligne par `scripts/prepare-paint-uv-repair.mjs` pour chaque visage. Il ne réécrit que
 * les composantes u, v de `lidUV` (déjà lu par `paintCoordinates` et le picking) pour les sommets déplacés, et les
 * coordonnées des poches alaires (`alarUV`, recopiées dans `lidUV` quand le raccord est actif). Jamais `uv1`, jamais
 * de tampon de sommet ni de texture supplémentaires. Activé seulement pour une étude qui porte le marqueur v0.24.
 */
export const PAINT_UV_REPAIR = { model: 'skin-uv1-repair-v1', flagPocket: 1 } as const;
interface Meta {
  model: string;
  geometrySha256: string;
  faceMotionSha256: string | null;
  vertices: number;
  count: number;
  file: string;
  bytes: number;
  sha256: string;
  layout: { ids: number; coordinates: number; flags: number };
}
export interface PaintUVRepair {
  ids: Uint32Array;
  coordinates: Float32Array;
  flags: Uint32Array;
  /** u, v d'origine (lidUV hors poches, alarUV pour les poches), relevés à la première activation. */
  original: Float32Array | null;
  enabled: boolean;
}

const hex = async (bytes: ArrayBuffer) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');

/** Correctif facultatif : absent, incompatible ou altéré, la peau garde son mapping historique (`repairError`). */
export async function loadPaintUVRepair(
  mesh: THREE.Mesh,
  directory: string,
  geometrySha256: string,
  faceMotionSha256: string | null,
): Promise<number> {
  const geometry = mesh.geometry;
  try {
    const response = await fetch(directory + 'paint-uv-repair.json').catch(() => null);
    if (!response?.ok) {
      geometry.userData.paintUVRepairError = 'absent';
      return 0;
    }
    const meta = (await response.json()) as Meta;
    const count = geometry.getAttribute('position').count;
    if (
      meta.model !== PAINT_UV_REPAIR.model ||
      meta.geometrySha256 !== geometrySha256 ||
      meta.vertices !== count ||
      meta.faceMotionSha256 !== faceMotionSha256 ||
      !/^paint-uv-repair\.[a-f0-9]{12}\.bin$/.test(meta.file) ||
      meta.bytes !== meta.count * 16 ||
      meta.layout.ids !== 0 ||
      meta.layout.coordinates !== meta.count * 4 ||
      meta.layout.flags !== meta.count * 12
    )
      throw new Error('Correctif du mapping de peinture incompatible.');
    const source = await fetch(directory + meta.file);
    if (!source.ok) throw new Error('Correctif du mapping de peinture indisponible.');
    const bytes = await source.arrayBuffer();
    if (bytes.byteLength !== meta.bytes || (await hex(bytes)) !== meta.sha256)
      throw new Error('Correctif du mapping de peinture altéré.');
    const ids = new Uint32Array(bytes, 0, meta.count),
      coordinates = new Float32Array(bytes, meta.layout.coordinates, meta.count * 2),
      flags = new Uint32Array(bytes, meta.layout.flags, meta.count);
    if (ids.some(id => id >= count) || coordinates.some(value => !(value >= 0 && value <= 1)))
      throw new Error('Correctif du mapping de peinture hors domaine.');
    geometry.userData.paintUVRepair = {
      ids,
      coordinates,
      flags,
      original: null,
      enabled: false,
    } satisfies PaintUVRepair;
    return bytes.byteLength;
  } catch (error) {
    geometry.userData.paintUVRepairError = error instanceof Error ? error.message : String(error);
    return 0;
  }
}

export const paintUVRepairOf = (geometry: THREE.BufferGeometry) =>
  geometry.userData.paintUVRepair as PaintUVRepair | undefined;

/** Applique ou retire le correctif ; idempotent. Sans données, ne fait rien et renvoie false. */
export function setPaintUVRepair(geometry: THREE.BufferGeometry, enabled: boolean) {
  const repair = paintUVRepairOf(geometry),
    lid = geometry.getAttribute('lidUV'),
    alar = geometry.getAttribute('alarUV');
  if (!repair || !lid) return false;
  if (repair.enabled === enabled) return true;
  if (!repair.original) {
    repair.original = new Float32Array(repair.ids.length * 2);
    repair.ids.forEach((id, k) => {
      const from = repair.flags[k]! & PAINT_UV_REPAIR.flagPocket ? alar : lid;
      repair.original![k * 2] = from ? from.getX(id) : -1;
      repair.original![k * 2 + 1] = from ? from.getY(id) : -1;
    });
  }
  repair.ids.forEach((id, k) => {
    const u = enabled ? repair.coordinates[k * 2]! : repair.original![k * 2]!,
      v = enabled ? repair.coordinates[k * 2 + 1]! : repair.original![k * 2 + 1]!;
    // Les poches alaires ne sont peignables qu'avec le raccord : leur lidUV suit setAlarMapping.
    if (repair.flags[k]! & PAINT_UV_REPAIR.flagPocket) alar?.setXY(id, u, v);
    else lid.setXY(id, u, v);
  });
  repair.enabled = enabled;
  lid.needsUpdate = true;
  geometry.userData.paintUVVersion = ((geometry.userData.paintUVVersion as number) || 0) + 1;
  if (geometry.userData.alarMapping) setAlarMapping(geometry, true);
  return true;
}

/**
 * hair-salon-file-v1 : export et import de coiffures sur mesure parties des coupes dessinées ici (`atelier-*`).
 *
 * Format binaire `.mlhair` :
 * - 0..3   : magic `'MLH1'` (0x31484c4d, little-endian)
 * - 4..7   : version (1, uint32)
 * - 8..11  : longueur des métadonnées UTF-8 JSON (uint32)
 * - 12..15 : longueur du tampon MTS2 des mèches (uint32)
 * - suite  : JSON `{ model: 'hair-salon-file-v1', name, base, savedAt, thumbnail }` puis tampon MTS2 exact.
 *
 * Les coupes parties d'une coupe Epic contiennent sa géométrie : leur export et leur import sont refusés
 * tant que la licence n'est pas vérifiée (`canExportHairstyle`).
 */
import { HAIR_STYLES, isDrawnHair, type HairStyleId } from './avatar-hair';
import { parseEpicStrands, type StrandSet } from './hair-strands';
import { encodeStrands, type Hairstyle } from './hair-salon-store';

export const HAIR_SALON_FILE = {
  model: 'hair-salon-file-v1',
  magic: 0x31484c4d,
  version: 1,
  extension: '.mlhair',
  maxMetaBytes: 512 * 1024,
  maxBytes: 24 * 1024 * 1024,
} as const;

export interface HairstyleFileMeta {
  model: typeof HAIR_SALON_FILE.model;
  name: string;
  base: HairStyleId;
  savedAt: number;
  thumbnail: string;
}

export interface DecodedHairstyleFile {
  meta: HairstyleFileMeta;
  /** Tampon MTS2 exact, réécrit au bit près dans IndexedDB. */
  strands: ArrayBuffer;
  parsed: StrandSet;
}

/** Seules les coupes parties de nos coupes dessinées (`atelier-*`) peuvent être exportées en fichier. */
export function canExportHairstyle(base: string): base is HairStyleId {
  return HAIR_STYLES.some(entry => entry.id === base) && isDrawnHair(base as HairStyleId);
}

/** Emballe métadonnées et tampon MTS2 en fichier `.mlhair`. Refuse toute coupe Epic ou inconnue. */
export function encodeHairstyleFile(
  style: Pick<Hairstyle, 'name' | 'base' | 'savedAt' | 'thumbnail'>,
  strands: ArrayBuffer | StrandSet,
): ArrayBuffer {
  if (!canExportHairstyle(style.base)) {
    throw new Error('Export bloqué : seules les coiffures parties de nos coupes dessinées peuvent être exportées.');
  }
  const strandsBytes =
    strands instanceof ArrayBuffer ? new Uint8Array(strands) : new Uint8Array(encodeStrands(strands));
  // Vérifier l'intégrité du flux MTS2 avant de produire le fichier.
  parseEpicStrands(strandsBytes.slice().buffer);
  const name = style.name.trim().slice(0, 40) || 'Ma coiffure',
    thumbnail = typeof style.thumbnail === 'string' && style.thumbnail.startsWith('data:image/') ? style.thumbnail : '';
  const meta: HairstyleFileMeta = {
    model: HAIR_SALON_FILE.model,
    name,
    base: style.base,
    savedAt: Number.isFinite(style.savedAt) ? style.savedAt : Date.now(),
    thumbnail,
  };
  const metaBytes = new TextEncoder().encode(JSON.stringify(meta));
  if (metaBytes.byteLength > HAIR_SALON_FILE.maxMetaBytes) {
    throw new Error('Métadonnées de coiffure trop volumineuses.');
  }
  const total = 16 + metaBytes.byteLength + strandsBytes.byteLength;
  if (total > HAIR_SALON_FILE.maxBytes) {
    throw new Error('Fichier de coiffure trop volumineux.');
  }
  const out = new ArrayBuffer(total),
    view = new DataView(out),
    bytes = new Uint8Array(out);
  view.setUint32(0, HAIR_SALON_FILE.magic, true);
  view.setUint32(4, HAIR_SALON_FILE.version, true);
  view.setUint32(8, metaBytes.byteLength, true);
  view.setUint32(12, strandsBytes.byteLength, true);
  bytes.set(metaBytes, 16);
  bytes.set(strandsBytes, 16 + metaBytes.byteLength);
  return out;
}

/** Décode et contrôle un fichier `.mlhair`. Rend le tampon MTS2 exact et les mèches relues. */
export function decodeHairstyleFile(buffer: ArrayBuffer): DecodedHairstyleFile {
  if (buffer.byteLength < 16 || buffer.byteLength > HAIR_SALON_FILE.maxBytes) {
    throw new Error('Fichier de coiffure invalide.');
  }
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== HAIR_SALON_FILE.magic) {
    throw new Error('Ce fichier n’est pas une coiffure Makeup Lab (.mlhair).');
  }
  const version = view.getUint32(4, true);
  if (version !== HAIR_SALON_FILE.version) {
    throw new Error(`Version de fichier de coiffure non prise en charge (${version}).`);
  }
  const metaLen = view.getUint32(8, true),
    strandsLen = view.getUint32(12, true);
  if (metaLen === 0 || metaLen > HAIR_SALON_FILE.maxMetaBytes || 16 + metaLen + strandsLen !== buffer.byteLength) {
    throw new Error('Fichier de coiffure incomplet ou tronqué.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 16, metaLen)));
  } catch {
    throw new Error('Métadonnées de coiffure illisibles.');
  }
  if (!raw || typeof raw !== 'object') throw new Error('Métadonnées de coiffure invalides.');
  const record = raw as Partial<HairstyleFileMeta>;
  if (record.model !== HAIR_SALON_FILE.model) {
    throw new Error('Modèle de fichier de coiffure non reconnu.');
  }
  if (typeof record.base !== 'string' || !canExportHairstyle(record.base)) {
    throw new Error('Import refusé : cette coupe de base n’est pas une coupe dessinée exportable.');
  }
  const name =
    typeof record.name === 'string' && record.name.trim() ? record.name.trim().slice(0, 40) : 'Coiffure importée';
  const thumbnail =
    typeof record.thumbnail === 'string' && record.thumbnail.startsWith('data:image/') ? record.thumbnail : '';
  const strands = buffer.slice(16 + metaLen, 16 + metaLen + strandsLen),
    parsed = parseEpicStrands(strands);
  return {
    meta: {
      model: HAIR_SALON_FILE.model,
      name,
      base: record.base,
      savedAt: typeof record.savedAt === 'number' && Number.isFinite(record.savedAt) ? record.savedAt : Date.now(),
      thumbnail,
    },
    strands,
    parsed,
  };
}

/** Nom de fichier propre pour le téléchargement. */
export function hairstyleFileName(name: string) {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return `${slug || 'coiffure'}${HAIR_SALON_FILE.extension}`;
}

/** Déclenche le téléchargement local d'un tampon `.mlhair`. */
export function downloadHairstyleFile(name: string, buffer: ArrayBuffer) {
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/octet-stream' })),
    link = document.createElement('a');
  link.href = url;
  link.download = hairstyleFileName(name);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

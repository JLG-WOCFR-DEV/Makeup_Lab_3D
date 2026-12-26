import * as THREE from 'three/webgpu';

/**
 * lossless-assets-v1 : jumeaux sans perte (WebP, gzip) des fichiers d'avatar, préparés par `prepare-lossless-assets.mjs`.
 * Un jumeau ne sert que si l'index désigne exactement la source attendue (SHA-256) et si ses propres octets sont vérifiés ;
 * sinon l'original est lu. Index absent, périmé ou jumeau illisible : mêmes fichiers qu'avant.
 */
interface Twin {
  file: string;
  bytes: number;
  sha256: string;
  source: { bytes: number; sha256: string };
}
interface Expected {
  bytes: number;
  sha256: string;
}
const ROOT = '/assets/avatars/',
  PREVIEW = 'preview:';
/** Un index par dossier de premier niveau (visage, sourcils). */
const indexes = new Map<string, Promise<Map<string, Twin>>>();

export function parseLosslessIndex(value: unknown) {
  const files = value as { model?: string; files?: Record<string, Twin>; previews?: Record<string, Twin> } | null;
  const result = new Map<string, Twin>();
  if (files?.model !== 'lossless-assets-v1' || !files.files) return result;
  const ok = (v: Expected | undefined) =>
    !!v && Number.isSafeInteger(v.bytes) && v.bytes > 0 && v.bytes <= 32 * 2 ** 20 && /^[0-9a-f]{64}$/.test(v.sha256);
  for (const [key, twin] of Object.entries(files.files)) {
    if (
      ok(twin) &&
      ok(twin.source) &&
      /^[\w./-]+\.(lossless\.webp|gzbin)$/.test(twin.file) &&
      !twin.file.includes('..')
    )
      result.set(key, twin);
  }
  // skin-preview-v1 : versions réduites, provisoires, de la même source.
  for (const [key, twin] of Object.entries(files.previews ?? {}))
    if (ok(twin) && ok(twin.source) && /^[\w./-]+\.preview\.webp$/.test(twin.file) && !twin.file.includes('..'))
      result.set(PREVIEW + key, twin);
  return result;
}
function loadIndex(group: string) {
  let index = indexes.get(group);
  if (!index) {
    index = fetch(ROOT + group + '/lossless.v1.json', { cache: 'no-cache', headers: { Accept: 'application/json' } })
      // Le serveur de développement rend la page HTML (200) pour un fichier absent.
      .then(async response =>
        parseLosslessIndex(
          response.ok && response.headers.get('content-type')?.includes('json') ? await response.json() : null,
        ),
      )
      .catch(() => new Map<string, Twin>());
    indexes.set(group, index);
  }
  return index;
}

const hex = async (bytes: ArrayBuffer) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(n => n.toString(16).padStart(2, '0')).join('');
async function exact(url: string, expected: Expected) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Fichier indisponible (${response.status}).`);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== expected.bytes || (await hex(bytes)) !== expected.sha256) throw new Error('Jumeau altéré.');
  return bytes;
}
type Kind = 'webp' | 'gzbin' | 'preview.webp';
/** Téléchargements partis avant leur lecteur (startup-early-brush-v1) : chacun sert une fois, puis sa mémoire est rendue. */
const ahead = new Map<string, Promise<ArrayBuffer | null>>();
const aheadKey = (url: string, expected: Expected | undefined, kind: Kind) => `${kind} ${expected?.sha256} ${url}`;
/** Lance le téléchargement d'un jumeau pendant que le réseau est libre ; sa lecture suivante le reprend. */
export function fetchAhead(url: string, expected: Expected | undefined, kind: Kind) {
  const key = aheadKey(url, expected, kind);
  if (!expected || ahead.has(key) || (kind === 'gzbin' && typeof DecompressionStream !== 'function')) return;
  ahead.set(key, readTwin(url, expected, kind));
}
/** Oublie ce que personne n'a lu (un autre choix a été fait entre-temps). */
export const dropAhead = () => ahead.clear();
/** Octets du jumeau de `url`, ou null quand l'original doit être lu. */
function twinOf(url: string, expected: Expected | undefined, kind: Kind) {
  const key = aheadKey(url, expected, kind),
    early = ahead.get(key);
  ahead.delete(key);
  return early ?? readTwin(url, expected, kind);
}
async function readTwin(url: string, expected: Expected | undefined, kind: Kind) {
  if (!url.startsWith(ROOT) || !expected) return null;
  const [group, ...path] = url.slice(ROOT.length).split('/');
  if (!group || !path.length) return null;
  const twin = (await loadIndex(group)).get((kind === 'preview.webp' ? PREVIEW : '') + path.join('/'));
  if (!twin?.file.endsWith(kind) || twin.source.sha256 !== expected.sha256 || twin.source.bytes !== expected.bytes)
    return null;
  try {
    return await exact(`${ROOT}${group}/${twin.file}`, twin);
  } catch {
    return null;
  }
}
async function decode(bytes: ArrayBuffer, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  try {
    return await new THREE.TextureLoader().loadAsync(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** Texture du jumeau WebP vérifié, ou null : l'appelant lit alors l'original par son chemin habituel. */
export async function losslessTexture(url: string, expected: Expected | undefined) {
  const bytes = await twinOf(url, expected, 'webp');
  if (!bytes) return null;
  try {
    return await decode(bytes, 'image/webp');
  } catch {
    return null;
  }
}
/**
 * skin-preview-v1 : version réduite, à remplacer par la définitive. Null si le visage n'en a pas, ou si elle sort du
 * cache : la définitive y est aussi, autant la montrer tout de suite.
 */
export async function previewTexture(url: string, expected: Expected | undefined) {
  const bytes = await twinOf(url, expected, 'preview.webp');
  if (!bytes || cameFromCache(url.replace(/\.png$/, '.preview.webp'), bytes.byteLength)) return null;
  try {
    return await decode(bytes, 'image/webp');
  } catch {
    return null;
  }
}
/** Une réponse du cache, même revalidée, ne transfère au plus que des en-têtes. */
function cameFromCache(url: string, bytes: number) {
  const seen = performance.getEntriesByName(new URL(url, location.href).href, 'resource').at(-1) as
    | PerformanceResourceTiming
    | undefined;
  return !!seen && seen.transferSize < bytes / 2 && seen.encodedBodySize > 0;
}
/** Octets du jumeau WebP vérifié, pour un appelant qui décode lui-même (type d'image dans `imageType`). */
export const losslessImage = (url: string, expected: Expected | undefined) => twinOf(url, expected, 'webp');
export const imageType = (bytes: ArrayBuffer) => (new Uint8Array(bytes, 0, 1)[0] === 0x52 ? 'image/webp' : 'image/png');
/** Octets d'origine, décompressés depuis le jumeau gzip et revérifiés, ou null. */
export async function losslessBytes(url: string, expected: Expected | undefined) {
  const bytes = typeof DecompressionStream === 'function' ? await twinOf(url, expected, 'gzbin') : null;
  if (!bytes) return null;
  try {
    const source = await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer();
    return source.byteLength === expected!.bytes && (await hex(source)) === expected!.sha256 ? source : null;
  } catch {
    return null;
  }
}
/** Réservé aux tests. */
export function resetLosslessIndex() {
  indexes.clear();
  dropAhead();
}

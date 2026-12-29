import { unzipSync } from 'fflate';
/** Budget v0.15 : 4 000 000 cellules de 20 octets, réserves et journal de 5 Mo. */
export const MAX_PROJECT_BYTES = 96 * 1024 * 1024;
export const projectByteLimit = (look: { schemaVersion: string }) =>
  (look.schemaVersion === '0.26.0' ||
  look.schemaVersion === '0.25.0' ||
  look.schemaVersion === '0.24.0' ||
  look.schemaVersion === '0.23.0' ||
  look.schemaVersion === '0.22.0' ||
  look.schemaVersion === '0.21.0' ||
  look.schemaVersion === '0.20.0' ||
  look.schemaVersion === '0.19.0' ||
  look.schemaVersion === '0.18.0' ||
  look.schemaVersion === '0.17.0' ||
  look.schemaVersion === '0.16.0' ||
  look.schemaVersion === '0.15.0'
    ? 96
    : 48) *
  1024 *
  1024;

/** Checked before decompression or output allocation. No arbitrary ZIP entries. */
export function extractProjectZIP(bytes: Uint8Array) {
  if (bytes.length > MAX_PROJECT_BYTES || bytes.length < 22)
    throw new Error('Taille de projet invalide (96 Mio maximum).');
  let expanded = 0;
  const seen = new Set<string>();
  const files = unzipSync(bytes, {
    filter: file => {
      if (
        !['manifest.json', 'look.json', 'paint.json', 'paint.bin'].includes(file.name) ||
        seen.has(file.name) ||
        (file.compression !== 0 && file.compression !== 8)
      )
        throw new Error('Entrée ZIP inconnue ou dupliquée.');
      seen.add(file.name);
      expanded += file.originalSize;
      if (
        !Number.isSafeInteger(file.originalSize) ||
        file.originalSize < 0 ||
        expanded > MAX_PROJECT_BYTES ||
        ((file.name === 'manifest.json' || file.name === 'paint.json') && file.originalSize > 65536)
      )
        throw new Error('Contenu ZIP trop volumineux.');
      return true;
    },
  });
  if (seen.size !== 4 || Object.keys(files).length !== 4) throw new Error('Archive .makeup incomplète.');
  return files;
}

/** Browser imports run off the UI thread and can be terminated on malformed input. */
export async function unzipProject(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  if (typeof Worker === 'undefined') return extractProjectZIP(bytes);
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./zip-worker.ts', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error('La lecture ZIP a dépassé dix secondes.'));
    }, 10000);
    const finish = () => {
      clearTimeout(timer);
      worker.terminate();
    };
    worker.onmessage = (event: MessageEvent<{ files?: Record<string, Uint8Array>; error?: string }>) => {
      finish();
      if (event.data.files) resolve(event.data.files);
      else reject(new Error(event.data.error ?? 'Lecture ZIP impossible.'));
    };
    worker.onerror = () => {
      finish();
      reject(new Error('Le lecteur ZIP est indisponible.'));
    };
    const copy = bytes.slice();
    worker.postMessage(copy, [copy.buffer]);
  });
}

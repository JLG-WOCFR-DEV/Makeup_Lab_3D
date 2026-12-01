import type { MakeupProject } from '../../../packages/project-io/src/archive';

/** Envoie les champs capturés (copies) au worker, pour libérer le fil du pinceau avant l’encodage ZIP. */
export function encodeStudyInWorker(project: MakeupProject, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const worker = new Worker(new URL('./study-encode-worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Uint8Array>((resolve, reject) => {
    const error = (cause: unknown) => {
      cleanup();
      reject(cause);
    };
    const abort = () => error(signal?.reason);
    const cleanup = () => {
      signal?.removeEventListener('abort', abort);
      worker.terminate();
    };
    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = (event: MessageEvent<{ bytes?: Uint8Array; error?: string }>) => {
      if (event.data.bytes instanceof Uint8Array) {
        cleanup();
        resolve(event.data.bytes);
      } else error(new Error(event.data.error ?? 'L’archive locale est indisponible.'));
    };
    worker.onerror = () => error(new Error('L’encodage de l’archive locale a échoué.'));
    worker.onmessageerror = () => error(new Error('L’archive locale n’a pas pu être reçue.'));
    const { scalar, material, brush } = project.checkpoint;
    const buffers = [scalar.buffer, material.buffer, brush?.values.buffer].filter(
      (buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer,
    );
    try {
      worker.postMessage(project, buffers);
    } catch (cause) {
      error(cause);
    }
  });
}

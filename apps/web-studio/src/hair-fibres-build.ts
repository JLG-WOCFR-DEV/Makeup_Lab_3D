import { generateFibreData, type FibreSource, type PackedFibres } from './hair-fibres-data';
import { SCALP_RADII } from './hair-scalp-radii';

let previous: Promise<unknown> = Promise.resolve();
/** Un seul constructeur en vol : préparation hors du thread de rendu, mémoire temporaire bornée. */
export function buildDenseFibres(sources: FibreSource[], signal: AbortSignal): Promise<PackedFibres[]> {
  const run = () => {
    if (signal.aborted) return Promise.reject(new Error('Coiffure libérée.'));
    if (typeof Worker === 'undefined') return Promise.resolve(generateFibreData(sources));
    return new Promise<PackedFibres[]>((resolve, reject) => {
      const worker = new Worker(new URL('./hair-fibres-worker.ts', import.meta.url), { type: 'module' });
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', abort);
        worker.terminate();
      };
      const abort = () => {
        finish();
        reject(new Error('Coiffure libérée.'));
      };
      const timer = setTimeout(() => {
        finish();
        reject(new Error('La préparation des fibres a dépassé 30 secondes.'));
      }, 30000);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = (event: MessageEvent<{ result?: PackedFibres[]; error?: string }>) => {
        finish();
        if (event.data.result) resolve(event.data.result);
        else reject(new Error(event.data.error ?? 'Fibres indisponibles.'));
      };
      worker.onerror = () => {
        finish();
        reject(new Error('Préparation des fibres indisponible.'));
      };
      worker.postMessage(
        { sources, scalpRadii: SCALP_RADII },
        sources.flatMap(s => [
          s.position.buffer,
          s.normal.buffer,
          s.uv.buffer,
          s.index.buffer,
          ...s.bends.map(a => a.buffer),
        ]),
      );
    });
  };
  const job = previous.then(run, run);
  // Le séquenceur ne doit pas retenir les buffers de la dernière coiffure une fois celle-ci libérée.
  previous = job.then(
    () => {},
    () => {},
  );
  return job;
}

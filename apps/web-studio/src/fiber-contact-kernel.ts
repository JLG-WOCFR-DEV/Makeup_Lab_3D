import type { ContactFiber, ContactReport } from './fiber-contact';

type Kernel = {
  memory: WebAssembly.Memory;
  allocate(bytes: number): number;
  release(pointer: number, bytes: number): void;
  project(points: number, count: number, spans: number, fibers: number, lengths: number, result: number): void;
};
let kernel: Kernel | null | undefined;
// Octets du noyau (base64). Le worker les fournit à l'import ; le fil principal ne les charge qu'à la demande
// (repli sans worker), hors du JS initial. Avant leur arrivée, le solveur JS donne les mêmes bits.
let source: string | null | undefined;
let loading: Promise<void> | null = null;
export function provideContactKernel(wasm: string) {
  source ??= wasm;
}
export function loadContactKernel() {
  return (loading ??= import('./fiber-contact-kernel.generated').then(
    module => provideContactKernel(module.FIBER_CONTACT_WASM),
    () => {
      source ??= null;
    },
  ));
}
/** Chargement local, paresseux et unique par worker. Le solveur JS reste disponible si WASM est refusé. */
function instance() {
  if (kernel !== undefined) return kernel;
  if (source === undefined) {
    void loadContactKernel();
    return null;
  }
  try {
    if (source === null) throw new Error('Noyau de contacts indisponible.');
    const bytes = Uint8Array.from(atob(source), c => c.charCodeAt(0));
    kernel = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as Kernel;
  } catch {
    kernel = null;
  }
  return kernel;
}
export function projectContactKernel(
  fibers: ContactFiber[],
  lengths: number[][],
): Pick<
  ContactReport,
  'candidates' | 'contacts' | 'iterations' | 'remainingContacts' | 'maxPenetration' | 'converged'
> | null {
  // Les identifiants de paires du noyau wasm32 sont bornés ; les grandes entrées gardent le repli JS.
  const capsules = fibers.reduce((sum, f) => sum + Math.max(0, f.points.length - 2), 0);
  if (capsules > 65535) return null;
  const wasm = instance();
  if (!wasm) return null;
  const count = fibers.reduce((sum, f) => sum + f.points.length, 0);
  const lengthsOffset = count * 32,
    spansOffset = lengthsOffset + count * 8;
  const resultOffset = Math.ceil((spansOffset + (fibers.length + 1) * 4) / 8) * 8,
    bytes = resultOffset + 48;
  let pointer = 0;
  try {
    pointer = wasm.allocate(bytes);
    if (!pointer) throw new Error('Mémoire du noyau de contacts indisponible.');
    const p = new Float64Array(wasm.memory.buffer, pointer, count * 4),
      rest = new Float64Array(wasm.memory.buffer, pointer + lengthsOffset, count),
      spans = new Uint32Array(wasm.memory.buffer, pointer + spansOffset, fibers.length + 1);
    let index = 0;
    for (const [i, f] of fibers.entries()) {
      spans[i] = index;
      for (let j = 0; j < f.points.length; j++, index++) {
        const v = f.points[j]!;
        p[index * 4] = v.x;
        p[index * 4 + 1] = v.y;
        p[index * 4 + 2] = v.z;
        p[index * 4 + 3] = f.radii[j]!;
        rest[index] = j ? lengths[i]![j - 1]! : 0;
      }
    }
    spans[fibers.length] = index;
    wasm.project(pointer, count, pointer + spansOffset, fibers.length, pointer + lengthsOffset, pointer + resultOffset);
    // Rust peut agrandir la mémoire pendant la projection : recréer les vues après l'appel.
    const output = new Float64Array(wasm.memory.buffer, pointer, count * 4),
      result = new Float64Array(wasm.memory.buffer, pointer + resultOffset, 6);
    index = 0;
    for (const f of fibers)
      for (const point of f.points) {
        point.set(output[index]!, output[index + 1]!, output[index + 2]!);
        index += 4;
      }
    return {
      candidates: result[0]!,
      contacts: result[1]!,
      iterations: result[2]!,
      remainingContacts: result[3]!,
      maxPenetration: result[4]!,
      converged: result[5] === 1,
    };
  } catch {
    kernel = null;
    return null;
  } finally {
    if (pointer) {
      try {
        wasm.release(pointer, bytes);
      } catch {
        kernel = null;
      }
    }
  }
}

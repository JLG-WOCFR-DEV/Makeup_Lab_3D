import type { StrandSet } from './hair-strands';

/** Fichier MTS2 d'une coupe : positions 16 bits en différences, relu par parseEpicStrands. Moins de 0,02 mm d'écart. */
export function encodeStrands({ count, starts, points, width, widths }: StrandSet): ArrayBuffer {
  const total = starts[count]!,
    head = 32 + (count + (count % 2)) * 2,
    buffer = new ArrayBuffer(head + total * 6),
    view = new DataView(buffer),
    sizes = new Uint8Array(buffer, 32, count),
    wide = new Uint8Array(buffer, 32 + count + (count % 2), count),
    delta = new Uint16Array(buffer, head, total * 3),
    low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < total * 3; i++) {
    low[i % 3] = Math.min(low[i % 3]!, points[i]!);
    high[i % 3] = Math.max(high[i % 3]!, points[i]!);
  }
  const origin = low.map(Math.fround),
    step = Math.fround(Math.max(...high.map((v, c) => v - low[c]!), 1e-3) / 65000);
  view.setUint32(0, 0x3253544d, true);
  view.setUint32(4, count, true);
  view.setUint32(8, total, true);
  origin.forEach((v, c) => view.setFloat32(12 + c * 4, v, true));
  view.setFloat32(24, step, true);
  view.setFloat32(28, width, true);
  for (let s = 0; s < count; s++) {
    sizes[s] = starts[s + 1]! - starts[s]!;
    wide[s] = widths?.[s] ?? 255;
    const last = [0, 0, 0];
    for (let i = starts[s]!; i < starts[s + 1]!; i++)
      for (let c = 0; c < 3; c++) {
        const q = Math.max(0, Math.round((points[i * 3 + c]! - origin[c]!) / step));
        delta[i * 3 + c] = q - last[c]!;
        last[c] = q;
      }
  }
  return buffer;
}

// Mes coiffures : dans ce navigateur seulement, hors look, hors projet et hors export.
const DATABASE = 'makeup-lab-hairstyles',
  STORE = 'styles';
/** Travail en cours du salon, écrit après chaque geste. */
export const DRAFT_ID = 'draft';
export interface Hairstyle {
  id: string;
  name: string;
  /** Coupe de départ : ses cartes restent celles des bijoux et de la physique. */
  base: string;
  savedAt: number;
  thumbnail: string;
}
type StoredHairstyle = Hairstyle & { strands: ArrayBuffer };

function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onblocked = () => reject(new Error('Mes coiffures est ouvert dans un autre onglet.'));
    request.onerror = () => reject(request.error ?? new Error('Mes coiffures est indisponible dans ce navigateur.'));
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await connect();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode),
        request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new Error('Le navigateur a refusé l’enregistrement.'));
    });
  } finally {
    database.close();
  }
}
export async function saveHairstyle(style: Omit<Hairstyle, 'savedAt'>, set: StrandSet) {
  await run('readwrite', store =>
    store.put({
      ...style,
      savedAt: Date.now(),
      strands: encodeStrands(set),
    } satisfies StoredHairstyle),
  );
}
/** Enregistre un tampon MTS2 déjà encodé sans le requantifier (import identique au bit près). */
export async function importHairstyleRecord(style: Omit<Hairstyle, 'savedAt'>, strands: ArrayBuffer) {
  await run('readwrite', store =>
    store.put({
      ...style,
      savedAt: Date.now(),
      strands,
    } satisfies StoredHairstyle),
  );
}
export async function loadHairstyleRecord(id: string): Promise<(Hairstyle & { strands: ArrayBuffer }) | null> {
  const found = await run<StoredHairstyle | undefined>('readonly', store => store.get(id));
  return found ?? null;
}
export async function loadHairstyle(id: string): Promise<StrandSet | null> {
  const [found, { parseEpicStrands }] = await Promise.all([
    run<StoredHairstyle | undefined>('readonly', store => store.get(id)),
    import('./hair-strands'),
  ]);
  return found ? parseEpicStrands(found.strands) : null;
}
/** Les plus récentes d'abord, sans leurs mèches. */
export async function listHairstyles(): Promise<Hairstyle[]> {
  const all = await run<StoredHairstyle[]>('readonly', store => store.getAll());
  return all
    .map(({ id, name, base, savedAt, thumbnail }) => ({
      id,
      name,
      base,
      savedAt,
      thumbnail,
    }))
    .sort((a, b) => b.savedAt - a.savedAt);
}
export async function deleteHairstyle(id: string) {
  await run('readwrite', store => store.delete(id));
}

const listeners = new Set<() => void>();
/** La liste ou la coiffure portée a changé : la galerie se relit. */
export function hairstylesChanged() {
  for (const listener of listeners) listener();
}
export function onHairstylesChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

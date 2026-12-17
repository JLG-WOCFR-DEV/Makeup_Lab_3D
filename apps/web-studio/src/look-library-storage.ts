const DATABASE = 'makeup-lab-look-library';
const ENTRIES = 'entries',
  ARCHIVES = 'archives';
export const RECOVERY_ID = 'recovery';

export interface LibraryLook {
  id: string;
  title: string;
  savedAt: number;
  thumbnail?: ArrayBuffer | Blob;
  /** variant-compare-v1 (OP-08) : parenté locale entre l'original et ses variantes, hors projet `.makeup`. */
  lineage?: LibraryLineage;
}
export interface LibraryLineage {
  /** Identifiant commun à l'original et à ses variantes (celui de l'original). */
  family: string;
  role: 'original' | 'variant';
  /** Pour une variante : l'entrée de l'original. */
  parentId?: string;
}
type LibraryEntry = LibraryLook | { id: typeof RECOVERY_ID; savedAt: number; deleted: true };

export function libraryTitle(title: string) {
  const name = Array.from(title.trim()).slice(0, 140).join('');
  if (!name) throw new Error('Donnez un titre au look.');
  return name;
}

function connect() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(ENTRIES, { keyPath: 'id' });
      request.result.createObjectStore(ARCHIVES);
    };
    request.onblocked = () => reject(new Error('La galerie est utilisée dans un autre onglet.'));
    request.onerror = () => reject(request.error ?? new Error('La galerie locale est indisponible.'));
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
  });
}

// Les requêtes suivantes sont inscrites depuis les événements IndexedDB, y compris sur Safari.
async function libraryTransaction<T>(
  mode: IDBTransactionMode,
  work: (entries: IDBObjectStore, archives: IDBObjectStore, result: (value: T) => void) => void,
): Promise<T> {
  const database = await connect();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction([ENTRIES, ARCHIVES], mode);
      let value: T;
      transaction.oncomplete = () => resolve(value);
      transaction.onabort = () => reject(transaction.error ?? new Error('Le navigateur a annulé l’opération.'));
      try {
        work(transaction.objectStore(ENTRIES), transaction.objectStore(ARCHIVES), next => {
          value = next;
        });
      } catch (error) {
        reject(error);
        transaction.abort();
      }
    });
  } finally {
    database.close();
  }
}

export function listLibraryLooks() {
  return libraryTransaction<LibraryLook[]>('readonly', (entries, _, result) => {
    const request = entries.getAll();
    request.onsuccess = () =>
      result(
        (request.result as LibraryEntry[])
          .filter((entry): entry is LibraryLook => !('deleted' in entry))
          .sort((a, b) => b.savedAt - a.savedAt),
      );
  });
}

export async function saveLibraryLook(
  title: string,
  bytes: Uint8Array,
  thumbnail?: Blob,
  lineage?: LibraryLineage | ((id: string) => LibraryLineage),
) {
  const name = libraryTitle(title);
  const id = crypto.randomUUID();
  // Les octets PNG évitent le stockage externe des Blob exigé par certaines versions de WebKit.
  const look: LibraryLook = {
    id,
    title: name,
    savedAt: Date.now(),
    thumbnail: await thumbnail?.arrayBuffer(),
    ...(lineage ? { lineage: typeof lineage === 'function' ? lineage(id) : lineage } : {}),
  };
  return libraryTransaction<LibraryLook>('readwrite', (entries, archives, result) => {
    entries.add(look);
    archives.add(bytes.slice().buffer, look.id);
    result(look);
  });
}

export function saveRecoveryLook(title: string, bytes: Uint8Array, startedAt: number) {
  const look: LibraryLook = { id: RECOVERY_ID, title: libraryTitle(title), savedAt: startedAt };
  return libraryTransaction<boolean>('readwrite', (entries, archives, result) => {
    const request = entries.get(RECOVERY_ID);
    request.onsuccess = () => {
      // Une écriture terminée en retard dans un autre onglet ne remplace pas une capture plus récente.
      if (request.result?.savedAt >= startedAt) {
        result(false);
        return;
      }
      entries.put(look);
      archives.put(bytes.slice().buffer, RECOVERY_ID);
      result(true);
    };
  });
}

export function readLibraryLook(look: LibraryLook) {
  return libraryTransaction<ArrayBuffer | null>('readonly', (entries, archives, result) => {
    const entry = entries.get(look.id);
    entry.onsuccess = () => {
      if (entry.result?.savedAt !== look.savedAt) {
        result(null);
        return;
      }
      const file = archives.get(look.id);
      file.onsuccess = () => result(file.result instanceof ArrayBuffer ? file.result : null);
    };
  });
}

export function renameLibraryLook(id: string, title: string) {
  const name = libraryTitle(title);
  return libraryTransaction<boolean>('readwrite', (entries, _, result) => {
    const request = entries.get(id);
    request.onsuccess = () => {
      if (!request.result || id === RECOVERY_ID) {
        result(false);
        return;
      }
      entries.put({ ...request.result, title: name });
      result(true);
    };
  });
}

export function duplicateLibraryLook(look: LibraryLook) {
  const id = crypto.randomUUID();
  const title = libraryTitle(`${Array.from(look.title).slice(0, 132).join('')} (copie)`);
  return libraryTransaction<boolean>('readwrite', (entries, archives, result) => {
    const request = entries.get(look.id);
    request.onsuccess = () => {
      if (!request.result || request.result.savedAt !== look.savedAt || look.id === RECOVERY_ID) {
        result(false);
        return;
      }
      const file = archives.get(look.id);
      file.onsuccess = () => {
        if (!(file.result instanceof ArrayBuffer)) {
          result(false);
          return;
        }
        // Une copie n'hérite pas de la parenté : elle n'est ni l'original ni la variante d'un essai.
        const { lineage: _lineage, ...copied } = request.result as LibraryLook;
        entries.add({ ...copied, id, title, savedAt: Date.now() });
        archives.add(file.result, id);
        result(true);
      };
    };
  });
}

export function deleteLibraryLook(look: LibraryLook) {
  return libraryTransaction<boolean>('readwrite', (entries, archives, result) => {
    const request = entries.get(look.id);
    request.onsuccess = () => {
      if (request.result?.savedAt !== look.savedAt) {
        result(false);
        return;
      }
      // Garde la date de suppression pour refuser les captures déjà en cours dans un autre onglet.
      if (look.id === RECOVERY_ID)
        entries.put({ id: RECOVERY_ID, savedAt: Math.max(Date.now(), look.savedAt + 1), deleted: true });
      else entries.delete(look.id);
      archives.delete(look.id);
      result(true);
    };
  });
}

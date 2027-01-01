const DATABASE = 'makeup-lab-projects',
  STORE = 'studies',
  CURRENT = 'current';
export const LEGACY_STORAGE_KEY = 'makeup-lab.look.v0.1';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB indisponible.'));
    request.onblocked = () => reject(new Error('Fermez les autres fenêtres du studio pour ouvrir le stockage.'));
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
  });
}

/** Resolve only after transaction commit, so a failed write preserves the old study. */
export async function writeLocalProject(bytes: Uint8Array, key = CURRENT) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, 'readwrite');
      transaction
        .objectStore(STORE)
        .put({ format: 'makeup-project-v1', savedAt: new Date().toISOString(), data: bytes.slice().buffer }, key);
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () =>
        reject(transaction.error ?? new Error('L’étude n’a pas pu être enregistrée.'));
    });
  } finally {
    database.close();
  }
}

export async function readLocalProject(key = CURRENT): Promise<Uint8Array | null> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, 'readonly'),
        request = transaction.objectStore(STORE).get(key);
      request.onerror = () => reject(request.error);
      transaction.onabort = () => reject(transaction.error);
      request.onsuccess = () => {
        if (request.result === undefined) {
          resolve(null);
          return;
        }
        const record = request.result;
        if (record?.format !== 'makeup-project-v1' || !(record.data instanceof ArrayBuffer)) {
          reject(new Error('Sauvegarde locale inconnue.'));
          return;
        }
        resolve(new Uint8Array(record.data));
      };
    });
  } finally {
    database.close();
  }
}

/** Only isolated proof copies may be removed through this helper. */
export async function removeProofProject(key: string) {
  if (!key.startsWith('proof-')) throw new Error('Suppression réservée aux copies de vérification.');
  await removeProject(key);
}
/** Étude d'« Enregistrer » : réservé à « Réinitialiser par défaut », qui l'a d'abord rangée dans Mes looks. */
export const removeLocalProject = () => removeProject(CURRENT);
async function removeProject(key: string) {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).delete(key);
      transaction.oncomplete = () => resolve();
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function restoreLocalProject() {
  let storageError: unknown,
    data: Uint8Array | null = null;
  try {
    data = await readLocalProject();
  } catch (error) {
    storageError = error;
  }
  if (data) {
    const { decodeProject } = await import('../../../packages/project-io/src/archive');
    return { project: await decodeProject(data), legacy: false };
  }
  // Preserve the historical entry until the user explicitly saves the migrated study.
  const old = localStorage.getItem(LEGACY_STORAGE_KEY);
  if (old) {
    const { openProject } = await import('../../../packages/project-io/src/archive');
    return { project: await openProject(new TextEncoder().encode(old)), legacy: true };
  }
  if (storageError) throw storageError;
  return null;
}

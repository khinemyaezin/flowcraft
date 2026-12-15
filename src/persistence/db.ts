import type { DiagramDocument } from '@/core/types';

const DB_NAME = 'flowcraft';
const DB_VERSION = 1;
const STORE = 'documents';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open local storage.'));
  });
  return dbPromise;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Local storage request failed.'));
  });
}

export async function getAllDocuments(): Promise<DiagramDocument[]> {
  const db = await openDb();
  const transaction = db.transaction(STORE, 'readonly');
  const store = transaction.objectStore(STORE);
  const documents = await requestToPromise(store.getAll() as IDBRequest<DiagramDocument[]>);
  return documents.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getDocument(id: string): Promise<DiagramDocument | undefined> {
  const db = await openDb();
  const transaction = db.transaction(STORE, 'readonly');
  const store = transaction.objectStore(STORE);
  return requestToPromise(store.get(id) as IDBRequest<DiagramDocument | undefined>);
}

export async function saveDocument(document: DiagramDocument): Promise<void> {
  const db = await openDb();
  const transaction = db.transaction(STORE, 'readwrite');
  const store = transaction.objectStore(STORE);
  await requestToPromise(store.put(document));
}

export async function removeDocument(id: string): Promise<void> {
  const db = await openDb();
  const transaction = db.transaction(STORE, 'readwrite');
  const store = transaction.objectStore(STORE);
  await requestToPromise(store.delete(id));
}

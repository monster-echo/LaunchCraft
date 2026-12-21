import type { ListingProject, StoreTemplate } from '../types/storeListing';

const DB_NAME = 'launchcraft_studio_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

export const PROJECTS_STORAGE_KEY = 'launchcraft_projects_v1';
export const TEMPLATES_STORAGE_KEY = 'launchcraft_custom_templates_v1';

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openStudioDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openStudioDb();
  if (!db) return null;

  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openStudioDb();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function readLocalFallback<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalFallback<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export async function loadStoredProjects(
  fallback: ListingProject[]
): Promise<ListingProject[]> {
  const fromIdb = await idbGet<ListingProject[]>(PROJECTS_STORAGE_KEY);
  if (Array.isArray(fromIdb) && fromIdb.length > 0) {
    return fromIdb;
  }

  // Seamless one-time migration from legacy localStorage if present
  const fromLocal = readLocalFallback<ListingProject[]>(PROJECTS_STORAGE_KEY);
  if (Array.isArray(fromLocal) && fromLocal.length > 0) {
    await idbSet(PROJECTS_STORAGE_KEY, fromLocal);
    return fromLocal;
  }

  return fallback;
}

export async function saveStoredProjects(projects: ListingProject[]): Promise<boolean> {
  const savedToIdb = await idbSet(PROJECTS_STORAGE_KEY, projects);
  return savedToIdb || writeLocalFallback(PROJECTS_STORAGE_KEY, projects);
}

function templateKey(owner: string) {
  return owner === 'guest' ? TEMPLATES_STORAGE_KEY : TEMPLATES_STORAGE_KEY + ':' + owner;
}

export async function loadStoredTemplates(
  fallback: StoreTemplate[], owner = 'guest'
): Promise<StoreTemplate[]> {
  const fromIdb = await idbGet<StoreTemplate[]>(templateKey(owner));
  if (Array.isArray(fromIdb)) {
    return fromIdb;
  }

  const fromLocal = readLocalFallback<StoreTemplate[]>(templateKey(owner));
  if (Array.isArray(fromLocal)) {
    await idbSet(templateKey(owner), fromLocal);
    return fromLocal;
  }

  return fallback;
}

export async function saveStoredTemplates(templates: StoreTemplate[], owner = 'guest'): Promise<void> {
  const savedToIdb = await idbSet(templateKey(owner), templates);
  if (!savedToIdb) {
    writeLocalFallback(templateKey(owner), templates);
  }
}

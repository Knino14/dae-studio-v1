// IndexedDB storage: projects, layer bitmaps (PNG blobs) and small key/value data.
import type { ProjectMeta } from "./types";

const DB_NAME = "dae-studio";
const DB_VERSION = 1;
let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects", { keyPath: "id" });
        if (!db.objectStoreNames.contains("layers")) db.createObjectStore("layers");
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function wrap<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await open();
  return wrap(db.transaction("kv").objectStore("kv").get(key)) as Promise<T | undefined>;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const db = await open();
  const tx = db.transaction("kv", "readwrite");
  tx.objectStore("kv").put(value, key);
  await done(tx);
}

export async function listProjects(): Promise<ProjectMeta[]> {
  const db = await open();
  const all = (await wrap(db.transaction("projects").objectStore("projects").getAll())) as ProjectMeta[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<ProjectMeta | undefined> {
  const db = await open();
  return wrap(db.transaction("projects").objectStore("projects").get(id)) as Promise<ProjectMeta | undefined>;
}

export const layerKey = (projectId: string, layerId: string) => `${projectId}:${layerId}`;

export async function getLayerBlob(projectId: string, layerId: string): Promise<Blob | undefined> {
  const db = await open();
  return wrap(db.transaction("layers").objectStore("layers").get(layerKey(projectId, layerId))) as Promise<
    Blob | undefined
  >;
}

/** Writes the project record and the given layer bitmaps, and drops bitmaps of removed layers. */
export async function putProject(meta: ProjectMeta, blobs: Map<string, Blob>): Promise<void> {
  const db = await open();
  const tx = db.transaction(["projects", "layers"], "readwrite");
  const layers = tx.objectStore("layers");
  for (const [layerId, blob] of blobs) layers.put(blob, layerKey(meta.id, layerId));
  const keep = new Set(meta.layers.map((l) => layerKey(meta.id, l.id)));
  const range = IDBKeyRange.bound(`${meta.id}:`, `${meta.id}:\uffff`);
  const keysReq = layers.getAllKeys(range);
  keysReq.onsuccess = () => {
    for (const k of keysReq.result) if (!keep.has(String(k))) layers.delete(k);
  };
  tx.objectStore("projects").put(meta);
  await done(tx);
}

export async function patchProject(id: string, patch: Partial<ProjectMeta>): Promise<void> {
  const db = await open();
  const tx = db.transaction("projects", "readwrite");
  const store = tx.objectStore("projects");
  const req = store.get(id);
  req.onsuccess = () => {
    if (req.result) store.put({ ...(req.result as ProjectMeta), ...patch });
  };
  await done(tx);
}

export async function removeProject(id: string): Promise<void> {
  const db = await open();
  const tx = db.transaction(["projects", "layers"], "readwrite");
  tx.objectStore("projects").delete(id);
  tx.objectStore("layers").delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`));
  await done(tx);
}

export async function clearAll(): Promise<void> {
  const db = await open();
  const tx = db.transaction(["projects", "layers"], "readwrite");
  tx.objectStore("projects").clear();
  tx.objectStore("layers").clear();
  await done(tx);
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (!navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate();
  return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
}

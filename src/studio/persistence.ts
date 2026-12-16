// Local persistence (IndexedDB) and the silent background backup agent.
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { useSyncExternalStore } from "react";
import { getLayerBlob, getProject, kvGet, kvSet, putProject, removeProject } from "./db";
import { StudioEngine } from "./engine";
import { getSettings } from "./settings";
import { uid, type PaperTexture, type ProjectMeta } from "./types";

export function canvasToBlob(c: HTMLCanvasElement, type = "image/png", quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo codificar la imagen"))), type, quality);
  });
}

export async function decodeImage(blob: Blob): Promise<CanvasImageSource & { width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(blob);
    } catch {
      /* fall through to <img> decoding */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
}

export interface NewProjectOptions {
  name: string;
  width: number;
  height: number;
  dpi: number;
  background: string;
  paper: PaperTexture;
}

export async function createProject(o: NewProjectOptions): Promise<ProjectMeta> {
  const layerId = uid();
  const now = Date.now();
  const meta: ProjectMeta = {
    id: uid(),
    name: o.name,
    width: o.width,
    height: o.height,
    dpi: o.dpi,
    background: o.background,
    paper: o.paper,
    layers: [{ id: layerId, name: "Capa 1", visible: true, opacity: 1, blend: "normal", alphaLock: false, clip: false }],
    activeLayerId: layerId,
    createdAt: now,
    updatedAt: now,
    syncedAt: 0,
  };
  await putProject(meta, new Map());
  return meta;
}

export async function openEngine(id: string): Promise<StudioEngine | null> {
  const meta = await getProject(id);
  if (!meta) return null;
  const bitmaps = new Map<string, CanvasImageSource>();
  for (const l of meta.layers) {
    const blob = await getLayerBlob(id, l.id);
    if (blob) bitmaps.set(l.id, await decodeImage(blob));
  }
  const engine = new StudioEngine(meta, bitmaps);
  for (const b of bitmaps.values()) if ("close" in b && typeof b.close === "function") b.close();
  return engine;
}

// ───────────── backup status (tiny header dot) ─────────────
export type BackupState = "saved" | "pending" | "saving" | "error";
let backupState: BackupState = "saved";
let lastSavedAt = 0;
const statusListeners = new Set<() => void>();
function setBackupState(s: BackupState) {
  backupState = s;
  if (s === "saved") lastSavedAt = Date.now();
  statusListeners.forEach((l) => l());
}
const subscribeStatus = (cb: () => void) => {
  statusListeners.add(cb);
  return () => {
    statusListeners.delete(cb);
  };
};
export function useBackupState(): BackupState {
  return useSyncExternalStore(subscribeStatus, () => backupState, () => "saved" as BackupState);
}
export function useLastSavedAt(): number {
  return useSyncExternalStore(subscribeStatus, () => lastSavedAt, () => 0);
}

let saveChain: Promise<void> = Promise.resolve();

/** Writes changed layers, the project record and a thumbnail. Never shows UI. */
export function saveEngine(engine: StudioEngine): Promise<void> {
  saveChain = saveChain.then(async () => {
    if (!engine.dirty) return;
    if (engine.busy) {
      setBackupState("pending");
      return;
    }
    setBackupState("saving");
    engine.dirty = false;
    const dirtyLayers = engine.layers.filter((l) => l.dirty);
    try {
      const blobs = new Map<string, Blob>();
      for (const l of dirtyLayers) {
        l.dirty = false;
        blobs.set(l.id, await canvasToBlob(l.canvas));
      }
      const scale = Math.min(1, 480 / Math.max(engine.width, engine.height));
      const flat = engine.flatten({ background: true, paper: true, scale, keepPending: true });
      const thumb = await canvasToBlob(flat, "image/jpeg", 0.82);
      flat.width = 0;
      const meta = engine.toMeta(Date.now());
      meta.thumb = thumb;
      await putProject(meta, blobs);
      setBackupState(engine.dirty ? "pending" : "saved");
      if (!engine.dirty) savedListeners.forEach((l) => l(engine.id));
    } catch (err) {
      console.error("[Dae-Studio] copia local fallida", err);
      for (const l of dirtyLayers) l.dirty = true;
      engine.dirty = true;
      setBackupState("error");
    }
  });
  return saveChain;
}

const savedListeners = new Set<(id: string) => void>();
export function onProjectSaved(cb: (id: string) => void) {
  savedListeners.add(cb);
  return () => {
    savedListeners.delete(cb);
  };
}

const SNAPSHOT_INTERVAL = 5 * 60 * 1000;

/** Silent "secret agent": snapshots every 5 minutes, when the app is hidden, and shortly after edits. */
export class BackupAgent {
  private idle = 0;
  private interval = 0;
  constructor(private engine: StudioEngine) {}

  start() {
    this.engine.onDirty = () => {
      if (!getSettings().autoBackup) return;
      setBackupState("pending");
      clearTimeout(this.idle);
      this.idle = window.setTimeout(this.snapshot, 2500);
    };
    this.interval = window.setInterval(this.snapshot, SNAPSHOT_INTERVAL);
    document.addEventListener("visibilitychange", this.onHide);
    window.addEventListener("pagehide", this.snapshot);
    setBackupState(this.engine.dirty ? "pending" : "saved");
  }

  private onHide = () => {
    if (document.visibilityState === "hidden") this.snapshot();
  };

  private snapshot = () => {
    if (!getSettings().autoBackup) return;
    void saveEngine(this.engine);
  };

  /** Stops the agent and writes a final snapshot (always, even with auto-backup off). */
  async stop() {
    clearTimeout(this.idle);
    clearInterval(this.interval);
    document.removeEventListener("visibilitychange", this.onHide);
    window.removeEventListener("pagehide", this.snapshot);
    this.engine.onDirty = null;
    this.engine.commitPending();
    await saveEngine(this.engine);
  }
}

// ───────────── .daestudio packages ─────────────
interface Manifest {
  format: "daestudio";
  version: 1;
  meta: Omit<ProjectMeta, "thumb">;
}

export async function buildPackage(id: string): Promise<Blob | null> {
  const meta = await getProject(id);
  if (!meta) return null;
  const { thumb, ...rest } = meta;
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  const manifest: Manifest = { format: "daestudio", version: 1, meta: rest };
  files["manifest.json"] = [strToU8(JSON.stringify(manifest)), { level: 0 }];
  for (const l of meta.layers) {
    const blob = await getLayerBlob(id, l.id);
    if (blob) files[`layers/${l.id}.png`] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
  }
  if (thumb) files["thumb.jpg"] = [new Uint8Array(await thumb.arrayBuffer()), { level: 0 }];
  const zipped = zipSync(files);
  return new Blob([zipped.slice().buffer], { type: "application/octet-stream" });
}

export async function importPackage(
  data: Uint8Array,
  opts: { keepId: boolean; stamp?: { updatedAt: number; syncedAt: number } },
): Promise<ProjectMeta> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data);
  } catch {
    throw new Error("El archivo no es un proyecto de Dae-Studio válido");
  }
  const rawManifest = files["manifest.json"];
  if (!rawManifest) throw new Error("El archivo no es un proyecto de Dae-Studio válido");
  const manifest = JSON.parse(strFromU8(rawManifest)) as Manifest;
  if (manifest.format !== "daestudio" || !manifest.meta?.layers) {
    throw new Error("El archivo no es un proyecto de Dae-Studio válido");
  }
  const now = Date.now();
  const meta: ProjectMeta = {
    ...manifest.meta,
    id: opts.keepId ? manifest.meta.id : uid(),
    updatedAt: opts.stamp?.updatedAt ?? now,
    syncedAt: opts.stamp?.syncedAt ?? 0,
  };
  const blobs = new Map<string, Blob>();
  for (const l of meta.layers) {
    const png = files[`layers/${l.id}.png`];
    if (png) blobs.set(l.id, new Blob([png.slice().buffer], { type: "image/png" }));
  }
  const thumb = files["thumb.jpg"];
  if (thumb) meta.thumb = new Blob([thumb.slice().buffer], { type: "image/jpeg" });
  await putProject(meta, blobs);
  return meta;
}

export async function duplicateProject(id: string): Promise<ProjectMeta | null> {
  const pkg = await buildPackage(id);
  if (!pkg) return null;
  const meta = await importPackage(new Uint8Array(await pkg.arrayBuffer()), { keepId: false });
  const copy = { ...meta, name: `${meta.name} copia`, createdAt: Date.now() };
  await putProject(copy, new Map());
  return copy;
}

// ───────────── deletion (with cloud tombstones) ─────────────
export async function deleteProject(id: string): Promise<void> {
  const meta = await getProject(id);
  await removeProject(id);
  if (meta && meta.syncedAt > 0) {
    const list = (await kvGet<string[]>("deleted")) ?? [];
    if (!list.includes(id)) await kvSet("deleted", [...list, id]);
  }
}

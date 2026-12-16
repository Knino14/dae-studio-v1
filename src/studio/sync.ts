// Cloud sync: quietly mirrors local artworks to the artist's account whenever online.
import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getUser, onUserChange } from "./account";
import { getProject, kvGet, kvSet, listProjects, patchProject, removeProject } from "./db";
import { buildPackage, importPackage, onProjectSaved } from "./persistence";
import { getSettings } from "./settings";

export type SyncState = "signed-out" | "offline" | "idle" | "syncing" | "error" | "paused";
interface SyncInfo {
  state: SyncState;
  lastSync: number;
  pending: number;
}
let info: SyncInfo = { state: "signed-out", lastSync: 0, pending: 0 };
const SERVER_INFO: SyncInfo = { state: "signed-out", lastSync: 0, pending: 0 };
const listeners = new Set<() => void>();
const changeListeners = new Set<() => void>();

function set(patch: Partial<SyncInfo>) {
  info = { ...info, ...patch };
  listeners.forEach((l) => l());
}

export function useSyncInfo(): SyncInfo {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => info,
    () => SERVER_INFO,
  );
}

/** Fires when sync added, replaced or removed a local artwork (the gallery refreshes). */
export function onLibraryChange(cb: () => void) {
  changeListeners.add(cb);
  return () => {
    changeListeners.delete(cb);
  };
}

let running = false;
let again = false;
let openProjectId: string | null = null;
let timer = 0;

export function setOpenProject(id: string | null) {
  openProjectId = id;
}

export function queueSync(delay = 4000) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void syncNow(), delay);
}

export async function syncNow(): Promise<void> {
  const user = getUser();
  if (!user) return set({ state: "signed-out", pending: 0 });
  if (!getSettings().cloudSync) return set({ state: "paused" });
  if (!navigator.onLine) return set({ state: "offline" });
  if (running) {
    again = true;
    return;
  }
  running = true;
  set({ state: "syncing" });
  let libraryChanged = false;
  let failed = false;
  try {
    const bucket = supabase.storage.from("artworks");
    // 1. Deletions made on this device.
    const tombstones = (await kvGet<string[]>("deleted")) ?? [];
    const left: string[] = [];
    for (const id of tombstones) {
      const { error } = await supabase
        .from("artworks")
        .update({ deleted: true, modified_ms: Date.now(), updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) left.push(id);
      else void bucket.remove([`${user.id}/${id}.daestudio`]);
    }
    if (tombstones.length) await kvSet("deleted", left);

    // 2. What the cloud has.
    const { data: remote, error } = await supabase
      .from("artworks")
      .select("id, modified_ms, storage_path, deleted")
      .order("id")
      .limit(1000);
    if (error) throw error;
    const remoteById = new Map((remote ?? []).map((r) => [r.id, r]));

    // 3. Pull newer or missing artworks; apply remote deletions.
    for (const r of remote ?? []) {
      const local = await getProject(r.id);
      if (r.deleted) {
        if (local && local.syncedAt > 0 && local.updatedAt <= r.modified_ms && r.id !== openProjectId) {
          await removeProject(r.id);
          libraryChanged = true;
        }
        continue;
      }
      if (r.id === openProjectId) continue;
      if (local && local.updatedAt >= r.modified_ms) continue;
      const dl = await bucket.download(r.storage_path);
      if (dl.error || !dl.data) {
        failed = true;
        continue;
      }
      try {
        await importPackage(new Uint8Array(await dl.data.arrayBuffer()), {
          keepId: true,
          stamp: { updatedAt: r.modified_ms, syncedAt: r.modified_ms },
        });
        libraryChanged = true;
      } catch {
        failed = true;
      }
    }

    // 4. Push local changes.
    const locals = await listProjects();
    let pending = 0;
    for (const p of locals) {
      const r = remoteById.get(p.id);
      if (p.updatedAt <= p.syncedAt) continue;
      if (r && !r.deleted && r.modified_ms >= p.updatedAt) continue;
      const pkg = await buildPackage(p.id);
      if (!pkg) continue;
      const path = `${user.id}/${p.id}.daestudio`;
      const up = await bucket.upload(path, pkg, { upsert: true, contentType: "application/octet-stream" });
      if (up.error) {
        failed = true;
        pending++;
        continue;
      }
      const row = await supabase.from("artworks").upsert({
        id: p.id,
        user_id: user.id,
        name: p.name,
        width: p.width,
        height: p.height,
        modified_ms: p.updatedAt,
        storage_path: path,
        size_bytes: pkg.size,
        deleted: false,
        updated_at: new Date().toISOString(),
      });
      if (row.error) {
        failed = true;
        pending++;
        continue;
      }
      // Only mark as synced if nothing changed locally while uploading.
      const now = await getProject(p.id);
      if (now && now.updatedAt === p.updatedAt) await patchProject(p.id, { syncedAt: p.updatedAt });
      else pending++;
    }
    set({ state: failed ? "error" : "idle", lastSync: failed ? info.lastSync : Date.now(), pending });
  } catch (err) {
    console.error("[Dae-Studio] sincronización fallida", err);
    set({ state: navigator.onLine ? "error" : "offline" });
  } finally {
    running = false;
    if (libraryChanged) changeListeners.forEach((l) => l());
    if (again) {
      again = false;
      queueSync(1500);
    }
  }
}

let started = false;
/** Wires the triggers: sign-in, coming back online, local saves and a 5-minute heartbeat. */
export function startSync() {
  if (started) return;
  started = true;
  onUserChange((u) => {
    if (u) queueSync(500);
    else set({ state: "signed-out", pending: 0 });
  });
  window.addEventListener("online", () => queueSync(1000));
  window.addEventListener("offline", () => {
    if (getUser()) set({ state: "offline" });
  });
  onProjectSaved(() => {
    // A local snapshot is waiting to be uploaded: the status dot must not claim "synced" yet.
    if (getUser() && getSettings().cloudSync) set({ pending: Math.max(1, info.pending) });
    queueSync(6000);
  });
  // Pick up work done on the other device whenever the app comes back to the front.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") queueSync(800);
  });
  window.addEventListener("focus", () => queueSync(800));
  window.setInterval(() => {
    if (document.visibilityState === "visible") void syncNow();
  }, 5 * 60 * 1000);
  if (getUser()) queueSync(500);
}

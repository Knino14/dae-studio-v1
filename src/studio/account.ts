// Account state (email sign-in) and the artist profile (display name + avatar).
import { useSyncExternalStore } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { kvGet, kvSet } from "./db";
import { ctx2d, makeCanvas } from "./types";
import { decodeImage, canvasToBlob } from "./persistence";

export interface Profile {
  displayName: string;
  avatarPath: string | null;
  avatarUrl: string | null;
}

interface AccountState {
  ready: boolean;
  user: User | null;
  profile: Profile | null;
}

let state: AccountState = { ready: false, user: null, profile: null };
const SERVER_STATE: AccountState = { ready: false, user: null, profile: null };
const listeners = new Set<() => void>();
const userListeners = new Set<(u: User | null) => void>();
let started = false;
let avatarObjectUrl: string | null = null;

function set(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function onUserChange(cb: (u: User | null) => void) {
  userListeners.add(cb);
  return () => {
    userListeners.delete(cb);
  };
}

export function getUser(): User | null {
  return state.user;
}

function setAvatarBlob(blob: Blob | null): string | null {
  if (avatarObjectUrl) URL.revokeObjectURL(avatarObjectUrl);
  avatarObjectUrl = blob ? URL.createObjectURL(blob) : null;
  return avatarObjectUrl;
}

async function loadProfile(user: User) {
  const cacheKey = `profile:${user.id}`;
  const cached = await kvGet<{ displayName: string; avatarPath: string | null; avatar?: Blob }>(cacheKey).catch(
    () => undefined,
  );
  if (cached && state.user?.id === user.id) {
    set({
      profile: {
        displayName: cached.displayName,
        avatarPath: cached.avatarPath,
        avatarUrl: setAvatarBlob(cached.avatar ?? null),
      },
    });
  }
  if (!navigator.onLine) return;
  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, avatar_path")
    .eq("id", user.id)
    .maybeSingle();
  if (error || state.user?.id !== user.id) return;
  const displayName = data?.display_name ?? "";
  const avatarPath = data?.avatar_path ?? null;
  let avatar: Blob | undefined = cached?.avatarPath === avatarPath ? cached?.avatar : undefined;
  if (avatarPath && !avatar) {
    const dl = await supabase.storage.from("artworks").download(avatarPath);
    if (dl.data) avatar = dl.data;
  }
  if (state.user?.id !== user.id) return;
  set({ profile: { displayName, avatarPath, avatarUrl: setAvatarBlob(avatar ?? null) } });
  await kvSet(cacheKey, { displayName, avatarPath, ...(avatar ? { avatar } : {}) }).catch(() => {});
}

/** Starts listening to the session. Safe to call more than once. */
export function startAccount() {
  if (started) return;
  started = true;
  const apply = (user: User | null) => {
    const changed = user?.id !== state.user?.id || !state.ready;
    set({ ready: true, user, ...(changed ? { profile: null } : {}) });
    if (changed) {
      userListeners.forEach((l) => l(user));
      if (user) void loadProfile(user);
    }
  };
  supabase.auth.onAuthStateChange((_event, session) => {
    // Defer: calling the client from inside this callback can deadlock it.
    setTimeout(() => apply(session?.user ?? null), 0);
  });
  void supabase.auth.getSession().then(({ data }) => apply(data.session?.user ?? null));
}

export function useAccount(): AccountState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => SERVER_STATE,
  );
}

export async function saveDisplayName(name: string): Promise<void> {
  const user = state.user;
  if (!user) throw new Error("Inicia sesión para editar tu perfil");
  const displayName = name.trim().slice(0, 60);
  const { error } = await supabase
    .from("profiles")
    .upsert({ id: user.id, display_name: displayName, updated_at: new Date().toISOString() });
  if (error) throw new Error("No se pudo guardar el nombre");
  await loadProfile(user);
}

export async function saveAvatar(file: File): Promise<void> {
  const user = state.user;
  if (!user) throw new Error("Inicia sesión para editar tu perfil");
  if (!file.type.startsWith("image/")) throw new Error("Elige una imagen");
  const img = await decodeImage(file);
  const side = Math.min(img.width, img.height);
  const c = makeCanvas(256, 256);
  ctx2d(c).drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  const blob = await canvasToBlob(c, "image/jpeg", 0.88);
  const path = `${user.id}/avatar-${Date.now()}.jpg`;
  const up = await supabase.storage.from("artworks").upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (up.error) throw new Error("No se pudo subir la foto");
  const old = state.profile?.avatarPath;
  const { error } = await supabase
    .from("profiles")
    .upsert({
      id: user.id,
      display_name: state.profile?.displayName ?? "",
      avatar_path: path,
      updated_at: new Date().toISOString(),
    });
  if (error) throw new Error("No se pudo guardar la foto");
  if (old && old !== path) void supabase.storage.from("artworks").remove([old]);
  await loadProfile(user);
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

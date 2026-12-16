import { useSyncExternalStore } from "react";
import { kvGet, kvSet } from "./db";

export interface Settings {
  theme: "dark" | "light";
  handed: "right" | "left";
  /** auto: real pressure when the pen reports it, simulated otherwise. */
  pressureMode: "auto" | "simulated" | "real";
  /** 0..1, higher = lighter touch reaches full pressure sooner. */
  pressureSensitivity: number;
  /** 0..1, how much drawing speed thins the stroke when pressure is simulated. */
  velocityInfluence: number;
  taperStart: number;
  taperEnd: number;
  fingerDraw: "auto" | "always" | "never";
  palmRejection: boolean;
  twoFingerUndo: boolean;
  threeFingerRedo: boolean;
  rotateGesture: boolean;
  longPressEyedropper: boolean;
  quickShape: boolean;
  autoBackup: boolean;
  cloudSync: boolean;
  /** Unlocked only by redeeming MiYunzu; persisted on this device. */
  miyunzuUnlocked: boolean;
  wallpaperSource: "none" | "miyunzu" | "custom";
  /** 0.04..0.85: lower values keep the interface quieter and more legible. */
  wallpaperOpacity: number;
  /** Changes whenever the custom image is replaced, even if the source stays custom. */
  wallpaperRevision: number;
  onboarded: boolean;
  accountPrompted: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  handed: "right",
  pressureMode: "auto",
  pressureSensitivity: 0.5,
  velocityInfluence: 0.6,
  taperStart: 0.5,
  taperEnd: 0.6,
  fingerDraw: "auto",
  palmRejection: true,
  twoFingerUndo: true,
  threeFingerRedo: true,
  rotateGesture: true,
  longPressEyedropper: true,
  quickShape: true,
  autoBackup: true,
  cloudSync: true,
  miyunzuUnlocked: false,
  wallpaperSource: "none",
  wallpaperOpacity: 0.18,
  wallpaperRevision: 0,
  onboarded: false,
  accountPrompted: false,
};

let current: Settings = DEFAULT_SETTINGS;
const listeners = new Set<() => void>();

/** Prevents a saved or stale wallpaper selection from bypassing the gift unlock. */
export function normalizeSettings(saved?: Partial<Settings>): Settings {
  const merged = { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
  if (merged.wallpaperSource === "miyunzu" && !merged.miyunzuUnlocked) merged.wallpaperSource = "none";
  return merged;
}

export async function loadSettings(): Promise<Settings> {
  try {
    const saved = await kvGet<Partial<Settings>>("settings");
    current = normalizeSettings(saved);
  } catch {
    current = DEFAULT_SETTINGS;
  }
  listeners.forEach((l) => l());
  return current;
}

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  listeners.forEach((l) => l());
  void kvSet("settings", current).catch(() => {});
}

export function useSettings(): Settings {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => DEFAULT_SETTINGS,
  );
}

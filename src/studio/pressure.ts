// Pressure pipeline: real pen pressure when the hardware reports it, otherwise a
// velocity-based simulation, plus entry/exit taper curves.
import { clamp } from "./types";

export type PressureMode = "auto" | "simulated" | "real";

/**
 * Generic styluses, fingers and mice report a constant pressure (0, 0.5 or 1).
 * Only a pen that reports something else has a real pressure sensor.
 */
export function hasRealPressure(pointerType: string, pressure: number): boolean {
  if (pointerType !== "pen") return false;
  return pressure > 0 && pressure < 1 && Math.abs(pressure - 0.5) > 0.004;
}

export function useSimulatedPressure(mode: PressureMode, realSeen: boolean): boolean {
  if (mode === "simulated") return true;
  if (mode === "real") return false;
  return !realSeen;
}

/** speed in screen px per ms. Faster strokes get thinner. */
export function simulatedPressure(speed: number, influence: number): number {
  const v = clamp(speed / 2.2, 0, 1);
  const eased = v * v * (3 - 2 * v);
  return clamp(1 - influence * 0.75 * eased, 0.12, 1);
}

/** sensitivity 0..1: 0.5 is linear, higher reaches full pressure with a lighter touch. */
export function pressureCurve(p: number, sensitivity: number): number {
  const gamma = Math.pow(2, (0.5 - sensitivity) * 3);
  return clamp(Math.pow(clamp(p, 0, 1), gamma), 0, 1);
}

const smooth = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

/** Multiplier 0..1 for a stamp at `d` along a stroke of `total` length. */
export function taperFactor(d: number, total: number, taperIn: number, taperOut: number, applyOut: boolean): number {
  const MIN = 0.06;
  let f = 1;
  if (taperIn > 0) f *= MIN + (1 - MIN) * smooth(d / taperIn);
  if (applyOut && taperOut > 0) f *= MIN + (1 - MIN) * smooth((total - d) / taperOut);
  return f;
}

/** Taper length in canvas px for a 0..1 setting and a brush size. */
export function taperLength(setting: number, size: number): number {
  return setting <= 0 ? 0 : setting * Math.max(10, size * 5);
}

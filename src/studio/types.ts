export type BlendMode =
  | "normal"
  | "multiply"
  | "screen"
  | "overlay"
  | "add"
  | "soft-light"
  | "darken"
  | "difference";

export const BLEND_LABELS: Record<BlendMode, string> = {
  normal: "Normal",
  multiply: "Multiplicar",
  screen: "Trama",
  overlay: "Superponer",
  add: "Añadir",
  "soft-light": "Luz suave",
  darken: "Oscurecer",
  difference: "Diferencia",
};

export const BLEND_OPS: Record<BlendMode, GlobalCompositeOperation> = {
  normal: "source-over",
  multiply: "multiply",
  screen: "screen",
  overlay: "overlay",
  add: "lighter",
  "soft-light": "soft-light",
  darken: "darken",
  difference: "difference",
};

export type PaperTexture = "none" | "fine" | "watercolor" | "canvas" | "sketch";

export const PAPER_LABELS: Record<PaperTexture, string> = {
  none: "Sin textura",
  fine: "Grano fino",
  watercolor: "Papel acuarela",
  canvas: "Lienzo",
  sketch: "Boceto",
};

export interface LayerMeta {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blend: BlendMode;
  alphaLock: boolean;
  clip: boolean;
}

export interface Layer extends LayerMeta {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  dirty: boolean;
}

export interface ProjectMeta {
  id: string;
  name: string;
  width: number;
  height: number;
  dpi: number;
  background: string;
  paper: PaperTexture;
  layers: LayerMeta[];
  activeLayerId: string;
  createdAt: number;
  updatedAt: number;
  /** updatedAt value that is already stored in the cloud (0 = never). */
  syncedAt: number;
  thumb?: Blob;
}

export type Tool = "brush" | "eraser" | "smudge" | "eyedropper" | "hand";
export type Symmetry = "none" | "vertical" | "horizontal" | "quadrant" | "radial";

export const SYMMETRY_LABELS: Record<Symmetry, string> = {
  none: "Sin simetría",
  vertical: "Vertical",
  horizontal: "Horizontal",
  quadrant: "Cuadrante",
  radial: "Radial",
};

export interface BrushParams {
  size: number;
  opacity: number;
  flow: number;
  stabilization: number;
}

export function uid(): string {
  return crypto.randomUUID();
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function ctx2d(c: HTMLCanvasElement, opts?: CanvasRenderingContext2DSettings) {
  const ctx = c.getContext("2d", opts);
  if (!ctx) throw new Error("No se pudo crear el lienzo");
  return ctx;
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// Brush presets with procedural tip and grain textures.
import { ctx2d, makeCanvas, type BrushParams } from "./types";

export type BrushKind = "paint" | "erase" | "smudge";
type TipShape = "round" | "pencil" | "bristle" | "marker" | "watercolor" | "wax";

export const BRUSH_FAMILIES = ["Pinceles", "Marcadores", "Lápices", "Entintado"] as const;
export type BrushFamily = (typeof BRUSH_FAMILIES)[number];

export interface BrushDef {
  id: string;
  name: string;
  hint: string;
  kind: BrushKind;
  family: BrushFamily;
  tip: TipShape;
  hardness: number;
  /** distance between stamps as a fraction of the stamp size */
  spacing: number;
  /** 0..1 paper-grain depth */
  grain: number;
  grainScale: number;
  /** scatter as a fraction of size */
  jitter: number;
  followDirection: boolean;
  pressureSize: number;
  pressureFlow: number;
  wetEdge: boolean;
  defaults: BrushParams;
}

const def = (b: Partial<BrushDef> & Pick<BrushDef, "id" | "name" | "hint" | "defaults">): BrushDef => ({
  kind: "paint",
  family: b.id.startsWith("pencil-") ? "Lápices" : b.id === "ink" ? "Entintado" : b.id === "marker" ? "Marcadores" : "Pinceles",
  tip: "round",
  hardness: 0.9,
  spacing: 0.06,
  grain: 0,
  grainScale: 1,
  jitter: 0,
  followDirection: false,
  pressureSize: 0.5,
  pressureFlow: 0.3,
  wetEdge: false,
  ...b,
});

export const BRUSHES: BrushDef[] = [
  def({
    id: "brush-soft",
    name: "Pincel suave",
    hint: "Veladuras suaves para piel, luz y sombras",
    hardness: 0.28,
    spacing: 0.055,
    pressureSize: 0.35,
    pressureFlow: 0.65,
    defaults: { size: 54, opacity: 0.85, flow: 0.22, stabilization: 0.18 },
  }),
  def({
    id: "brush-round-hard",
    name: "Pincel redondo duro",
    hint: "Formas limpias y bordes firmes",
    hardness: 0.98,
    spacing: 0.03,
    pressureSize: 0.55,
    pressureFlow: 0.08,
    defaults: { size: 24, opacity: 1, flow: 0.95, stabilization: 0.25 },
  }),
  def({
    id: "brush-textured",
    name: "Pincel texturizado",
    hint: "Cerdas irregulares y grano de papel",
    tip: "bristle",
    spacing: 0.055,
    grain: 0.48,
    grainScale: 1.7,
    jitter: 0.035,
    followDirection: true,
    pressureSize: 0.4,
    pressureFlow: 0.4,
    defaults: { size: 46, opacity: 0.92, flow: 0.65, stabilization: 0.18 },
  }),
  def({
    id: "gpen",
    name: "G-pen de tinta",
    hint: "Entintado expresivo con presión pronunciada",
    family: "Entintado",
    hardness: 0.98,
    spacing: 0.025,
    pressureSize: 0.96,
    pressureFlow: 0,
    defaults: { size: 12, opacity: 1, flow: 1, stabilization: 0.52 },
  }),
  def({
    id: "marker-alcohol",
    name: "Marcador de alcohol",
    hint: "Plumón biselado de mezcla suave",
    family: "Marcadores",
    tip: "marker",
    hardness: 0.62,
    spacing: 0.04,
    pressureSize: 0.08,
    pressureFlow: 0,
    defaults: { size: 48, opacity: 0.42, flow: 0.22, stabilization: 0.22 },
  }),
  def({
    id: "fineliner",
    name: "Rotulador fino",
    hint: "Línea precisa para detalles y escritura",
    family: "Marcadores",
    hardness: 0.96,
    spacing: 0.025,
    pressureSize: 0.08,
    pressureFlow: 0,
    defaults: { size: 4, opacity: 0.95, flow: 1, stabilization: 0.38 },
  }),
  def({
    id: "highlighter",
    name: "Marcador resaltador",
    hint: "Punta biselada amplia y translúcida",
    family: "Marcadores",
    tip: "marker",
    hardness: 0.48,
    spacing: 0.035,
    pressureSize: 0,
    pressureFlow: 0,
    defaults: { size: 58, opacity: 0.3, flow: 0.18, stabilization: 0.3 },
  }),
  def({
    id: "colored-pencil",
    name: "Lápiz de color",
    hint: "Textura cerosa con grano de madera",
    family: "Lápices",
    tip: "pencil",
    hardness: 0.7,
    spacing: 0.075,
    grain: 0.52,
    grainScale: 1.3,
    jitter: 0.045,
    pressureSize: 0.3,
    pressureFlow: 0.6,
    defaults: { size: 12, opacity: 0.88, flow: 0.62, stabilization: 0.12 },
  }),
  def({
    id: "crayon-wax",
    name: "Crayola de cera",
    hint: "Trazo ancho, cálido y muy texturizado",
    family: "Lápices",
    tip: "wax",
    spacing: 0.065,
    grain: 0.82,
    grainScale: 2.4,
    jitter: 0.09,
    pressureSize: 0.25,
    pressureFlow: 0.55,
    defaults: { size: 28, opacity: 0.95, flow: 0.72, stabilization: 0.08 },
  }),
  ...([0.1, 0.3, 0.5, 0.8] as const).map((mm, i) =>
    def({
      id: `pen-${String(mm).replace(".", "")}`,
      name: `Estilógrafo ${mm.toFixed(1)} mm`,
      hint: "Trazo calibrado, nítido y estable",
      family: "Entintado",
      hardness: 1,
      spacing: 0.02,
      pressureSize: 0,
      pressureFlow: 0,
      defaults: { size: [1.5, 2.5, 4, 6][i] ?? 1.5, opacity: 1, flow: 1, stabilization: 0.65 },
    }),
  ),
  def({
    id: "pencil-hb",
    name: "Lápiz HB",
    hint: "Trazo fino y granulado para bocetos",
    tip: "pencil",
    spacing: 0.1,
    grain: 0.75,
    jitter: 0.08,
    pressureSize: 0.25,
    pressureFlow: 0.8,
    defaults: { size: 6, opacity: 0.9, flow: 0.5, stabilization: 0.1 },
  }),
  def({
    id: "pencil-6b",
    name: "Lápiz 6B",
    hint: "Grafito blando, oscuro y expresivo",
    tip: "pencil",
    spacing: 0.08,
    grain: 0.6,
    grainScale: 1.4,
    jitter: 0.1,
    pressureSize: 0.45,
    pressureFlow: 0.7,
    defaults: { size: 16, opacity: 0.95, flow: 0.75, stabilization: 0.1 },
  }),
  def({
    id: "ink",
    name: "Tinta suave",
    hint: "Línea limpia con estabilización ajustable",
    hardness: 0.94,
    spacing: 0.035,
    pressureSize: 0.95,
    pressureFlow: 0,
    defaults: { size: 9, opacity: 1, flow: 1, stabilization: 0.45 },
  }),
  def({
    id: "watercolor",
    name: "Acuarela",
    hint: "Aguadas translúcidas con borde húmedo",
    tip: "watercolor",
    spacing: 0.07,
    grain: 0.3,
    grainScale: 2.2,
    pressureSize: 0.4,
    pressureFlow: 0.5,
    wetEdge: true,
    defaults: { size: 70, opacity: 0.5, flow: 0.14, stabilization: 0.15 },
  }),
  def({
    id: "oil",
    name: "Óleo / Acrílico",
    hint: "Pincelada densa con cerdas visibles",
    tip: "bristle",
    spacing: 0.04,
    followDirection: true,
    pressureSize: 0.35,
    pressureFlow: 0.3,
    defaults: { size: 40, opacity: 1, flow: 0.85, stabilization: 0.15 },
  }),
  def({
    id: "airbrush-soft",
    name: "Aerógrafo suave",
    hint: "Degradados y sombras difusas",
    hardness: 0,
    spacing: 0.08,
    pressureSize: 0,
    pressureFlow: 0.8,
    defaults: { size: 90, opacity: 1, flow: 0.08, stabilization: 0.1 },
  }),
  def({
    id: "airbrush-hard",
    name: "Aerógrafo duro",
    hint: "Borde definido con acumulación gradual",
    hardness: 0.75,
    spacing: 0.06,
    pressureSize: 0.15,
    pressureFlow: 0.7,
    defaults: { size: 40, opacity: 1, flow: 0.3, stabilization: 0.1 },
  }),
  def({
    id: "marker",
    name: "Rotulador",
    hint: "Punta biselada, color plano translúcido",
    tip: "marker",
    spacing: 0.05,
    followDirection: false,
    pressureSize: 0.1,
    pressureFlow: 0,
    defaults: { size: 30, opacity: 0.65, flow: 1, stabilization: 0.2 },
  }),
  def({
    id: "eraser-hard",
    name: "Borrador duro",
    hint: "Borra con borde nítido",
    kind: "erase",
    hardness: 0.9,
    spacing: 0.05,
    pressureSize: 0.3,
    pressureFlow: 0,
    defaults: { size: 30, opacity: 1, flow: 1, stabilization: 0.1 },
  }),
  def({
    id: "eraser-soft",
    name: "Borrador suave",
    hint: "Desvanece poco a poco",
    kind: "erase",
    hardness: 0,
    spacing: 0.08,
    pressureSize: 0,
    pressureFlow: 0.7,
    defaults: { size: 80, opacity: 1, flow: 0.25, stabilization: 0.1 },
  }),
  def({
    id: "smudge",
    name: "Difuminar",
    hint: "Mezcla y arrastra el color con el dedo",
    kind: "smudge",
    hardness: 0.2,
    spacing: 0.06,
    pressureSize: 0,
    pressureFlow: 0.3,
    defaults: { size: 44, opacity: 1, flow: 0.7, stabilization: 0.05 },
  }),
];

export function getBrush(id: string): BrushDef {
  return BRUSHES.find((b) => b.id === id) ?? BRUSHES[0]!;
}

const TIP = 128;
const tipCache = new Map<string, HTMLCanvasElement>();
const tintCache = new Map<string, HTMLCanvasElement>();
const grainCache = new Map<string, HTMLCanvasElement>();

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function roundTip(ctx: CanvasRenderingContext2D, hardness: number) {
  const r = TIP / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  const h = Math.min(0.98, Math.max(0, hardness));
  g.addColorStop(0, "rgba(255,255,255,1)");
  if (h > 0) g.addColorStop(h, "rgba(255,255,255,1)");
  else g.addColorStop(0.5, "rgba(255,255,255,0.35)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, TIP, TIP);
}

/** White alpha mask for a brush tip. */
export function brushTip(b: BrushDef): HTMLCanvasElement {
  const key = `${b.tip}|${b.hardness}`;
  const hit = tipCache.get(key);
  if (hit) return hit;
  const c = makeCanvas(TIP, TIP);
  const ctx = ctx2d(c);
  const r = TIP / 2;
  const rand = seeded(b.tip.length * 97 + 5);
  if (b.tip === "round") {
    roundTip(ctx, b.hardness);
  } else if (b.tip === "pencil") {
    roundTip(ctx, 0.55);
    const img = ctx.getImageData(0, 0, TIP, TIP);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i]! * (0.45 + 0.55 * rand());
    ctx.putImageData(img, 0, 0);
  } else if (b.tip === "watercolor") {
    roundTip(ctx, 0.35);
    const img = ctx.getImageData(0, 0, TIP, TIP);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i]! * (0.8 + 0.2 * rand());
    ctx.putImageData(img, 0, 0);
  } else if (b.tip === "bristle") {
    ctx.fillStyle = "#fff";
    for (let i = 0; i < 90; i++) {
      const y = 10 + rand() * (TIP - 20);
      const x = r + (rand() - 0.5) * 26;
      const edge = 1 - Math.abs(y - r) / r;
      ctx.globalAlpha = 0.35 + 0.65 * rand() * Math.min(1, edge * 2.2);
      ctx.beginPath();
      ctx.ellipse(x, y, 3 + rand() * 5, 1.2 + rand() * 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (b.tip === "wax") {
    roundTip(ctx, 0.76);
    const img = ctx.getImageData(0, 0, TIP, TIP);
    for (let i = 3; i < img.data.length; i += 4) {
      const streak = 0.72 + 0.28 * Math.sin((i / 4) * 0.31);
      img.data[i] = img.data[i]! * (0.3 + 0.7 * rand()) * streak;
    }
    ctx.putImageData(img, 0, 0);
  } else {
    // marker: chisel tip, with a softer edge for alcohol and highlighter presets.
    ctx.translate(r, r);
    ctx.rotate(-Math.PI / 4);
    if (b.hardness < 0.9) ctx.filter = `blur(${(0.9 - b.hardness) * 5}px)`;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.roundRect(-r * 0.92, -r * 0.34, r * 1.84, r * 0.68, r * 0.2);
    ctx.fill();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = "none";
  }
  tipCache.set(key, c);
  return c;
}

/** Tip mask filled with a colour. */
export function tintedTip(b: BrushDef, color: string): HTMLCanvasElement {
  const key = `${b.tip}|${b.hardness}|${color}`;
  const hit = tintCache.get(key);
  if (hit) return hit;
  if (tintCache.size > 24) tintCache.clear();
  const c = makeCanvas(TIP, TIP);
  const ctx = ctx2d(c);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, TIP, TIP);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(brushTip(b), 0, 0);
  tintCache.set(key, c);
  return c;
}

/** Alpha-noise tile used to carve paper grain out of each stamp. */
export function grainTile(b: BrushDef): HTMLCanvasElement | null {
  if (b.grain <= 0) return null;
  const key = `${b.grain}`;
  const hit = grainCache.get(key);
  if (hit) return hit;
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = ctx2d(c);
  const img = ctx.createImageData(S, S);
  const rand = seeded(Math.round(b.grain * 1000) + 3);
  // 2x2 blocks give a slightly coarser, more paper-like tooth than per-pixel noise.
  for (let y = 0; y < S; y += 2) {
    for (let x = 0; x < S; x += 2) {
      const n = rand();
      const a = Math.round(255 * (1 - b.grain * (n * n * 0.4 + n * 0.6)));
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const i = ((y + dy) * S + (x + dx)) * 4;
          const v = Math.max(0, Math.min(255, a + Math.round((rand() - 0.5) * 60 * b.grain)));
          img.data[i] = 255;
          img.data[i + 1] = 255;
          img.data[i + 2] = 255;
          img.data[i + 3] = v;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  grainCache.set(key, c);
  return c;
}

export const BRUSHES_FOR_TOOL = {
  brush: BRUSHES.filter((b) => b.kind === "paint"),
  eraser: BRUSHES.filter((b) => b.kind === "erase"),
  smudge: BRUSHES.filter((b) => b.kind === "smudge"),
};

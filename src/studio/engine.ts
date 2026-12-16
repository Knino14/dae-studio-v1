// Dae-Studio drawing engine: document, layers, brush pipeline, gestures, history.
import { BRUSHES, brushTip, getBrush, grainTile, tintedTip, type BrushDef } from "./brushes";
import { floodFill } from "./fill";
import { paperTile } from "./paper";
import {
  hasRealPressure,
  pressureCurve,
  simulatedPressure,
  taperFactor,
  taperLength,
  useSimulatedPressure,
} from "./pressure";
import { detectShape, shapeLabel, shapePoints, type P } from "./quickshape";
import { getSettings } from "./settings";
import {
  BLEND_OPS,
  clamp,
  ctx2d,
  makeCanvas,
  uid,
  type BrushParams,
  type Layer,
  type LayerMeta,
  type PaperTexture,
  type ProjectMeta,
  type Symmetry,
  type Tool,
} from "./types";

type Mat = [number, number, number, number, number, number];
interface Pt {
  x: number;
  y: number;
  p: number;
  d: number;
}
interface Walker {
  idx: number;
  nextD: number;
  n: number;
}
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
type SymFn = (x: number, y: number, a: number) => { x: number; y: number; a: number };

interface Stroke {
  pointerId: number;
  pointerType: string;
  brush: BrushDef;
  params: BrushParams;
  layer: Layer;
  tip: HTMLCanvasElement;
  grain: CanvasPattern | null;
  sym: SymFn[];
  anchors: { x: number; y: number; p: number }[];
  pts: Pt[];
  raw: P[];
  total: number;
  walker: Walker;
  simulated: boolean;
  pressure: number;
  smX: number;
  smY: number;
  rawX: number;
  rawY: number;
  lastT: number;
  lastSX: number;
  lastSY: number;
  startSX: number;
  startSY: number;
  startT: number;
  maxDist: number;
  holdSX: number;
  holdSY: number;
  holdTimer: number;
  snapped: boolean;
  taperIn: number;
  taperOut: number;
  bx0: number;
  by0: number;
  bx1: number;
  by1: number;
  lastSmudge: P | null;
  /** Predicted points are preview-only and never committed to the layer or history. */
  predicted: Pt[];
}

type HistoryEntry =
  | { t: "px"; layerId: string; x: number; y: number; data: ImageData }
  | { t: "struct"; layers: Layer[]; activeId: string };

interface Gesture {
  startT: number;
  maxCount: number;
  moved: boolean;
  cx: number;
  cy: number;
  dist: number;
  angle: number;
  startCx: number;
  startCy: number;
  startDist: number;
}

interface FillSession {
  layer: Layer;
  ref: ImageData;
  x: number;
  y: number;
  color: string;
  tolerance: number;
  rect: Rect | null;
}

const coarse = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export class StudioEngine {
  id: string;
  name: string;
  width: number;
  height: number;
  dpi: number;
  background: string;
  paper: PaperTexture;
  createdAt: number;
  syncedAt: number;
  layers: Layer[] = [];
  activeId = "";

  view = { x: 0, y: 0, zoom: 1, rot: 0 };
  tool: Tool = "brush";
  brushId = "ink";
  eraserId = "eraser-hard";
  params: Record<string, BrushParams> = {};
  color = "#1f1f1f";
  symmetry: Symmetry = "none";
  radialCount = 8;
  grid = false;
  gridSize: number;
  workspaceColor = "#2a2a2a";
  guideColor = "rgba(190,166,240,0.9)";

  version = 0;
  /** true when there are changes not yet written to local storage */
  dirty = false;
  onDirty: (() => void) | null = null;
  onNotice: ((msg: string) => void) | null = null;
  onColorUsed: ((color: string) => void) | null = null;
  fillTolerance = 0.3;

  private listeners = new Set<() => void>();
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private dpr = 1;
  private cssW = 1;
  private cssH = 1;
  private canvasRect: { left: number; top: number } | null = null;
  private raf = 0;
  private buffer: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private stampC: HTMLCanvasElement;
  private sctx: CanvasRenderingContext2D;
  private scratch: HTMLCanvasElement[] = [];
  private stroke: Stroke | null = null;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private pointers = new Map<number, { x: number; y: number }>();
  private gesture: Gesture | null = null;
  private pan: { id: number; x: number; y: number } | null = null;
  private picking: number | null = null;
  private pickPreview: { x: number; y: number; color: string } | null = null;
  private hover: { x: number; y: number } | null = null;
  private penSeen = false;
  private realPressureSeen = false;
  private fill: FillSession | null = null;
  private paperPattern: { kind: PaperTexture; pattern: CanvasPattern } | null = null;
  spaceDown = false;

  constructor(meta: ProjectMeta, bitmaps: Map<string, CanvasImageSource>) {
    this.id = meta.id;
    this.name = meta.name;
    this.width = meta.width;
    this.height = meta.height;
    this.dpi = meta.dpi;
    this.background = meta.background;
    this.paper = meta.paper;
    this.createdAt = meta.createdAt;
    this.syncedAt = meta.syncedAt;
    this.gridSize = Math.max(8, Math.round(Math.max(meta.width, meta.height) / 24));
    for (const b of BRUSHES) this.params[b.id] = { ...b.defaults };
    this.buffer = makeCanvas(this.width, this.height);
    this.bctx = ctx2d(this.buffer, { willReadFrequently: false });
    this.stampC = makeCanvas(256, 256);
    this.sctx = ctx2d(this.stampC);
    for (const lm of meta.layers) {
      const layer = this.newLayer(lm);
      const bmp = bitmaps.get(lm.id);
      if (bmp) layer.ctx.drawImage(bmp, 0, 0);
      layer.dirty = false;
      this.layers.push(layer);
    }
    if (!this.layers.length) this.layers.push(this.newLayer({ name: "Capa 1" }));
    this.activeId = this.layers.some((l) => l.id === meta.activeLayerId)
      ? meta.activeLayerId
      : this.layers[this.layers.length - 1]!.id;
  }

  // ───────────────────────── subscriptions ─────────────────────────
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  getVersion = () => this.version;
  emit() {
    this.version++;
    this.listeners.forEach((l) => l());
    this.requestRender();
  }
  private markDirty() {
    this.dirty = true;
    this.onDirty?.();
  }

  // ───────────────────────── layers ─────────────────────────
  private newLayer(m: Partial<LayerMeta>): Layer {
    const canvas = makeCanvas(this.width, this.height);
    return {
      id: m.id ?? uid(),
      name: m.name ?? "Capa",
      visible: m.visible ?? true,
      opacity: m.opacity ?? 1,
      blend: m.blend ?? "normal",
      alphaLock: m.alphaLock ?? false,
      clip: m.clip ?? false,
      canvas,
      ctx: ctx2d(canvas, { willReadFrequently: false }),
      dirty: true,
    };
  }

  get active(): Layer {
    return this.layers.find((l) => l.id === this.activeId) ?? this.layers[0]!;
  }

  get maxLayers(): number {
    const budget = coarse() ? 96e6 : 300e6;
    return clamp(Math.floor(budget / (this.width * this.height)), 3, 300);
  }

  private pushStruct() {
    this.pushUndo({ t: "struct", layers: this.layers.map((l) => ({ ...l })), activeId: this.activeId });
  }

  addLayer(): boolean {
    if (this.layers.length >= this.maxLayers) {
      this.onNotice?.("Se alcanzó el máximo de capas para este lienzo");
      return false;
    }
    this.commitPending();
    this.pushStruct();
    const idx = this.layers.findIndex((l) => l.id === this.activeId);
    const layer = this.newLayer({ name: `Capa ${this.layers.length + 1}` });
    this.layers.splice(idx + 1, 0, layer);
    this.activeId = layer.id;
    this.markDirty();
    this.emit();
    return true;
  }

  deleteLayer(id: string) {
    if (this.layers.length <= 1) return;
    this.commitPending();
    this.pushStruct();
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx < 0) return;
    this.layers.splice(idx, 1);
    if (this.activeId === id) this.activeId = this.layers[Math.max(0, idx - 1)]!.id;
    this.markDirty();
    this.emit();
  }

  duplicateLayer(id: string) {
    if (this.layers.length >= this.maxLayers) {
      this.onNotice?.("Se alcanzó el máximo de capas para este lienzo");
      return;
    }
    this.commitPending();
    const idx = this.layers.findIndex((l) => l.id === id);
    const src = this.layers[idx];
    if (!src) return;
    this.pushStruct();
    const copy = this.newLayer({ ...src, id: uid(), name: `${src.name} copia` });
    copy.ctx.drawImage(src.canvas, 0, 0);
    this.layers.splice(idx + 1, 0, copy);
    this.activeId = copy.id;
    this.markDirty();
    this.emit();
  }

  mergeDown(id: string) {
    const idx = this.layers.findIndex((l) => l.id === id);
    const top = this.layers[idx];
    const below = this.layers[idx - 1];
    if (!top || !below) return;
    this.commitPending();
    this.pushStruct();
    const merged = this.newLayer({ ...below, opacity: 1, id: below.id });
    merged.ctx.globalAlpha = below.opacity;
    merged.ctx.drawImage(below.canvas, 0, 0);
    merged.ctx.globalAlpha = top.opacity;
    merged.ctx.globalCompositeOperation = BLEND_OPS[top.blend];
    if (top.clip) {
      const tmp = makeCanvas(this.width, this.height);
      const t = ctx2d(tmp);
      t.drawImage(top.canvas, 0, 0);
      t.globalCompositeOperation = "destination-in";
      t.drawImage(below.canvas, 0, 0);
      merged.ctx.drawImage(tmp, 0, 0);
      tmp.width = 0;
    } else merged.ctx.drawImage(top.canvas, 0, 0);
    merged.ctx.globalAlpha = 1;
    merged.ctx.globalCompositeOperation = "source-over";
    this.layers.splice(idx - 1, 2, merged);
    this.activeId = merged.id;
    this.markDirty();
    this.emit();
  }

  moveLayer(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || from >= this.layers.length || to >= this.layers.length) return;
    this.commitPending();
    this.pushStruct();
    const [l] = this.layers.splice(from, 1);
    if (l) this.layers.splice(to, 0, l);
    this.markDirty();
    this.emit();
  }

  setLayer(id: string, patch: Partial<LayerMeta>) {
    const l = this.layers.find((x) => x.id === id);
    if (!l) return;
    Object.assign(l, patch);
    this.markDirty();
    this.emit();
  }

  selectLayer(id: string) {
    this.commitPending();
    this.activeId = id;
    this.emit();
  }

  clearLayer(id: string) {
    const l = this.layers.find((x) => x.id === id);
    if (!l) return;
    this.commitPending();
    this.pushUndo({ t: "px", layerId: id, x: 0, y: 0, data: l.ctx.getImageData(0, 0, this.width, this.height) });
    l.ctx.clearRect(0, 0, this.width, this.height);
    l.dirty = true;
    this.markDirty();
    this.emit();
  }

  setDoc(patch: { name?: string; background?: string; paper?: PaperTexture }) {
    if (patch.name !== undefined) this.name = patch.name;
    if (patch.background !== undefined) this.background = patch.background;
    if (patch.paper !== undefined) this.paper = patch.paper;
    this.markDirty();
    this.emit();
  }

  // ───────────────────────── tools ─────────────────────────
  setTool(t: Tool) {
    this.commitPending();
    this.tool = t;
    this.emit();
  }
  get currentBrush(): BrushDef {
    if (this.tool === "eraser") return getBrush(this.eraserId);
    if (this.tool === "smudge") return getBrush("smudge");
    return getBrush(this.brushId);
  }
  get currentParams(): BrushParams {
    return this.params[this.currentBrush.id]!;
  }
  selectBrush(id: string) {
    const b = getBrush(id);
    if (b.kind === "erase") {
      this.eraserId = id;
      this.tool = "eraser";
    } else if (b.kind === "smudge") this.tool = "smudge";
    else {
      this.brushId = id;
      this.tool = "brush";
    }
    this.emit();
  }
  setParams(patch: Partial<BrushParams>) {
    const id = this.currentBrush.id;
    this.params[id] = { ...this.params[id]!, ...patch };
    this.emit();
  }
  resetParams() {
    const b = this.currentBrush;
    this.params[b.id] = { ...b.defaults };
    this.emit();
  }
  stepSize(dir: number) {
    const p = this.currentParams;
    this.setParams({ size: clamp(Math.round(p.size * (dir > 0 ? 1.15 : 1 / 1.15) + dir), 1, 600) });
  }
  setColor(c: string) {
    this.color = c;
    this.emit();
  }
  setGuides(patch: { symmetry?: Symmetry; grid?: boolean; gridSize?: number; radialCount?: number }) {
    Object.assign(this, patch);
    this.emit();
  }

  // ───────────────────────── view ─────────────────────────
  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = ctx2d(canvas, { alpha: false });
    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointercancel", this.onCancel);
    canvas.addEventListener("pointerleave", this.onLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.prevent);
    this.resize(true);
  }
  detach() {
    const c = this.canvas;
    if (c) {
      c.removeEventListener("pointerdown", this.onDown);
      c.removeEventListener("pointermove", this.onMove);
      c.removeEventListener("pointerup", this.onUp);
      c.removeEventListener("pointercancel", this.onCancel);
      c.removeEventListener("pointerleave", this.onLeave);
      c.removeEventListener("wheel", this.onWheel);
      c.removeEventListener("contextmenu", this.prevent);
    }
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.canvas = null;
    this.ctx = null;
    this.canvasRect = null;
  }
  /** Frees canvas memory when the project is closed. */
  dispose() {
    this.detach();
    for (const l of this.layers) l.canvas.width = 0;
    this.buffer.width = 0;
    for (const s of this.scratch) s.width = 0;
    this.undoStack = [];
    this.redoStack = [];
  }
  private prevent = (e: Event) => e.preventDefault();

  resize(fit = false) {
    const c = this.canvas;
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const firstTime = this.cssW <= 1;
    this.cssW = r.width;
    this.cssH = r.height;
    this.canvasRect = { left: r.left, top: r.top };
    const w = Math.round(r.width * this.dpr);
    const h = Math.round(r.height * this.dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    if (fit || firstTime) this.fitView();
    this.requestRender();
  }

  fitView() {
    const pad = 72;
    const z = Math.min((this.cssW - pad) / this.width, (this.cssH - pad * 1.6) / this.height);
    this.view.zoom = clamp(z, 0.02, 32);
    this.view.rot = 0;
    this.view.x = (this.cssW - this.width * this.view.zoom) / 2;
    this.view.y = (this.cssH - this.height * this.view.zoom) / 2;
    this.emit();
  }

  zoomBy(factor: number, sx = this.cssW / 2, sy = this.cssH / 2) {
    const p = this.toDoc(sx, sy);
    this.view.zoom = clamp(this.view.zoom * factor, 0.02, 64);
    this.anchor(p, sx, sy);
    this.emit();
  }
  resetRotation() {
    const p = this.toDoc(this.cssW / 2, this.cssH / 2);
    this.view.rot = 0;
    this.anchor(p, this.cssW / 2, this.cssH / 2);
    this.emit();
  }
  /** Moves the view so the document point p sits at screen position (sx, sy). */
  private anchor(p: P, sx: number, sy: number) {
    const { zoom, rot } = this.view;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    this.view.x = sx - (p.x * cos - p.y * sin) * zoom;
    this.view.y = sy - (p.x * sin + p.y * cos) * zoom;
  }
  toDoc(sx: number, sy: number): P {
    const { x, y, zoom, rot } = this.view;
    const dx = sx - x;
    const dy = sy - y;
    const cos = Math.cos(-rot);
    const sin = Math.sin(-rot);
    return { x: (dx * cos - dy * sin) / zoom, y: (dx * sin + dy * cos) / zoom };
  }
  private matrix(): Mat {
    const { x, y, zoom, rot } = this.view;
    const s = zoom * this.dpr;
    const cos = Math.cos(rot) * s;
    const sin = Math.sin(rot) * s;
    return [cos, sin, -sin, cos, x * this.dpr, y * this.dpr];
  }
  private local(e: PointerEvent | WheelEvent): P {
    // The canvas is fixed to the viewport; cache its rect to avoid layout reads per coalesced event.
    const r = this.canvasRect ?? this.canvas!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  // ───────────────────────── rendering ─────────────────────────
  requestRender() {
    if (this.raf || !this.ctx) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.render();
    });
  }

  private getScratch(i: number, w: number, h: number): CanvasRenderingContext2D {
    let c = this.scratch[i];
    if (!c) {
      c = makeCanvas(w, h);
      this.scratch[i] = c;
    }
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = ctx2d(c);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, w, h);
    return ctx;
  }

  /** Draws all visible layers into ctx through matrix m. */
  private compose(
    ctx: CanvasRenderingContext2D,
    m: Mat,
    live: boolean,
    scratch: (i: number) => CanvasRenderingContext2D,
  ) {
    const s = this.stroke;
    for (let i = 0; i < this.layers.length; i++) {
      const l = this.layers[i]!;
      if (!l.visible || l.opacity <= 0) continue;
      let base: Layer | null = null;
      if (l.clip) {
        for (let j = i - 1; j >= 0; j--) {
          if (!this.layers[j]!.clip) {
            base = this.layers[j]!;
            break;
          }
        }
        if (base && !base.visible) continue;
      }
      let src: HTMLCanvasElement = l.canvas;
      let screen = false;
      if (live && s && s.layer === l && s.brush.kind !== "smudge") {
        const sc = scratch(0);
        sc.setTransform(...m);
        sc.drawImage(this.buffer, 0, 0);
        if (s.taperOut > 0 && !s.snapped) {
          this.runWalker(s, { ...s.walker }, s.total, true, sc, false);
          sc.globalAlpha = 1;
        }
        if (s.predicted.length > 1 && !s.snapped) {
          const pts = s.predicted;
          const first = pts[0]!;
          const last = pts[pts.length - 1]!;
          const preview = { ...s, pts, total: last.d, predicted: [] };
          const walker = { idx: 0, nextD: first.d + Math.max(0.4, s.params.size * s.brush.spacing), n: s.walker.n };
          this.runWalker(preview, walker, preview.total, false, sc, false);
        }
        const lc = scratch(1);
        lc.setTransform(...m);
        lc.drawImage(l.canvas, 0, 0);
        lc.setTransform(1, 0, 0, 1, 0, 0);
        lc.globalAlpha = s.params.opacity;
        lc.globalCompositeOperation =
          s.brush.kind === "erase" ? "destination-out" : l.alphaLock ? "source-atop" : "source-over";
        lc.drawImage(sc.canvas, 0, 0);
        src = lc.canvas;
        screen = true;
      }
      if (base) {
        const cc = scratch(2);
        if (screen) cc.drawImage(src, 0, 0);
        else {
          cc.setTransform(...m);
          cc.drawImage(src, 0, 0);
        }
        cc.globalCompositeOperation = "destination-in";
        cc.setTransform(...m);
        cc.drawImage(base.canvas, 0, 0);
        src = cc.canvas;
        screen = true;
      }
      ctx.globalAlpha = l.opacity;
      ctx.globalCompositeOperation = BLEND_OPS[l.blend];
      if (screen) ctx.setTransform(1, 0, 0, 1, 0, 0);
      else ctx.setTransform(...m);
      ctx.drawImage(src, 0, 0);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  private drawPaper(ctx: CanvasRenderingContext2D, m: Mat) {
    const tile = paperTile(this.paper);
    if (!tile) return;
    if (!this.paperPattern || this.paperPattern.kind !== this.paper) {
      const pattern = ctx.createPattern(tile, "repeat");
      if (!pattern) return;
      this.paperPattern = { kind: this.paper, pattern };
    }
    const k = Math.max(1, Math.round(Math.max(this.width, this.height) / 1400));
    ctx.setTransform(...m);
    ctx.scale(k, k);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = this.paperPattern.pattern;
    ctx.fillRect(0, 0, this.width / k, this.height / k);
    ctx.globalCompositeOperation = "source-over";
  }

  private render() {
    const ctx = this.ctx;
    const c = this.canvas;
    if (!ctx || !c) return;
    const m = this.matrix();
    const W = c.width;
    const H = c.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = this.workspaceColor;
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = this.view.zoom * this.dpr < 4;
    ctx.imageSmoothingQuality = this.view.zoom < 0.6 ? "high" : "low";
    // paper
    ctx.setTransform(...m);
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 24 * this.dpr;
    ctx.fillStyle = this.background;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    this.compose(ctx, m, true, (i) => {
      const sc = this.getScratch(i, W, H);
      sc.imageSmoothingEnabled = ctx.imageSmoothingEnabled;
      return sc;
    });
    this.drawPaper(ctx, m);
    this.drawGuides(ctx, m);
    // overlays in screen space
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.pickPreview) {
      const p = this.pickPreview;
      ctx.lineWidth = 10;
      ctx.strokeStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 56, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(p.x, p.y - 56, 36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(0,0,0,0.5)";
      ctx.beginPath();
      ctx.arc(p.x, p.y - 56, 24.5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.hover && !this.stroke && (this.tool === "brush" || this.tool === "eraser" || this.tool === "smudge")) {
      const r = Math.max(1.5, (this.currentParams.size * this.view.zoom) / 2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.beginPath();
      ctx.arc(this.hover.x, this.hover.y, r + 0.75, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath();
      ctx.arc(this.hover.x, this.hover.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawGuides(ctx: CanvasRenderingContext2D, m: Mat) {
    if (!this.grid && this.symmetry === "none") return;
    ctx.setTransform(...m);
    ctx.lineWidth = 1 / this.view.zoom;
    const w = this.width;
    const h = this.height;
    if (this.grid) {
      ctx.strokeStyle = "rgba(128,128,128,0.45)";
      ctx.beginPath();
      for (let x = this.gridSize; x < w; x += this.gridSize) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = this.gridSize; y < h; y += this.gridSize) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
    }
    if (this.symmetry !== "none") {
      ctx.strokeStyle = this.guideColor;
      ctx.lineWidth = 1.5 / this.view.zoom;
      ctx.beginPath();
      const cx = w / 2;
      const cy = h / 2;
      if (this.symmetry === "vertical" || this.symmetry === "quadrant") {
        ctx.moveTo(cx, 0);
        ctx.lineTo(cx, h);
      }
      if (this.symmetry === "horizontal" || this.symmetry === "quadrant") {
        ctx.moveTo(0, cy);
        ctx.lineTo(w, cy);
      }
      if (this.symmetry === "radial") {
        const R = Math.hypot(w, h);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.clip();
        ctx.beginPath();
        for (let i = 0; i < this.radialCount; i++) {
          const a = (i / this.radialCount) * Math.PI * 2;
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        }
        ctx.stroke();
        ctx.restore();
        return;
      }
      ctx.stroke();
    }
  }

  // ───────────────────────── flatten / sampling ─────────────────────────
  /** Flattens the artwork at document resolution (scale 1) or scaled down. */
  flatten(opts: { background: boolean; paper: boolean; scale?: number; keepPending?: boolean }): HTMLCanvasElement {
    if (!opts.keepPending) this.commitPending();
    const k = opts.scale ?? 1;
    const w = Math.max(1, Math.round(this.width * k));
    const h = Math.max(1, Math.round(this.height * k));
    const out = makeCanvas(w, h);
    const ctx = ctx2d(out);
    const m: Mat = [k, 0, 0, k, 0, 0];
    if (opts.background) {
      ctx.fillStyle = this.background;
      ctx.fillRect(0, 0, w, h);
    }
    let tmp: HTMLCanvasElement | null = null;
    this.compose(ctx, m, false, () => {
      if (!tmp) tmp = makeCanvas(w, h);
      const t = ctx2d(tmp);
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.globalCompositeOperation = "source-over";
      t.clearRect(0, 0, w, h);
      return t;
    });
    if (tmp) (tmp as HTMLCanvasElement).width = 0;
    if (opts.paper && opts.background) {
      this.paperPattern = null;
      this.drawPaper(ctx, m);
      this.paperPattern = null;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return out;
  }

  sampleColor(docX: number, docY: number): string | null {
    if (docX < 0 || docY < 0 || docX >= this.width || docY >= this.height) return null;
    const c = makeCanvas(1, 1);
    const ctx = ctx2d(c, { willReadFrequently: true });
    ctx.fillStyle = this.background;
    ctx.fillRect(0, 0, 1, 1);
    const m: Mat = [1, 0, 0, 1, -Math.floor(docX), -Math.floor(docY)];
    const tmp = makeCanvas(1, 1);
    this.compose(ctx, m, false, () => {
      const t = ctx2d(tmp);
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.globalCompositeOperation = "source-over";
      t.clearRect(0, 0, 1, 1);
      return t;
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    const h = (n: number) => n.toString(16).padStart(2, "0");
    return `#${h(d[0]!)}${h(d[1]!)}${h(d[2]!)}`;
  }

  // ───────────────────────── history ─────────────────────────
  get canUndo() {
    return this.undoStack.length > 0 || this.fill !== null;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }
  private entryBytes(e: HistoryEntry) {
    return e.t === "px" ? e.data.data.length : this.width * this.height;
  }
  private pushUndo(e: HistoryEntry) {
    this.undoStack.push(e);
    this.redoStack = [];
    const budget = coarse() ? 110e6 : 260e6;
    let total = 0;
    for (const x of this.undoStack) total += this.entryBytes(x);
    while (this.undoStack.length > 1 && (total > budget || this.undoStack.length > 80)) {
      total -= this.entryBytes(this.undoStack.shift()!);
    }
  }
  private swap(e: HistoryEntry): HistoryEntry | null {
    if (e.t === "px") {
      const l = this.layers.find((x) => x.id === e.layerId);
      if (!l) return null;
      const cur = l.ctx.getImageData(e.x, e.y, e.data.width, e.data.height);
      l.ctx.putImageData(e.data, e.x, e.y);
      l.dirty = true;
      return { t: "px", layerId: e.layerId, x: e.x, y: e.y, data: cur };
    }
    const cur: HistoryEntry = { t: "struct", layers: this.layers.map((l) => ({ ...l })), activeId: this.activeId };
    this.layers = e.layers.map((l) => ({ ...l, dirty: true }));
    this.activeId = e.activeId;
    return cur;
  }
  undo() {
    if (this.stroke) return;
    this.commitPending();
    const e = this.undoStack.pop();
    if (!e) return;
    const inv = this.swap(e);
    if (inv) this.redoStack.push(inv);
    this.markDirty();
    this.emit();
  }
  redo() {
    if (this.stroke) return;
    this.commitPending();
    const e = this.redoStack.pop();
    if (!e) return;
    const inv = this.swap(e);
    if (inv) this.undoStack.push(inv);
    this.markDirty();
    this.emit();
  }

  /** Finishes anything in progress (ColorDrop threshold session). */
  commitPending() {
    this.finalizeFill();
  }

  // ───────────────────────── ColorDrop fill ─────────────────────────
  get fillActive() {
    return this.fill !== null;
  }

  /** Flood-fills at a screen position with the current colour. */
  dropFill(sx: number, sy: number, color = this.color): boolean {
    if (this.stroke) return false;
    this.finalizeFill();
    const p = this.toDoc(sx, sy);
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return false;
    const layer = this.active;
    if (!layer.visible) {
      this.onNotice?.("La capa activa está oculta");
      return false;
    }
    const flat = this.flatten({ background: true, paper: false });
    const ref = ctx2d(flat).getImageData(0, 0, this.width, this.height);
    flat.width = 0;
    this.bctx.setTransform(1, 0, 0, 1, 0, 0);
    this.bctx.globalAlpha = 1;
    this.bctx.globalCompositeOperation = "copy";
    this.bctx.drawImage(layer.canvas, 0, 0);
    this.bctx.globalCompositeOperation = "source-over";
    this.fill = { layer, ref, x, y, color, tolerance: this.fillTolerance, rect: null };
    this.runFill();
    this.markDirty();
    this.onColorUsed?.(color);
    this.emit();
    return true;
  }

  setFillTolerance(t: number) {
    this.fillTolerance = clamp(t, 0, 1);
    if (this.fill) {
      this.fill.tolerance = this.fillTolerance;
      this.runFill();
    }
    this.emit();
  }

  private runFill() {
    const f = this.fill;
    if (!f) return;
    const { layer } = f;
    const W = this.width;
    layer.ctx.globalCompositeOperation = "copy";
    layer.ctx.drawImage(this.buffer, 0, 0);
    layer.ctx.globalCompositeOperation = "source-over";
    const res = floodFill(f.ref.data, W, this.height, f.x, f.y, f.tolerance);
    if (!res) return;
    const w = res.x1 - res.x0 + 1;
    const h = res.y1 - res.y0 + 1;
    const tmp = makeCanvas(w, h);
    const t = ctx2d(tmp);
    const img = t.createImageData(w, h);
    const r = parseInt(f.color.slice(1, 3), 16);
    const g = parseInt(f.color.slice(3, 5), 16);
    const b = parseInt(f.color.slice(5, 7), 16);
    const px = new Uint32Array(img.data.buffer);
    const full = (255 << 24) | (b << 16) | (g << 8) | r;
    for (let y = 0; y < h; y++) {
      const row = (y + res.y0) * W + res.x0;
      for (let x = 0; x < w; x++) if (res.mask[row + x]) px[y * w + x] = full;
    }
    t.putImageData(img, 0, 0);
    layer.ctx.globalCompositeOperation = layer.alphaLock ? "source-atop" : "source-over";
    layer.ctx.drawImage(tmp, res.x0, res.y0);
    layer.ctx.globalCompositeOperation = "source-over";
    tmp.width = 0;
    const nr = { x: res.x0, y: res.y0, w, h };
    f.rect = f.rect ? union(f.rect, nr) : nr;
    layer.dirty = true;
    this.requestRender();
  }

  finalizeFill() {
    const f = this.fill;
    if (!f) return;
    this.fill = null;
    if (f.rect) {
      const before = this.bctx.getImageData(f.rect.x, f.rect.y, f.rect.w, f.rect.h);
      this.pushUndo({ t: "px", layerId: f.layer.id, x: f.rect.x, y: f.rect.y, data: before });
      this.markDirty();
    }
    this.bctx.clearRect(0, 0, this.width, this.height);
    this.emit();
  }

  // ───────────────────────── pointer input ─────────────────────────
  private onDown = (e: PointerEvent) => {
    const c = this.canvas;
    if (!c) return;
    e.preventDefault();
    const s = getSettings();
    const pos = this.local(e);
    if (e.pointerType === "touch") {
      if (s.palmRejection) {
        if (this.stroke && this.stroke.pointerType === "pen") return;
        if (e.width > 70 || e.height > 70) return;
      }
      this.pointers.set(e.pointerId, pos);
      try {
        c.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      const n = this.pointers.size;
      if (n >= 2) {
        if (this.gesture) {
          this.gesture.maxCount = Math.max(this.gesture.maxCount, n);
          this.syncGesture();
          return;
        }
        if (this.stroke && this.stroke.pointerType === "touch") {
          const age = e.timeStamp - this.stroke.startT;
          if (age < 280 || this.stroke.maxDist < 24) this.cancelStroke();
          else return;
        }
        if (this.stroke) return;
        this.picking = null;
        this.pickPreview = null;
        this.pan = null;
        this.startGesture(e.timeStamp, n);
        return;
      }
      if (this.stroke || this.pan || this.picking !== null) return;
      const fingerDraws = s.fingerDraw === "always" || (s.fingerDraw === "auto" && !this.penSeen);
      if (this.tool === "hand") this.pan = { id: e.pointerId, ...pos };
      else if (this.tool === "eyedropper") this.startPick(e.pointerId, pos);
      else if (fingerDraws) this.beginStroke(e, pos);
      return;
    }
    try {
      c.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (e.pointerType === "pen") this.penSeen = true;
    if (this.stroke || this.gesture) return;
    if (e.pointerType === "mouse" && (e.button === 1 || this.spaceDown || this.tool === "hand")) {
      this.pan = { id: e.pointerId, ...pos };
      return;
    }
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (this.spaceDown || this.tool === "hand") this.pan = { id: e.pointerId, ...pos };
    else if (this.tool === "eyedropper" || e.altKey) this.startPick(e.pointerId, pos);
    else this.beginStroke(e, pos);
  };

  private onMove = (e: PointerEvent) => {
    if (!this.canvas) return;
    const pos = this.local(e);
    if (e.pointerType === "touch" && this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, pos);
    if (this.gesture && e.pointerType === "touch") {
      this.updateGesture();
      return;
    }
    if (this.pan && this.pan.id === e.pointerId) {
      this.view.x += pos.x - this.pan.x;
      this.view.y += pos.y - this.pan.y;
      this.pan.x = pos.x;
      this.pan.y = pos.y;
      this.requestRender();
      return;
    }
    if (this.picking === e.pointerId) {
      this.pickAt(pos);
      return;
    }
    const st = this.stroke;
    if (st && st.pointerId === e.pointerId) {
      const previousPointCount = st.pts.length;
      const hadPrediction = st.predicted.length > 1;
      st.predicted = [];
      const list = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
      if (list.length) for (const ev of list) this.strokeMove(st, ev);
      else this.strokeMove(st, e);
      const changed = st.pts.length !== previousPointCount;
      if (changed) this.advance(st);
      const predicted = this.predictStroke(st, e);
      if (changed || predicted || hadPrediction) this.requestRender();
      return;
    }
    if (e.pointerType !== "touch") {
      this.hover = pos;
      if (!this.stroke && (this.tool === "brush" || this.tool === "eraser" || this.tool === "smudge")) this.requestRender();
    }
  };

  /** Adds a bounded, disposable prediction to the live stroke coverage, never to document history. */
  private predictStroke(st: Stroke, e: PointerEvent): boolean {
    if (st.brush.kind !== "paint" || typeof e.getPredictedEvents !== "function") return false;
    const events = e
      .getPredictedEvents()
      .filter((ev) => ev.pointerId === st.pointerId && ev.timeStamp > e.timeStamp)
      .slice(0, 2);
    const first = st.pts[st.pts.length - 1];
    if (!events.length || !first) return false;
    const pts: Pt[] = [{ ...first }];
    let prev: P = first;
    let distance = first.d;
    for (const ev of events) {
      const pos = this.local(ev);
      const next = this.toDoc(pos.x, pos.y);
      const length = Math.hypot(next.x - prev.x, next.y - prev.y);
      if (length < 0.5) continue;
      const steps = Math.min(24, Math.max(1, Math.ceil(length / Math.max(2, st.params.size * 0.15))));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        distance += length / steps;
        pts.push({ x: prev.x + (next.x - prev.x) * t, y: prev.y + (next.y - prev.y) * t, p: st.pressure, d: distance });
      }
      prev = { x: next.x, y: next.y };
    }
    st.predicted = pts;
    return pts.length > 1;
  }

  private onUp = (e: PointerEvent) => {
    const wasTouch = this.pointers.delete(e.pointerId);
    if (this.gesture) {
      if (wasTouch && this.pointers.size === 0) this.endGesture(e.timeStamp);
      return;
    }
    if (this.pan && this.pan.id === e.pointerId) {
      this.pan = null;
      this.emit();
      return;
    }
    if (this.picking === e.pointerId) {
      this.picking = null;
      this.pickPreview = null;
      this.emit();
      return;
    }
    if (this.stroke && this.stroke.pointerId === e.pointerId) this.endStroke(this.stroke);
  };

  private onCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.gesture && this.pointers.size === 0) this.gesture = null;
    if (this.pan && this.pan.id === e.pointerId) this.pan = null;
    if (this.picking === e.pointerId) {
      this.picking = null;
      this.pickPreview = null;
    }
    // A cancelled pointer (system gesture, palm) keeps what was already drawn.
    if (this.stroke && this.stroke.pointerId === e.pointerId) this.endStroke(this.stroke);
    this.requestRender();
  };

  private onLeave = () => {
    if (!this.hover) return;
    this.hover = null;
    this.requestRender();
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const pos = this.local(e);
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
    const dy = e.deltaY * unit;
    const dx = e.deltaX * unit;
    const mouseWheel = e.deltaMode === 1 || (dx === 0 && Math.abs(dy) >= 40 && Number.isInteger(dy));
    if (e.ctrlKey || e.metaKey || mouseWheel) {
      const k = e.ctrlKey && !mouseWheel ? 0.012 : 0.0016;
      this.zoomBy(Math.exp(-clamp(dy, -240, 240) * k), pos.x, pos.y);
    } else {
      this.view.x -= dx;
      this.view.y -= dy;
      this.requestRender();
    }
  };

  // ── gestures ──
  private touchInfo() {
    const pts = [...this.pointers.values()];
    const a = pts[0]!;
    const b = pts[1] ?? a;
    return {
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      dist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }
  private startGesture(t: number, count: number) {
    const i = this.touchInfo();
    this.gesture = { startT: t, maxCount: count, moved: false, ...i, startCx: i.cx, startCy: i.cy, startDist: i.dist };
  }
  private syncGesture() {
    const g = this.gesture;
    if (!g || this.pointers.size < 2) return;
    Object.assign(g, this.touchInfo());
  }
  private updateGesture() {
    const g = this.gesture;
    if (!g || this.pointers.size < 2) return;
    const i = this.touchInfo();
    if (!g.moved) {
      if (Math.hypot(i.cx - g.startCx, i.cy - g.startCy) > 12 || Math.abs(i.dist - g.startDist) > 14) g.moved = true;
      else return;
    }
    const p = this.toDoc(g.cx, g.cy);
    this.view.zoom = clamp(this.view.zoom * (i.dist / g.dist), 0.02, 64);
    if (getSettings().rotateGesture) {
      let da = i.angle - g.angle;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      this.view.rot += da;
    }
    this.anchor(p, i.cx, i.cy);
    Object.assign(g, i);
    this.requestRender();
  }
  private endGesture(t: number) {
    const g = this.gesture;
    this.gesture = null;
    if (!g) return;
    const s = getSettings();
    if (!g.moved && t - g.startT < 380) {
      if (g.maxCount === 2 && s.twoFingerUndo) this.undo();
      else if (g.maxCount === 3 && s.threeFingerRedo) this.redo();
    } else if (Math.abs(this.view.rot) < 0.045) {
      this.resetRotation();
    }
    this.emit();
  }

  // ── eyedropper ──
  private startPick(id: number, pos: P) {
    this.picking = id;
    this.pickAt(pos);
  }
  private pickAt(pos: P) {
    const d = this.toDoc(pos.x, pos.y);
    const c = this.sampleColor(d.x, d.y);
    if (c) {
      this.color = c;
      this.pickPreview = { x: pos.x, y: pos.y, color: c };
      this.emit();
    }
  }

  // ───────────────────────── strokes ─────────────────────────
  private buildSym(): SymFn[] {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const id: SymFn = (x, y, a) => ({ x, y, a });
    const mx: SymFn = (x, y, a) => ({ x: 2 * cx - x, y, a: Math.PI - a });
    const my: SymFn = (x, y, a) => ({ x, y: 2 * cy - y, a: -a });
    const mxy: SymFn = (x, y, a) => ({ x: 2 * cx - x, y: 2 * cy - y, a: a + Math.PI });
    if (this.symmetry === "vertical") return [id, mx];
    if (this.symmetry === "horizontal") return [id, my];
    if (this.symmetry === "quadrant") return [id, mx, my, mxy];
    if (this.symmetry === "radial") {
      const out: SymFn[] = [];
      for (let i = 0; i < this.radialCount; i++) {
        const t = (i / this.radialCount) * Math.PI * 2;
        const cos = Math.cos(t);
        const sin = Math.sin(t);
        out.push((x, y, a) => ({
          x: cx + (x - cx) * cos - (y - cy) * sin,
          y: cy + (x - cx) * sin + (y - cy) * cos,
          a: a + t,
        }));
      }
      return out;
    }
    return [id];
  }

  private beginStroke(e: PointerEvent, pos: P) {
    const layer = this.active;
    if (!layer.visible) {
      this.onNotice?.("La capa activa está oculta");
      return;
    }
    this.finalizeFill();
    const set = getSettings();
    const brush = this.currentBrush;
    const params = { ...this.currentParams };
    if (hasRealPressure(e.pointerType, e.pressure)) this.realPressureSeen = true;
    const simulated = useSimulatedPressure(set.pressureMode, this.realPressureSeen && e.pointerType === "pen");
    const d = this.toDoc(pos.x, pos.y);
    const tile = brush.kind === "smudge" ? null : grainTile(brush);
    const useTaper = simulated && brush.kind !== "smudge";
    const st: Stroke = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      brush,
      params,
      layer,
      tip: brush.kind === "paint" ? tintedTip(brush, this.color) : brushTip(brush),
      grain: tile ? this.sctx.createPattern(tile, "repeat") : null,
      sym: brush.kind === "smudge" ? [(x, y, a) => ({ x, y, a })] : this.buildSym(),
      anchors: [],
      pts: [],
      raw: [d],
      total: 0,
      walker: { idx: 0, nextD: 0, n: 0 },
      simulated,
      pressure: simulated ? 0.7 : pressureCurve(e.pressure, set.pressureSensitivity),
      smX: d.x,
      smY: d.y,
      rawX: d.x,
      rawY: d.y,
      lastT: e.timeStamp,
      lastSX: pos.x,
      lastSY: pos.y,
      startSX: pos.x,
      startSY: pos.y,
      startT: e.timeStamp,
      maxDist: 0,
      holdSX: pos.x,
      holdSY: pos.y,
      holdTimer: 0,
      snapped: false,
      taperIn: useTaper ? taperLength(set.taperStart, params.size) : 0,
      taperOut: useTaper ? taperLength(set.taperEnd, params.size) : 0,
      bx0: Infinity,
      by0: Infinity,
      bx1: -Infinity,
      by1: -Infinity,
      lastSmudge: null,
      predicted: [],
    };
    this.bctx.setTransform(1, 0, 0, 1, 0, 0);
    this.bctx.globalAlpha = 1;
    if (brush.kind === "smudge") {
      this.bctx.globalCompositeOperation = "copy";
      this.bctx.drawImage(layer.canvas, 0, 0);
    }
    this.bctx.globalCompositeOperation = "source-over";
    this.stroke = st;
    this.hover = null;
    this.addAnchor(st, d.x, d.y, st.pressure);
    this.armHold(st);
    this.advance(st);
    this.requestRender();
  }

  private armHold(st: Stroke) {
    clearTimeout(st.holdTimer);
    st.holdTimer = window.setTimeout(() => this.onHold(st), 560);
  }

  private onHold(st: Stroke) {
    if (this.stroke !== st) return;
    const set = getSettings();
    if (st.maxDist < 7) {
      if (!set.longPressEyedropper) return;
      const pos = { x: st.lastSX, y: st.lastSY };
      const id = st.pointerId;
      this.cancelStroke();
      this.startPick(id, pos);
      return;
    }
    if (set.quickShape && st.brush.kind !== "smudge" && !st.snapped) this.trySnap(st);
  }

  private trySnap(st: Stroke) {
    st.predicted = [];
    const shape = detectShape(st.raw);
    if (!shape) return;
    const pts = shapePoints(shape);
    this.bctx.setTransform(1, 0, 0, 1, 0, 0);
    this.bctx.clearRect(0, 0, this.width, this.height);
    st.pts = [];
    st.total = 0;
    st.walker = { idx: 0, nextD: 0, n: 0 };
    st.taperIn = 0;
    st.taperOut = 0;
    st.snapped = true;
    st.bx0 = st.by0 = Infinity;
    st.bx1 = st.by1 = -Infinity;
    const step = Math.max(0.75, st.params.size * 0.05);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const prev = pts[i - 1];
      if (!prev) {
        this.addPt(st, p.x, p.y, 0.8);
        continue;
      }
      const n = Math.max(1, Math.ceil(Math.hypot(p.x - prev.x, p.y - prev.y) / step));
      for (let k = 1; k <= n; k++) {
        this.addPt(st, prev.x + ((p.x - prev.x) * k) / n, prev.y + ((p.y - prev.y) * k) / n, 0.8);
      }
    }
    this.runWalker(st, st.walker, st.total, false, this.bctx, true);
    this.onNotice?.(`QuickShape · ${shapeLabel(shape)}`);
    this.requestRender();
  }

  private strokeMove(st: Stroke, ev: PointerEvent) {
    const pos = this.local(ev);
    const set = getSettings();
    const moved = Math.hypot(pos.x - st.lastSX, pos.y - st.lastSY);
    st.maxDist = Math.max(st.maxDist, Math.hypot(pos.x - st.startSX, pos.y - st.startSY));
    if (Math.hypot(pos.x - st.holdSX, pos.y - st.holdSY) > 5) {
      st.holdSX = pos.x;
      st.holdSY = pos.y;
      this.armHold(st);
    }
    const dt = Math.max(1, ev.timeStamp - st.lastT);
    st.lastT = ev.timeStamp;
    st.lastSX = pos.x;
    st.lastSY = pos.y;
    if (st.snapped) return;
    if (hasRealPressure(ev.pointerType, ev.pressure)) this.realPressureSeen = true;
    const target = st.simulated
      ? simulatedPressure(moved / dt, set.velocityInfluence)
      : pressureCurve(ev.pressure, set.pressureSensitivity);
    st.pressure += (target - st.pressure) * (st.simulated ? 0.22 : 0.65);
    const d = this.toDoc(pos.x, pos.y);
    st.rawX = d.x;
    st.rawY = d.y;
    const lastRaw = st.raw[st.raw.length - 1]!;
    if (Math.hypot(d.x - lastRaw.x, d.y - lastRaw.y) > 1.5 / this.view.zoom) st.raw.push(d);
    const k = 1 - clamp(st.params.stabilization, 0, 1) * 0.93;
    st.smX += (d.x - st.smX) * k;
    st.smY += (d.y - st.smY) * k;
    const la = st.anchors[st.anchors.length - 1]!;
    if (Math.hypot(st.smX - la.x, st.smY - la.y) < 0.6 / this.view.zoom) return;
    this.addAnchor(st, st.smX, st.smY, st.pressure);
  }

  private addPt(st: Stroke, x: number, y: number, p: number) {
    const last = st.pts[st.pts.length - 1];
    if (last) st.total += Math.hypot(x - last.x, y - last.y);
    st.pts.push({ x, y, p, d: st.total });
  }

  private addAnchor(st: Stroke, x: number, y: number, p: number) {
    st.anchors.push({ x, y, p });
    const n = st.anchors.length;
    const step = Math.max(0.6, st.params.size * 0.04);
    if (n === 1) {
      this.addPt(st, x, y, p);
      return;
    }
    const a1 = st.anchors[n - 2]!;
    const a2 = st.anchors[n - 1]!;
    const m2 = { x: (a1.x + a2.x) / 2, y: (a1.y + a2.y) / 2, p: (a1.p + a2.p) / 2 };
    if (n === 2) {
      const cnt = Math.max(1, Math.ceil(Math.hypot(m2.x - a1.x, m2.y - a1.y) / step));
      for (let i = 1; i <= cnt; i++) {
        const t = i / cnt;
        this.addPt(st, a1.x + (m2.x - a1.x) * t, a1.y + (m2.y - a1.y) * t, a1.p + (m2.p - a1.p) * t);
      }
      return;
    }
    const a0 = st.anchors[n - 3]!;
    const m1 = { x: (a0.x + a1.x) / 2, y: (a0.y + a1.y) / 2, p: (a0.p + a1.p) / 2 };
    const len = Math.hypot(a1.x - m1.x, a1.y - m1.y) + Math.hypot(m2.x - a1.x, m2.y - a1.y);
    const cnt = Math.max(1, Math.ceil(len / step));
    for (let i = 1; i <= cnt; i++) {
      const t = i / cnt;
      const u = 1 - t;
      this.addPt(
        st,
        u * u * m1.x + 2 * u * t * a1.x + t * t * m2.x,
        u * u * m1.y + 2 * u * t * a1.y + t * t * m2.y,
        m1.p + (m2.p - m1.p) * t,
      );
    }
  }

  /** Commits stamps that are far enough from the stroke end to be final. */
  private advance(st: Stroke) {
    if (st.snapped) return;
    const limit = st.total - st.taperOut;
    if (limit < st.walker.nextD) return;
    this.runWalker(st, st.walker, limit, false, st.brush.kind === "smudge" ? null : this.bctx, true);
  }

  private runWalker(
    st: Stroke,
    w: Walker,
    limit: number,
    applyOut: boolean,
    ctx: CanvasRenderingContext2D | null,
    track: boolean,
  ) {
    const { pts, brush, params } = st;
    if (!pts.length) return;
    let guard = 0;
    while (w.nextD <= limit && guard++ < 20000) {
      while (w.idx < pts.length - 2 && pts[w.idx + 1]!.d < w.nextD) w.idx++;
      const a = pts[w.idx]!;
      const b = pts[w.idx + 1] ?? a;
      const span = b.d - a.d;
      const t = span > 0 ? clamp((w.nextD - a.d) / span, 0, 1) : 0;
      let x = a.x + (b.x - a.x) * t;
      let y = a.y + (b.y - a.y) * t;
      const pr = (a.p + (b.p - a.p) * t) * taperFactor(w.nextD, st.total, st.taperIn, st.taperOut, applyOut);
      const size = Math.max(0.6, params.size * (1 - brush.pressureSize + brush.pressureSize * pr));
      const alpha = clamp(params.flow * (1 - brush.pressureFlow + brush.pressureFlow * pr), 0, 1);
      if (brush.jitter > 0) {
        x += (hash(w.n) - 0.5) * brush.jitter * size;
        y += (hash(w.n + 0.5) - 0.5) * brush.jitter * size;
      }
      const angle = brush.followDirection && span > 0 ? Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2 : 0;
      if (ctx) {
        for (const f of st.sym) {
          const q = f(x, y, angle);
          this.drawStamp(ctx, st, q.x, q.y, size, alpha, brush.followDirection ? q.a : 0);
        }
      } else this.smudgeStep(st, x, y, size, alpha);
      if (track) {
        const r = size / 2 + 2;
        if (x - r < st.bx0) st.bx0 = x - r;
        if (y - r < st.by0) st.by0 = y - r;
        if (x + r > st.bx1) st.bx1 = x + r;
        if (y + r > st.by1) st.by1 = y + r;
      }
      w.n++;
      w.nextD += Math.max(0.4, brush.spacing * size);
    }
  }

  private drawStamp(
    ctx: CanvasRenderingContext2D,
    st: Stroke,
    x: number,
    y: number,
    size: number,
    alpha: number,
    angle: number,
  ) {
    const half = size / 2;
    if (!st.grain) {
      ctx.globalAlpha = alpha;
      if (angle) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.drawImage(st.tip, -half, -half, size, size);
        ctx.restore();
      } else ctx.drawImage(st.tip, x - half, y - half, size, size);
      return;
    }
    const side = size + 2;
    const x0 = x - half - 1;
    const y0 = y - half - 1;
    const ts = Math.min(256, Math.max(2, Math.ceil(side)));
    const k = ts / side;
    const t = this.sctx;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = "source-over";
    t.globalAlpha = 1;
    t.clearRect(0, 0, ts, ts);
    t.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    t.drawImage(st.tip, x - half, y - half, size, size);
    t.globalCompositeOperation = "destination-in";
    const gs = st.brush.grainScale;
    t.setTransform(k * gs, 0, 0, k * gs, -x0 * k, -y0 * k);
    t.fillStyle = st.grain;
    t.fillRect(x0 / gs, y0 / gs, side / gs, side / gs);
    ctx.globalAlpha = alpha;
    ctx.drawImage(this.stampC, 0, 0, ts, ts, x0, y0, side, side);
  }

  private smudgeStep(st: Stroke, x: number, y: number, size: number, strength: number) {
    const prev = st.lastSmudge;
    st.lastSmudge = { x, y };
    if (!prev) return;
    const half = size / 2;
    const ts = Math.min(256, Math.max(2, Math.ceil(size)));
    const k = ts / size;
    const t = this.sctx;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = "source-over";
    t.globalAlpha = 1;
    t.clearRect(0, 0, ts, ts);
    // Source rectangle clamped to the layer (some browsers skip out-of-bounds sources).
    const sx0 = Math.max(0, prev.x - half);
    const sy0 = Math.max(0, prev.y - half);
    const sx1 = Math.min(this.width, prev.x + half);
    const sy1 = Math.min(this.height, prev.y + half);
    if (sx1 - sx0 < 1 || sy1 - sy0 < 1) return;
    t.drawImage(
      st.layer.canvas,
      sx0,
      sy0,
      sx1 - sx0,
      sy1 - sy0,
      (sx0 - (prev.x - half)) * k,
      (sy0 - (prev.y - half)) * k,
      (sx1 - sx0) * k,
      (sy1 - sy0) * k,
    );
    t.globalCompositeOperation = "destination-in";
    t.drawImage(st.tip, 0, 0, ts, ts);
    const lc = st.layer.ctx;
    lc.globalAlpha = strength;
    lc.globalCompositeOperation = st.layer.alphaLock ? "source-atop" : "source-over";
    lc.drawImage(this.stampC, 0, 0, ts, ts, x - half, y - half, size, size);
    lc.globalAlpha = 1;
    lc.globalCompositeOperation = "source-over";
  }

  private strokeRect(st: Stroke): Rect | null {
    if (st.bx1 < st.bx0) return null;
    if (st.sym.length > 1) return { x: 0, y: 0, w: this.width, h: this.height };
    const x0 = clamp(Math.floor(st.bx0), 0, this.width);
    const y0 = clamp(Math.floor(st.by0), 0, this.height);
    const x1 = clamp(Math.ceil(st.bx1), 0, this.width);
    const y1 = clamp(Math.ceil(st.by1), 0, this.height);
    if (x1 - x0 < 1 || y1 - y0 < 1) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  private endStroke(st: Stroke) {
    st.predicted = [];
    clearTimeout(st.holdTimer);
    const smudge = st.brush.kind === "smudge";
    if (!st.snapped) {
      const la = st.anchors[st.anchors.length - 1]!;
      if (Math.hypot(st.rawX - la.x, st.rawY - la.y) > 0.01) this.addAnchor(st, st.rawX, st.rawY, st.pressure);
      const end = st.anchors[st.anchors.length - 1]!;
      const lp = st.pts[st.pts.length - 1]!;
      const gap = Math.hypot(end.x - lp.x, end.y - lp.y);
      if (gap > 0.01) {
        const cnt = Math.max(1, Math.ceil(gap / Math.max(0.6, st.params.size * 0.04)));
        for (let i = 1; i <= cnt; i++) {
          const t = i / cnt;
          this.addPt(st, lp.x + (end.x - lp.x) * t, lp.y + (end.y - lp.y) * t, lp.p + (end.p - lp.p) * t);
        }
      }
      this.runWalker(st, st.walker, st.total, st.taperOut > 0, smudge ? null : this.bctx, true);
    }
    this.bctx.globalAlpha = 1;
    const rect = this.strokeRect(st);
    const layer = st.layer;
    this.stroke = null;
    if (rect) {
      if (smudge) {
        const before = this.bctx.getImageData(rect.x, rect.y, rect.w, rect.h);
        this.pushUndo({ t: "px", layerId: layer.id, x: rect.x, y: rect.y, data: before });
      } else {
        if (st.brush.wetEdge) this.wetEdge(rect, st.params.size);
        const before = layer.ctx.getImageData(rect.x, rect.y, rect.w, rect.h);
        this.pushUndo({ t: "px", layerId: layer.id, x: rect.x, y: rect.y, data: before });
        layer.ctx.globalAlpha = st.params.opacity;
        layer.ctx.globalCompositeOperation =
          st.brush.kind === "erase" ? "destination-out" : layer.alphaLock ? "source-atop" : "source-over";
        layer.ctx.drawImage(this.buffer, rect.x, rect.y, rect.w, rect.h, rect.x, rect.y, rect.w, rect.h);
        layer.ctx.globalAlpha = 1;
        layer.ctx.globalCompositeOperation = "source-over";
        if (st.brush.kind === "paint") this.onColorUsed?.(this.color);
      }
      layer.dirty = true;
      this.markDirty();
    }
    this.bctx.setTransform(1, 0, 0, 1, 0, 0);
    this.bctx.clearRect(0, 0, this.width, this.height);
    this.emit();
  }

  private cancelStroke() {
    const st = this.stroke;
    if (!st) return;
    st.predicted = [];
    clearTimeout(st.holdTimer);
    this.stroke = null;
    this.bctx.setTransform(1, 0, 0, 1, 0, 0);
    this.bctx.globalAlpha = 1;
    if (st.brush.kind === "smudge") {
      st.layer.ctx.globalCompositeOperation = "copy";
      st.layer.ctx.drawImage(this.buffer, 0, 0);
      st.layer.ctx.globalCompositeOperation = "source-over";
    }
    this.bctx.clearRect(0, 0, this.width, this.height);
    this.requestRender();
  }

  /** Watercolour wet edge: the inside of the stroke is thinned, leaving a darker rim. */
  private wetEdge(rect: Rect, size: number) {
    if (rect.w * rect.h > 16e6) return;
    const r = Math.max(1.5, size * 0.07);
    const tmp = makeCanvas(rect.w, rect.h);
    const t = ctx2d(tmp);
    t.drawImage(this.buffer, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
    t.globalCompositeOperation = "destination-in";
    for (const [dx, dy] of [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ] as const) {
      t.drawImage(this.buffer, rect.x, rect.y, rect.w, rect.h, dx, dy, rect.w, rect.h);
    }
    this.bctx.globalCompositeOperation = "destination-out";
    this.bctx.globalAlpha = 0.32;
    this.bctx.drawImage(tmp, rect.x, rect.y);
    this.bctx.globalAlpha = 1;
    this.bctx.globalCompositeOperation = "source-over";
    tmp.width = 0;
  }

  // ───────────────────────── persistence helpers ─────────────────────────
  toMeta(updatedAt: number): ProjectMeta {
    return {
      id: this.id,
      name: this.name,
      width: this.width,
      height: this.height,
      dpi: this.dpi,
      background: this.background,
      paper: this.paper,
      layers: this.layers.map(({ id, name, visible, opacity, blend, alphaLock, clip }) => ({
        id,
        name,
        visible,
        opacity,
        blend,
        alphaLock,
        clip,
      })),
      activeLayerId: this.activeId,
      createdAt: this.createdAt,
      updatedAt,
      syncedAt: this.syncedAt,
    };
  }

  get busy() {
    return this.stroke !== null;
  }
}

function union(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

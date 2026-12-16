// QuickShape: recognises a freehand stroke as a line, circle, oval or rectangle.
export interface P {
  x: number;
  y: number;
}

export type Shape =
  | { type: "line"; a: P; b: P }
  | { type: "ellipse"; cx: number; cy: number; rx: number; ry: number; circle: boolean }
  | { type: "rect"; x: number; y: number; w: number; h: number };

export const SHAPE_LABELS = { line: "Línea", circle: "Círculo", ellipse: "Óvalo", rect: "Rectángulo" } as const;

export function shapeLabel(s: Shape): string {
  if (s.type === "ellipse") return s.circle ? SHAPE_LABELS.circle : SHAPE_LABELS.ellipse;
  return SHAPE_LABELS[s.type];
}

export function detectShape(pts: P[]): Shape | null {
  if (pts.length < 4) return null;
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  let length = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (i > 0) length += Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y);
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  if (length < 12) return null;
  const chord = Math.hypot(last.x - first.x, last.y - first.y);

  // Line: the path barely deviates from its chord.
  if (chord > length * 0.82) {
    let maxDev = 0;
    for (const p of pts) {
      const dev = Math.abs((last.x - first.x) * (first.y - p.y) - (first.x - p.x) * (last.y - first.y)) / chord;
      maxDev = Math.max(maxDev, dev);
    }
    if (maxDev < chord * 0.09) return { type: "line", a: { ...first }, b: { ...last } };
    return null;
  }

  // Closed shapes: the stroke ends near where it started.
  if (chord > length * 0.22) return null;
  const w = maxX - minX;
  const h = maxY - minY;
  if (w < 6 || h < 6) return null;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const rx = w / 2;
  const ry = h / 2;
  let ellipseErr = 0;
  let rectErr = 0;
  for (const p of pts) {
    const nx = (p.x - cx) / rx;
    const ny = (p.y - cy) / ry;
    ellipseErr += Math.abs(Math.hypot(nx, ny) - 1);
    const dEdge = Math.min(Math.abs(p.x - minX), Math.abs(p.x - maxX), Math.abs(p.y - minY), Math.abs(p.y - maxY));
    rectErr += dEdge / Math.min(rx, ry);
  }
  ellipseErr /= pts.length;
  rectErr /= pts.length;
  if (Math.min(ellipseErr, rectErr) > 0.22) return null;
  if (rectErr < ellipseErr) return { type: "rect", x: minX, y: minY, w, h };
  const ratio = w / h;
  if (ratio > 0.86 && ratio < 1.16) {
    const r = (rx + ry) / 2;
    return { type: "ellipse", cx, cy, rx: r, ry: r, circle: true };
  }
  return { type: "ellipse", cx, cy, rx, ry, circle: false };
}

/** Clean polyline for a recognised shape. */
export function shapePoints(s: Shape): P[] {
  if (s.type === "line") return [s.a, s.b];
  if (s.type === "rect") {
    return [
      { x: s.x, y: s.y },
      { x: s.x + s.w, y: s.y },
      { x: s.x + s.w, y: s.y + s.h },
      { x: s.x, y: s.y + s.h },
      { x: s.x, y: s.y },
    ];
  }
  const n = Math.max(48, Math.round((s.rx + s.ry) / 3));
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    out.push({ x: s.cx + Math.cos(a) * s.rx, y: s.cy + Math.sin(a) * s.ry });
  }
  return out;
}

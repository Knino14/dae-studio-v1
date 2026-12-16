// Editable showcase painted with the same procedural tips and grain used by the drawing engine.
import { getBrush, grainTile, tintedTip } from "./brushes";
import { listProjects, putProject } from "./db";
import { canvasToBlob, createProject } from "./persistence";
import { ctx2d, makeCanvas, uid, type LayerMeta, type ProjectMeta } from "./types";

export const SHOWCASE_NAME = "Valle lila · prueba de pinceles";
const W = 1200;
const H = 900;
type Point = { x: number; y: number };

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Small stroke sampler for the showcase; regular drawing continues to use StudioEngine. */
function makePainter(canvas: HTMLCanvasElement) {
  const ctx = ctx2d(canvas);
  const scratch = makeCanvas(256, 256);
  const sctx = ctx2d(scratch);

  const stamp = (id: string, color: string, x: number, y: number, size: number, alpha: number, angle = 0) => {
    const brush = getBrush(id);
    const tip = tintedTip(brush, color);
    const grain = grainTile(brush);
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    if (!grain) {
      ctx.drawImage(tip, -size / 2, -size / 2, size, size);
    } else {
      const side = Math.min(256, Math.ceil(size + 2));
      const pattern = sctx.createPattern(grain, "repeat");
      sctx.setTransform(1, 0, 0, 1, 0, 0);
      sctx.globalAlpha = 1;
      sctx.globalCompositeOperation = "source-over";
      sctx.clearRect(0, 0, side, side);
      sctx.drawImage(tip, 0, 0, side, side);
      if (pattern) {
        sctx.globalCompositeOperation = "destination-in";
        sctx.fillStyle = pattern;
        sctx.fillRect(0, 0, side, side);
      }
      ctx.drawImage(scratch, 0, 0, side, side, -side / 2, -side / 2, side, side);
    }
    ctx.restore();
  };

  const stroke = (id: string, color: string, points: Point[], size: number, alpha = 0.8) => {
    const brush = getBrush(id);
    let n = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.max(1, Math.ceil(length / Math.max(1, brush.spacing * size)));
      const angle = brush.followDirection ? Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2 : 0;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        const pulse = 0.88 + Math.sin((n++ / 14) * Math.PI) * 0.12;
        stamp(id, color, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, size * pulse, alpha, angle);
      }
    }
  };
  return { ctx, stamp, stroke };
}

function polygon(ctx: CanvasRenderingContext2D, color: string, points: Point[]) {
  ctx.fillStyle = color;
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
}

function paintSky(canvas: HTMLCanvasElement) {
  const p = makePainter(canvas);
  const gradient = p.ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, "#7773b9");
  gradient.addColorStop(0.48, "#d7b8d9");
  gradient.addColorStop(1, "#f2d4ba");
  p.ctx.fillStyle = gradient;
  p.ctx.fillRect(0, 0, W, H);
  p.stroke("watercolor", "#b9c9f2", [{ x: -80, y: 170 }, { x: 420, y: 120 }, { x: 1280, y: 210 }], 190, 0.3);
  p.stroke("watercolor", "#efbdc8", [{ x: -100, y: 350 }, { x: 520, y: 290 }, { x: 1280, y: 360 }], 170, 0.25);
  p.stamp("glow-soft", "#ffe9ad", 940, 170, 280, 0.9);
  p.stamp("glow-soft", "#fff4cb", 940, 170, 150, 0.85);
  p.ctx.fillStyle = "#fff1bd";
  p.ctx.beginPath();
  p.ctx.arc(940, 170, 47, 0, Math.PI * 2);
  p.ctx.fill();
}

function paintMountains(canvas: HTMLCanvasElement) {
  const p = makePainter(canvas);
  polygon(p.ctx, "#756b96", [{ x: -80, y: 570 }, { x: 230, y: 245 }, { x: 410, y: 465 }, { x: 650, y: 215 }, { x: 940, y: 500 }, { x: 1110, y: 300 }, { x: 1280, y: 560 }]);
  polygon(p.ctx, "#a18cb0", [{ x: 80, y: 520 }, { x: 360, y: 330 }, { x: 530, y: 500 }, { x: 790, y: 315 }, { x: 1100, y: 560 }]);
  polygon(p.ctx, "#d8c7d9", [{ x: 185, y: 310 }, { x: 230, y: 245 }, { x: 285, y: 320 }, { x: 245, y: 302 }, { x: 220, y: 325 }]);
  polygon(p.ctx, "#e2d2df", [{ x: 590, y: 285 }, { x: 650, y: 215 }, { x: 720, y: 300 }, { x: 665, y: 275 }, { x: 630, y: 305 }]);
  p.stroke("oil", "#564f78", [{ x: 230, y: 255 }, { x: 340, y: 480 }, { x: 410, y: 550 }], 54, 0.55);
  p.stroke("oil", "#66567f", [{ x: 650, y: 225 }, { x: 790, y: 480 }, { x: 900, y: 550 }], 62, 0.52);
  p.stroke("brush-textured", "#c5a8c2", [{ x: 110, y: 520 }, { x: 360, y: 340 }, { x: 510, y: 510 }], 34, 0.48);
}

function paintHills(canvas: HTMLCanvasElement) {
  const p = makePainter(canvas);
  p.ctx.fillStyle = "#777b83";
  p.ctx.beginPath();
  p.ctx.moveTo(0, 560);
  p.ctx.bezierCurveTo(280, 440, 460, 580, 720, 520);
  p.ctx.bezierCurveTo(930, 470, 1080, 500, 1200, 550);
  p.ctx.lineTo(1200, 900);
  p.ctx.lineTo(0, 900);
  p.ctx.fill();
  p.ctx.fillStyle = "#596b65";
  p.ctx.beginPath();
  p.ctx.moveTo(0, 690);
  p.ctx.bezierCurveTo(280, 560, 530, 700, 790, 610);
  p.ctx.bezierCurveTo(970, 570, 1110, 660, 1200, 630);
  p.ctx.lineTo(1200, 900);
  p.ctx.lineTo(0, 900);
  p.ctx.fill();
  p.stroke("brush-textured", "#9a9b80", [{ x: -40, y: 635 }, { x: 340, y: 570 }, { x: 700, y: 650 }, { x: 1240, y: 565 }], 58, 0.4);
  p.stroke("crosshatch", "#343f4a", [{ x: 60, y: 800 }, { x: 450, y: 710 }, { x: 810, y: 790 }], 70, 0.2);
  p.stroke("halftone-dots", "#d4b48f", [{ x: 680, y: 690 }, { x: 1010, y: 640 }, { x: 1210, y: 720 }], 72, 0.22);
}

function paintFoliage(canvas: HTMLCanvasElement) {
  const p = makePainter(canvas);
  const rand = seeded(41);
  const trees = [
    { x: 105, y: 535, s: 1.15 },
    { x: 190, y: 585, s: 0.8 },
    { x: 1090, y: 530, s: 1.2 },
    { x: 1000, y: 585, s: 0.78 },
    { x: 1135, y: 640, s: 0.68 },
  ];
  for (const tree of trees) {
    p.stroke("oil", "#403d3d", [{ x: tree.x, y: tree.y + 130 * tree.s }, { x: tree.x + 5, y: tree.y }], 18 * tree.s, 0.85);
    for (let i = 0; i < 52; i++) {
      const a = rand() * Math.PI * 2;
      const radius = Math.sqrt(rand()) * 82 * tree.s;
      const x = tree.x + Math.cos(a) * radius;
      const y = tree.y + Math.sin(a) * radius * 0.7;
      const colors = ["#344f49", "#526c57", "#758069", "#938b72"];
      const color = colors[Math.floor(rand() * colors.length)] ?? "#526c57";
      p.stamp("leaves", color, x, y, (24 + rand() * 28) * tree.s, 0.85, rand() * Math.PI * 2);
    }
  }
  p.stroke("speckle", "#b4a58b", [{ x: 0, y: 850 }, { x: 380, y: 790 }, { x: 750, y: 860 }, { x: 1200, y: 800 }], 85, 0.35);
}

function paintFlowers(canvas: HTMLCanvasElement) {
  const p = makePainter(canvas);
  const rand = seeded(73);
  const colors = ["#f0c5dc", "#d8c5f3", "#f5d6a2", "#e5e0f4"];
  for (let i = 0; i < 32; i++) {
    const x = 45 + rand() * 1110;
    const y = 710 + rand() * 160;
    const h = 24 + rand() * 42;
    p.stroke("fineliner", "#344c40", [{ x, y }, { x: x + 4, y: y - h }], 2.2, 0.8);
    p.stamp("flowers", colors[i % colors.length] ?? "#f0c5dc", x + 4, y - h, 18 + rand() * 20, 0.9, rand() * Math.PI);
  }
  for (let i = 0; i < 18; i++) {
    const x = 700 + rand() * 430;
    const y = 55 + rand() * 310;
    p.stamp("star-sparkle", "#fff3cf", x, y, 9 + rand() * 18, 0.75, rand() * 0.4);
  }
  p.stroke("petals", "#edc4dc", [{ x: 120, y: 320 }, { x: 360, y: 390 }, { x: 540, y: 350 }], 24, 0.5);
}

function paintLinework(canvas: HTMLCanvasElement) {
  const p = makePainter(canvas);
  // A small cottage gives the demo fine lines, flat colour, shading and architectural detail.
  polygon(p.ctx, "#d8b99a", [{ x: 510, y: 575 }, { x: 650, y: 575 }, { x: 650, y: 690 }, { x: 510, y: 690 }]);
  polygon(p.ctx, "#76546b", [{ x: 480, y: 585 }, { x: 578, y: 500 }, { x: 680, y: 585 }]);
  polygon(p.ctx, "#a47b88", [{ x: 578, y: 500 }, { x: 680, y: 585 }, { x: 650, y: 602 }, { x: 570, y: 530 }]);
  p.ctx.fillStyle = "#4b4655";
  p.ctx.fillRect(558, 620, 43, 70);
  p.ctx.fillStyle = "#f4d9a5";
  p.ctx.fillRect(615, 610, 23, 28);
  p.stroke("gpen", "#3c3748", [{ x: 480, y: 585 }, { x: 578, y: 500 }, { x: 680, y: 585 }], 5, 0.9);
  p.stroke("fineliner", "#493e4c", [{ x: 510, y: 575 }, { x: 510, y: 690 }, { x: 650, y: 690 }, { x: 650, y: 575 }], 3, 0.9);
  p.stroke("fineliner", "#6a5260", [{ x: 626, y: 610 }, { x: 626, y: 638 }], 2, 0.9);
  p.stroke("fineliner", "#6a5260", [{ x: 615, y: 624 }, { x: 638, y: 624 }], 2, 0.9);
  p.stroke("gpen", "#494158", [{ x: 120, y: 560 }, { x: 230, y: 255 }, { x: 410, y: 465 }, { x: 650, y: 225 }, { x: 820, y: 450 }], 4, 0.5);
  p.stroke("gpen", "#50465e", [{ x: 780, y: 170 }, { x: 796, y: 158 }, { x: 812, y: 170 }, { x: 828, y: 158 }], 3, 0.8);
  p.stroke("gpen", "#50465e", [{ x: 840, y: 210 }, { x: 852, y: 201 }, { x: 864, y: 210 }, { x: 876, y: 201 }], 2.5, 0.75);
  p.stroke("fabric-weave", "#ead0b7", [{ x: 515, y: 595 }, { x: 640, y: 595 }], 24, 0.25);
}

/** Creates once, then reopens the same editable local-first project. */
export async function ensureShowcaseProject(): Promise<ProjectMeta> {
  const existing = (await listProjects()).find((p) => p.name === SHOWCASE_NAME);
  if (existing) return existing;
  const meta = await createProject({ name: SHOWCASE_NAME, width: W, height: H, dpi: 300, background: "#eee8f4", paper: "fine" });
  const base = meta.layers[0];
  if (!base) throw new Error("No se pudo preparar la obra de prueba");

  const names = ["Cielo · acuarela y luz", "Montañas · óleo", "Colinas · tramas", "Follaje · hojas", "Flores y destellos", "Líneas y detalles"] as const;
  const canvases = names.map(() => makeCanvas(W, H));
  const painters = [paintSky, paintMountains, paintHills, paintFoliage, paintFlowers, paintLinework];
  canvases.forEach((canvas, i) => painters[i]?.(canvas));

  const contentLayers: LayerMeta[] = names.map((name, i) => ({
    id: i === 0 ? base.id : uid(),
    name,
    visible: true,
    opacity: 1,
    blend: "normal",
    alphaLock: false,
    clip: false,
  }));
  const drawingLayer: LayerMeta = { id: uid(), name: "Capa para dibujar", visible: true, opacity: 1, blend: "normal", alphaLock: false, clip: false };
  const thumbCanvas = makeCanvas(480, 360);
  const tctx = ctx2d(thumbCanvas);
  tctx.fillStyle = "#eee8f4";
  tctx.fillRect(0, 0, 480, 360);
  for (const canvas of canvases) tctx.drawImage(canvas, 0, 0, 480, 360);
  const blobs = new Map<string, Blob>();
  for (let i = 0; i < canvases.length; i++) blobs.set(contentLayers[i]!.id, await canvasToBlob(canvases[i]!));
  const showcase: ProjectMeta = {
    ...meta,
    layers: [...contentLayers, drawingLayer],
    activeLayerId: drawingLayer.id,
    updatedAt: Date.now(),
    thumb: await canvasToBlob(thumbCanvas, "image/jpeg", 0.88),
  };
  await putProject(showcase, blobs);
  for (const canvas of canvases) canvas.width = 0;
  thumbCanvas.width = 0;
  return showcase;
}

// Procedural paper textures, drawn over the artwork with "multiply".
import { ctx2d, makeCanvas, type PaperTexture } from "./types";

const cache = new Map<PaperTexture, HTMLCanvasElement>();

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function paperTile(kind: PaperTexture): HTMLCanvasElement | null {
  if (kind === "none") return null;
  const hit = cache.get(kind);
  if (hit) return hit;
  const S = 256;
  const c = makeCanvas(S, S);
  const ctx = ctx2d(c);
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const rand = rng(kind.length * 7919 + 13);
  // Low-frequency value noise on a wrapping lattice so the tile repeats seamlessly.
  const lattice = (n: number) => {
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = rand();
    return (x: number, y: number) => {
      const fx = (x / S) * n;
      const fy = (y / S) * n;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const a = g[(iy % n) * n + (ix % n)]!;
      const b = g[(iy % n) * n + ((ix + 1) % n)]!;
      const cc = g[((iy + 1) % n) * n + (ix % n)]!;
      const dd = g[((iy + 1) % n) * n + ((ix + 1) % n)]!;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      return a + (b - a) * sx + (cc - a) * sy + (a - b - cc + dd) * sx * sy;
    };
  };
  const n1 = lattice(64);
  const n2 = lattice(16);
  const n3 = lattice(128);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 1;
      if (kind === "fine") v = 1 - 0.1 * rand() - 0.05 * n3(x, y);
      else if (kind === "watercolor") v = 1 - 0.2 * n1(x, y) - 0.12 * n2(x, y) - 0.04 * rand();
      else if (kind === "canvas") {
        const wx = 0.5 + 0.5 * Math.sin((x / S) * Math.PI * 2 * 32);
        const wy = 0.5 + 0.5 * Math.sin((y / S) * Math.PI * 2 * 32);
        v = 1 - 0.16 * Math.max(wx, wy) * (0.7 + 0.3 * n1(x, y)) - 0.04 * rand();
      } else v = 1 - 0.14 * n3(x, y) - 0.1 * (rand() > 0.82 ? rand() : 0) - 0.05 * n2(x, y);
      const g = Math.round(255 * Math.max(0, Math.min(1, v)));
      const i = (y * S + x) * 4;
      d[i] = g;
      d[i + 1] = g;
      d[i + 2] = g;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  cache.set(kind, c);
  return c;
}

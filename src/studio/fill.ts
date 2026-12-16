// ColorDrop flood fill: tolerance-based scanline fill on a reference image,
// grown by one pixel so anti-aliased outlines leave no light gap.
export interface FillResult {
  mask: Uint8Array;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function floodFill(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  sx: number,
  sy: number,
  tolerance: number,
): FillResult | null {
  sx = Math.floor(sx);
  sy = Math.floor(sy);
  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return null;
  const tol = Math.round(Math.min(1, Math.max(0, tolerance)) * 255);
  const seed = (sy * width + sx) * 4;
  const r0 = data[seed]!;
  const g0 = data[seed + 1]!;
  const b0 = data[seed + 2]!;
  const a0 = data[seed + 3]!;
  const mask = new Uint8Array(width * height);
  const match = (i: number) => {
    if (mask[i]) return false;
    const p = i * 4;
    return (
      Math.abs(data[p]! - r0) <= tol &&
      Math.abs(data[p + 1]! - g0) <= tol &&
      Math.abs(data[p + 2]! - b0) <= tol &&
      Math.abs(data[p + 3]! - a0) <= tol
    );
  };
  let x0 = sx;
  let x1 = sx;
  let y0 = sy;
  let y1 = sy;
  const stack: number[] = [sx, sy];
  while (stack.length) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    let i = y * width + x;
    if (!match(i)) continue;
    while (x > 0 && match(i - 1)) {
      x--;
      i--;
    }
    let up = false;
    let down = false;
    while (x < width && match(i)) {
      mask[i] = 1;
      if (y > 0) {
        const m = match(i - width);
        if (m && !up) stack.push(x, y - 1);
        up = m;
      }
      if (y < height - 1) {
        const m = match(i + width);
        if (m && !down) stack.push(x, y + 1);
        down = m;
      }
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      x++;
      i++;
    }
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  // Grow by one pixel (value 2 marks the grown rim).
  const gx0 = Math.max(0, x0 - 1);
  const gy0 = Math.max(0, y0 - 1);
  const gx1 = Math.min(width - 1, x1 + 1);
  const gy1 = Math.min(height - 1, y1 + 1);
  for (let y = gy0; y <= gy1; y++) {
    for (let x = gx0; x <= gx1; x++) {
      const i = y * width + x;
      if (mask[i]) continue;
      if (
        (x > 0 && mask[i - 1] === 1) ||
        (x < width - 1 && mask[i + 1] === 1) ||
        (y > 0 && mask[i - width] === 1) ||
        (y < height - 1 && mask[i + width] === 1)
      ) {
        mask[i] = 2;
      }
    }
  }
  return { mask, x0: gx0, y0: gy0, x1: gx1, y1: gy1 };
}

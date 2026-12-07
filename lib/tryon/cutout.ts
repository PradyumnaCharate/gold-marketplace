/**
 * Best-effort background removal for a product photo shot on a plain background: flood-fill from the border over pixels close to the
 * border colour, so whites inside the piece are kept. Pure (works on RGBA data), returns false when the border is not a plain colour
 * (then the photo is left untouched and the overlay shows the whole picture).
 */
export function removeBackground(data: Uint8ClampedArray, w: number, h: number, tolerance = 42): boolean {
  const idx = (x: number, y: number) => (y * w + x) * 4;
  const border: number[][] = [];
  for (let x = 0; x < w; x++) border.push([x, 0], [x, h - 1]);
  for (let y = 1; y < h - 1; y++) border.push([0, y], [w - 1, y]);
  const ch = [0, 1, 2].map((c) => border.map(([x, y]) => data[idx(x, y) + c]).sort((a, b) => a - b)[Math.floor(border.length / 2)]);
  const near = (i: number) => Math.hypot(data[i] - ch[0], data[i + 1] - ch[1], data[i + 2] - ch[2]) < tolerance;
  const plain = border.filter(([x, y]) => near(idx(x, y))).length / border.length;
  if (plain < 0.9) return false;
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  for (const [x, y] of border) if (near(idx(x, y)) && !bg[y * w + x]) { bg[y * w + x] = 1; stack.push(y * w + x); }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w;
    const y = (p - x) / w;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx;
      if (!bg[q] && near(q * 4)) { bg[q] = 1; stack.push(q); }
    }
  }
  for (let p = 0; p < w * h; p++) {
    if (bg[p]) { data[p * 4 + 3] = 0; continue; }
    const x = p % w;
    const y = (p - x) / w;
    // one soft pixel at the cut edge
    if ((x > 0 && bg[p - 1]) || (x < w - 1 && bg[p + 1]) || (y > 0 && bg[p - w]) || (y < h - 1 && bg[p + w])) data[p * 4 + 3] = 150;
  }
  return true;
}

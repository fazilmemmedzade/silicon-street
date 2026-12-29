/** Plitə toru üzərində yol tapma (BFS, 8 istiqamət, künc kəsmədən). */
export interface Point {
  x: number;
  y: number;
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/**
 * `from` nöqtəsindən `to` nöqtəsinə piksel ara nöqtələri qaytarır.
 * Hədəf bağlı və ya əlçatmazdırsa, ona ən yaxın əlçatan plitəyə aparır.
 */
export function findPath(solid: boolean[][], tile: number, from: Point, to: Point): Point[] {
  const rows = solid.length;
  const cols = solid[0].length;
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows && !solid[y][x];
  const sx = Math.floor(from.x / tile);
  const sy = Math.floor(from.y / tile);
  const gx = Math.floor(to.x / tile);
  const gy = Math.floor(to.y / tile);
  const start = sy * cols + sx;
  const prev = new Int32Array(rows * cols).fill(-1);
  prev[start] = start;
  const queue = [start];
  let best = start;
  let bestDist = Infinity;

  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % cols;
    const cy = Math.floor(cur / cols);
    const d = Math.hypot(cx - gx, cy - gy);
    if (d < bestDist) {
      bestDist = d;
      best = cur;
      if (d === 0) break;
    }
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!free(nx, ny) || prev[ny * cols + nx] !== -1) continue;
      if (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy))) continue;
      prev[ny * cols + nx] = cur;
      queue.push(ny * cols + nx);
    }
  }

  const path: Point[] = [];
  for (let c = best; c !== start; c = prev[c]) {
    path.push({ x: ((c % cols) + 0.5) * tile, y: (Math.floor(c / cols) + 0.5) * tile });
  }
  path.reverse();
  if (bestDist === 0 && free(gx, gy)) {
    if (path.length) path[path.length - 1] = { ...to };
    else path.push({ ...to });
  }

  // Düz görünən hissələri birləşdir ki, hərəkət pilləvari olmasın
  const clear = (a: Point, b: Point) => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4);
    for (let i = 0; i <= steps; i++) {
      const x = a.x + ((b.x - a.x) * i) / (steps || 1);
      const y = a.y + ((b.y - a.y) * i) / (steps || 1);
      for (const ox of [-8, 8]) {
        for (const oy of [-8, 8]) {
          if (!free(Math.floor((x + ox) / tile), Math.floor((y + oy) / tile))) return false;
        }
      }
    }
    return true;
  };
  const smooth: Point[] = [];
  let anchor = from;
  for (let i = 0; i < path.length; i++) {
    if (i === path.length - 1 || !clear(anchor, path[i + 1])) {
      smooth.push(path[i]);
      anchor = path[i];
    }
  }
  return smooth;
}

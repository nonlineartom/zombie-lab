// The way to the player: distance fields over a grid, one for zombies that trained on broken ground and one for those that did not.
// The only thing a route gives a zombie is where to look for the player. How it gets there is up to its own network.
import { barrels, boxes, BARREL, DEEP, heapHeight, hill, HX, HY } from './level.ts';

const C = 0.4, X0 = -(HX + DEEP + 1), Y0 = -(HY + DEEP + 1), W = Math.ceil((-2 * X0) / C), H = Math.ceil((-2 * Y0) / C), N = W * H;
const cellX = (x: number) => Math.min(Math.max(Math.floor((x - X0) / C), 0), W - 1), cellY = (y: number) => Math.min(Math.max(Math.floor((y - Y0) / C), 0), H - 1);

export class Routes {
  private solid = new Uint8Array(N); private near = new Uint8Array(N); private rough = new Float32Array(N); private bodies = new Float32Array(N); private high = new Float32Array(N);
  private fields = [new Float32Array(N), new Float32Array(N)];
  private heap: number[] = []; private alive = barrels.map(() => true);
  constructor(height: ReturnType<typeof heapHeight>) {
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = X0 + (i + 0.5) * C, h = Math.max(height(x, Y0 + (j + 0.5) * C) - hill(x), 0); this.rough[j * W + i] = Math.min(h / 0.25, 1.6); this.high[j * W + i] = hill(x); }
    this.paint();
  }
  burst(i: number) { this.alive[i] = false; this.paint(); }
  private paint() {
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = X0 + (i + 0.5) * C, y = Y0 + (j + 0.5) * C; let gap = Infinity;
      for (const b of boxes) gap = Math.min(gap, Math.hypot(Math.max(Math.abs(x - b.x) - b.w / 2, 0), Math.max(Math.abs(y - b.y) - b.d / 2, 0)));
      barrels.forEach((b, k) => { if (this.alive[k]) gap = Math.min(gap, Math.hypot(x - b.x, y - b.y) - BARREL.r); });
      if (Math.abs(x) > HX && Math.abs(y) > HY) gap = 0;
      this.solid[j * W + i] = gap < 0.3 ? 1 : 0; this.near[j * W + i] = gap < 0.75 ? 1 : 0;
    }
  }
  /** Spread from the player. `down`: bodies on the ground, which are worth a small detour. */
  update(which: 0 | 1, px: number, py: number, down: { x: number; y: number }[]) {
    const f = this.fields[which], q = this.heap; f.fill(Infinity); q.length = 0; this.bodies.fill(0);
    for (const b of down) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const c = (cellY(b.y) + dj) * W + cellX(b.x) + di; if (c >= 0 && c < N) this.bodies[c] = 1.6; }
    const s = this.free(px, py); f[s] = 0; push(q, f, s);
    while (q.length) {
      const c = pop(q, f), i = c % W, j = (c - i) / W, d = f[c];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= W || b >= H) continue;
        const n = b * W + a; if (this.solid[n] || this.cliff(c, n) || (di && dj && (this.solid[j * W + a] || this.solid[b * W + i]))) continue;
        const cost = d + C * (di && dj ? 1.4142 : 1) * (1 + 1.2 * this.near[n] + this.bodies[n] + (which ? -0.12 : 9) * this.rough[n]);
        if (cost < f[n] - 1e-4) { const fresh = f[n] === Infinity; f[n] = cost; push(q, f, n); void fresh; }
      }
    }
  }
  /** Too much of a step to walk up or down: the sides of the deck. */
  private cliff(a: number, b: number) { return Math.abs(this.high[a] - this.high[b]) > 0.3; }
  private free(x: number, y: number) { // nearest open cell: a body pressed against a wall stands in a closed one
    const i = cellX(x), j = cellY(y); let best = j * W + i, far = Infinity; if (!this.solid[best]) return best;
    for (let b = Math.max(j - 3, 0); b <= Math.min(j + 3, H - 1); b++) for (let a = Math.max(i - 3, 0); a <= Math.min(i + 3, W - 1); a++) { const d = (a - i) ** 2 + (b - j) ** 2; if (!this.solid[b * W + a] && d < far) { far = d; best = b * W + a; } }
    return best;
  }
  /** Can it walk straight there? */
  clear(which: 0 | 1, x: number, y: number, tx: number, ty: number) {
    const n = Math.ceil(Math.hypot(tx - x, ty - y) / (C * 0.5));
    let last = cellY(y) * W + cellX(x);
    for (let k = 1; k <= n; k++) { const c = cellY(y + ((ty - y) * k) / n) * W + cellX(x + ((tx - x) * k) / n); if (k > 2 && k < n - 2 && this.solid[c]) return false; if (this.cliff(last, c)) return false; last = c; if (!which && this.rough[c] > 0.08) return false; }
    return true;
  }
  /** A point to make for, and how far the player is along the way. */
  toward(which: 0 | 1, x: number, y: number, px: number, py: number): { x: number; y: number; far: number } {
    const f = this.fields[which], direct = Math.hypot(px - x, py - y);
    if ((direct < 1.6 && !this.cliff(cellY(y) * W + cellX(x), cellY(py) * W + cellX(px))) || (direct < 9 && this.clear(which, x, y, px, py))) return { x: px, y: py, far: direct };
    let c = this.free(x, y), bx = px, by = py; const far = f[c];
    for (let k = 0; k < 12; k++) {
      const i = c % W, j = (c - i) / W; let best = c;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= W || b >= H) continue; const n = b * W + a; if (f[n] < f[best] && !this.cliff(c, n) && !(di && dj && (this.solid[j * W + a] || this.solid[b * W + i]))) best = n; }
      if (best === c) break; c = best;
      const nx = X0 + ((c % W) + 0.5) * C, ny = Y0 + (Math.floor(c / W) + 0.5) * C;
      if (k > 2 && !this.clear(which, x, y, nx, ny)) break; bx = nx; by = ny;
    }
    return { x: bx, y: by, far: Number.isFinite(far) ? far : direct };
  }
}
function push(q: number[], f: Float32Array, c: number) { let i = q.push(c) - 1; while (i) { const p = (i - 1) >> 1; if (f[q[p]] <= f[c]) break; q[i] = q[p]; i = p; } q[i] = c; }
function pop(q: number[], f: Float32Array) {
  const top = q[0], last = q.pop()!; if (!q.length) return top; let i = 0;
  for (;;) { let k = 2 * i + 1; if (k >= q.length) break; if (k + 1 < q.length && f[q[k + 1]] < f[q[k]]) k++; if (f[q[k]] >= f[last]) break; q[i] = q[k]; i = k; }
  q[i] = last; return top;
}

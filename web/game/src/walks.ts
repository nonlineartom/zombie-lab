// One walk of each kind, done by its own network in its own body on the plain, and a stretch of it that ends as it began. Those too far off or too
// hidden to matter repeat these steps (echo.ts). Nobody drew or captured them; and because the whole state is kept, not just the look of it, one
// of them can be given a real body again in the middle of a step.
import type { MainModule } from '@mujoco/mujoco';
import { HX, setOpen, type Gate } from './level.ts';
import { World, type Assets } from './world.ts';

export interface Walk {
  id: string; /** Frames, 50 a second. Frame n would be frame 0 again. */ n: number; bodies: number;
  /** Ground covered since frame 0, along the way he goes and to his left. One more than n: the last is the length of the loop. */ path: Float32Array;
  /** Every body against the point on the ground he has got to, walking along +x. Turns are w first. */ pos: Float32Array; rot: Float32Array;
  /** The solver's state, with the root at that same point, and what the network last asked for. */ q: Float32Array; v: Float32Array; a: Float32Array; nq: number; nv: number; na: number;
}
/** q turned by `yaw` about the vertical. */
export function spin(q: ArrayLike<number>, o: number, c: number, s: number, out: { [k: number]: number }, p: number) { const w = q[o], x = q[o + 1], y = q[o + 2], z = q[o + 3]; out[p] = c * w - s * z; out[p + 1] = c * x - s * y; out[p + 2] = c * y + s * x; out[p + 3] = c * z + s * w; }

const WARM = 120, LONG = 420;
export async function rehearse(mj: MainModule, a: Assets, ids: string[]): Promise<Walk[]> {
  setOpen(true); const out = new Map<string, Walk>();
  for (let take = 0; take < 4 && out.size < ids.length; take++) {
    const cast = ids.filter((id) => !out.has(id)), w = await World.build(mj, a, cast, [], -2, 40 + take, [], { x: -13, y: 0 }); w.safe = w.fixed = true;
    w.enterAll(cast.map((_, i): Gate => ({ x: HX + 52 + 3 * (i % 2), y: (i - (cast.length - 1) / 2) * 2.6, yaw: Math.PI, name: 'plain' })), 1.1, 0);
    const d = w.pack.data, tape = cast.map(() => ({ x: [] as Float32Array[], r: [] as Float32Array[], q: [] as Float32Array[], v: [] as Float32Array[], a: [] as Float32Array[], up: [] as boolean[] }));
    for (let k = 0; k < WARM + LONG; k++) {
      w.tick({ vx: 0, vy: 0, run: false, yaw: 0 }); w.frame(); if (k < WARM) continue; const xp = d.xpos as Float64Array, xq = d.xquat as Float64Array, qp = d.qpos as Float64Array, qv = d.qvel as Float64Array;
      w.slots.forEach((s, i) => { const t = tape[i], b = w.binding.slots[i].bodies, z = s.sim; t.x.push(Float32Array.from(b.flatMap(([, j]) => [xp[3 * j], xp[3 * j + 1], xp[3 * j + 2]]))); t.r.push(Float32Array.from(b.flatMap(([, j]) => [xq[4 * j], xq[4 * j + 1], xq[4 * j + 2], xq[4 * j + 3]]))); t.q.push(Float32Array.from(qp.subarray(z.rootQ, z.rootQ + s.dof + 1))); t.v.push(Float32Array.from(qv.subarray(z.rootV, z.rootV + s.dof))); t.a.push(Float32Array.from(z.prevAction)); t.up.push(z.posture().up); });
    }
    cast.forEach((id, i) => { const l = loop(id, tape[i]); if (l) out.set(id, l); }); w.dispose();
  }
  return [...out.values()];
}
type Tape = { x: Float32Array[]; r: Float32Array[]; q: Float32Array[]; v: Float32Array[]; a: Float32Array[]; up: boolean[] };
function loop(id: string, t: Tape): Walk | null {
  const nb = t.x[0].length / 3, T = t.x.length; let best = Infinity, from = 0, to = 0;
  for (let i = 0; i < T - 60; i += 2) for (let j = i + 50; j < Math.min(T - 1, i + 260); j++) { // the pair of moments most alike, in shape and in movement
    const A = t.x[i], B = t.x[j], A1 = t.x[i + 1], B1 = t.x[j + 1]; let e = 0;
    for (let b = 1; b < nb && e < best; b++) for (let c = 0; c < 3; c++) { const o = 3 * b + c, p = A[o] - A[c] - (B[o] - B[c]), v = (A1[o] - A[o] - (B1[o] - B[o])) * 8; e += p * p + v * v; }
    e += 4 * (A[2] - B[2]) ** 2; if (e < best && t.up.slice(i, j).every(Boolean) && Math.hypot(B[0] - A[0], B[1] - A[1]) > 0.012 * (j - i) * 0.5) { best = e; from = i; to = j; }
  }
  if (!Number.isFinite(best)) return null;
  const n = to - from, X = t.x[from], Y = t.x[to], L = Math.hypot(Y[0] - X[0], Y[1] - X[1]), c = (Y[0] - X[0]) / L, s = (Y[1] - X[1]) / L, hc = Math.sqrt((1 + c) / 2), hs = -Math.sign(s || 1) * Math.sqrt(Math.max(0, (1 - c) / 2)); // turn the way he went on to +x
  const nq = t.q[0].length, nv = t.v[0].length, na = t.a[0].length, w: Walk = { id, n, bodies: nb, path: new Float32Array(2 * (n + 1)), pos: new Float32Array(3 * nb * n), rot: new Float32Array(4 * nb * n), q: new Float32Array(nq * n), v: new Float32Array(nv * n), a: new Float32Array(na * n), nq, nv, na };
  for (let k = 0; k <= n; k++) { const P = t.x[from + k], dx = P[0] - X[0], dy = P[1] - X[1]; w.path[2 * k] = c * dx + s * dy; w.path[2 * k + 1] = c * dy - s * dx; }
  for (let k = 0; k < n; k++) {
    const P = t.x[from + k], R = t.r[from + k], q = t.q[from + k], v = t.v[from + k];
    for (let b = 0; b < nb; b++) { const dx = P[3 * b] - P[0], dy = P[3 * b + 1] - P[1], o = 3 * (nb * k + b); w.pos[o] = c * dx + s * dy; w.pos[o + 1] = c * dy - s * dx; w.pos[o + 2] = P[3 * b + 2]; spin(R, 4 * b, hc, hs, w.rot, 4 * (nb * k + b)); }
    w.q.set(q, nq * k); w.q[nq * k] = w.q[nq * k + 1] = 0; spin(q, 3, hc, hs, w.q, nq * k + 3); w.v.set(v, nv * k); w.v[nv * k] = c * v[0] + s * v[1]; w.v[nv * k + 1] = c * v[1] - s * v[0]; w.a.set(t.a[from + k], na * k);
  }
  return w;
}

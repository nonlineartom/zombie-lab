// Uneven ground for the solo page (?ground=broken|blocks|rubble|walls|mixed&hard=0..1&seed=N&still). Boxes sunk into the floor, as in training (terrain_xml in
// train/zfast/env.py, t_* in zenv.c). Pieces collapse, heave up, or sink and tip when stood on. Only the ground is ever moved, never the zombie.
// A game with its own terrain needs none of this: give Sim.ground a function that returns the height at a point.
import type { Sim } from './sim.ts';

export const GROUNDS = ['broken', 'blocks', 'rubble', 'walls', 'mixed'] as const;
type Kind = (typeof GROUNDS)[number];
interface Piece { s: [number, number, number]; p: [number, number, number]; q: [number, number, number, number]; R: number[]; v: number; goal: number; loose: boolean; mocap: number; geom: number }

const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const HALF = 0.6;

export class Terrain {
  private pieces: Piece[] = [];
  private sim: Sim | null = null;
  private r: () => number;
  private event = 2;
  readonly kind: Kind; readonly hard: number; private seed: number; private still: boolean; private count: number;
  constructor(kind: Kind, hard: number, seed: number, still = false, count = 110) { this.kind = kind; this.hard = hard; this.seed = seed; this.still = still; this.count = count; this.r = random(seed); }

  static from(params: URLSearchParams): Terrain | null {
    const kind = params.get('ground') as Kind | null; if (!kind) return null;
    return new Terrain(GROUNDS.includes(kind) ? kind : 'mixed', Math.min(Math.max(Number(params.get('hard') ?? 0.6), 0), 1), Number(params.get('seed') ?? 1), params.has('still'));
  }

  private between(a: number, b: number) { return a + (b - a) * this.r(); }

  /** The physics world with the pieces added, waiting out of sight. */
  into(xml: string): string {
    this.r = random(this.seed); this.pieces = [];
    const out: string[] = [];
    for (let i = 0; i < this.count; i++) {
      const f = i / this.count, s: [number, number, number] = f < 0.55 ? [this.between(0.14, 0.5), this.between(0.14, 0.5), HALF] : f < 0.85 ? [this.between(0.35, 0.8), this.between(0.35, 0.8), HALF] : [this.between(0.07, 0.28), this.between(1, 1.6), HALF];
      const g = this.between(0.3, 0.5), warm = this.between(-0.02, 0.05);
      out.push(`<body name="tb${i}" mocap="true" pos="${40 + i} 40 -3"><geom name="t${i}" type="box" size="${s.map((v) => v.toFixed(3)).join(' ')}" contype="0" conaffinity="2" friction="1 0.02 0.01" rgba="${(g + warm).toFixed(2)} ${g.toFixed(2)} ${(g - warm).toFixed(2)} 1"/></body>`);
      this.pieces.push({ s: s.map((v) => Number(v.toFixed(3))) as Piece['s'], p: [40 + i, 40, -3], q: [1, 0, 0, 0], R: [1, 0, 0, 0, 1, 0, 0, 0, 1], v: 0, goal: -3, loose: false, mocap: -1, geom: -1 });
    }
    return xml.replace('  </worldbody>', out.join('\n') + '\n  </worldbody>');
  }

  attach(sim: Sim) {
    this.sim = sim; const m = sim.model;
    this.pieces.forEach((p, i) => { p.geom = sim.mj.mj_name2id(m, 5, `t${i}`); p.mocap = (m.body_mocapid as Int32Array)[(m.geom_bodyid as Int32Array)[p.geom]]; });
    sim.ground = this.height;
  }

  private write(p: Piece) {
    const [w, x, y, z] = p.q, d = this.sim!.data;
    p.R = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
    (d.mocap_pos as Float64Array).set(p.p, 3 * p.mocap); (d.mocap_quat as Float64Array).set(p.q, 4 * p.mocap);
  }

  private top(p: Piece, x: number, y: number): number {
    const R = p.R, s = p.s, X = x - p.p[0] - R[2] * s[2], Y = y - p.p[1] - R[5] * s[2], Z = -(R[2] * X + R[5] * Y) / R[8];
    if (Math.abs(R[0] * X + R[3] * Y + R[6] * Z) > s[0] || Math.abs(R[1] * X + R[4] * Y + R[7] * Z) > s[1]) return 0;
    return p.p[2] + R[8] * s[2] + Z;
  }

  /** Height of the ground at a point, m. */
  height = (x: number, y: number): number => { let h = 0; for (const p of this.pieces) if (Math.abs(p.p[0] - x) < 1.8 && Math.abs(p.p[1] - y) < 1.8) h = Math.max(h, this.top(p, x, y)); return h; };

  /** A fresh field between the zombie (at the origin) and the player, clear of both at the start. Call after every reset of the world. */
  lay(playerX: number) {
    this.r = random(this.seed); this.event = this.between(1, 4);
    const leg = this.sim!.crawler ? 0.38 : (this.sim!.model.qpos0 as Float64Array)[this.sim!.rootQ + 2], top = 0.62 * leg * this.hard; let bars = 0;
    this.pieces.forEach((p) => {
      const bar = p.s[1] > 3 * p.s[0], kind = this.kind === 'mixed' ? GROUNDS[Math.floor(this.r() * 4)] : this.kind, reach = Math.hypot(p.s[0], p.s[1]); let x = 0, y = 0;
      for (let k = 0; k < 40; k++) {
        if (kind === 'walls' && bar) { x = 1.1 + 1.3 * (bars % 7) + this.between(-0.2, 0.2); y = (Math.floor(bars / 7) - 1) * 2.4 + this.between(-0.3, 0.3); } else { x = this.between(-4, 9); y = this.between(-4.5, 4.5); }
        if (kind === 'rubble') { const a = this.between(0, 2 * Math.PI), r = 2.6 * Math.sqrt(this.r()); x = playerX * 0.5 + r * Math.cos(a); y = r * Math.sin(a); }
        if (Math.hypot(x, y) > reach + 0.5 && Math.hypot(x - playerX, y) > reach + 0.4) break;
        if (k === 39) x = -20;
      }
      if (bar && kind === 'walls') bars++;
      let h = kind === 'broken' ? this.between(0.1, 0.45) : kind === 'blocks' ? this.between(0.15, 1) : kind === 'rubble' ? this.between(0.4, 1) * Math.max(1.15 - 0.36 * Math.hypot(x - playerX * 0.5, y), 0.1) : bar ? this.between(0.5, 1) : this.between(0.05, 0.3);
      let tilt = 0.24 * this.hard * (kind === 'blocks' ? 0.15 : kind === 'walls' ? 0.4 : 1); h *= top; if (bar && kind !== 'walls') h *= 0.6;
      tilt = Math.min(tilt, (0.9 * h) / Math.max(p.s[0], p.s[1]) + 0.03);
      const yaw = kind === 'walls' && bar ? this.between(-0.35, 0.35) : kind === 'blocks' ? (Math.floor(this.r() * 4) * Math.PI) / 2 + this.between(-0.1, 0.1) : this.between(-Math.PI, Math.PI);
      const tx = this.between(-tilt, tilt), ty = this.between(-tilt, tilt), t = Math.hypot(tx, ty) || 1e-9, a = [Math.cos(t / 2), (tx / t) * Math.sin(t / 2), (ty / t) * Math.sin(t / 2)], c = Math.cos(yaw / 2), s = Math.sin(yaw / 2);
      p.q = [a[0] * c, a[1] * c + a[2] * s, a[2] * c - a[1] * s, a[0] * s];
      p.p = [x, y, h - HALF]; p.v = 0; p.goal = p.p[2]; p.loose = !this.still && this.r() < 0.25; this.write(p);
    });
    this.sim!.mj.mj_forward(this.sim!.model, this.sim!.data);
  }

  /** Once per control interval: collapses, heaves, and pieces that give under the zombie's weight. */
  step(dt: number, near: [number, number]) {
    if (this.still || !this.sim) return;
    const sim = this.sim, share = 0.25 * sim.totalMass * 9.81;
    if ((this.event -= dt) < 0) {
      this.event = -Math.log(1 - 0.999 * this.r()) / 0.35;
      const close = this.pieces.filter((p) => p.p[2] > -HALF && Math.hypot(p.p[0] - near[0], p.p[1] - near[1]) < 2.4), p = close[Math.floor(this.r() * close.length)];
      if (p) { const h = Math.max(p.p[2] + HALF, 0); if (this.r() < 0.65) { p.goal = p.p[2] - this.between(0.4, 1) * h; p.v = this.between(0.3, 2); } else { p.goal = p.p[2] + this.between(0.1, 0.4) * 0.5 * this.hard; p.v = this.between(0.1, 0.5); } }
    }
    sim.eachGroundLoad((geom, force) => {
      if (force < share) return; const p = this.pieces.find((q) => q.geom === geom);
      if (p?.loose && p.v <= 0) { p.loose = false; p.goal = p.p[2] - this.between(0.15, 0.6) * Math.max(p.p[2] + HALF, 0); p.v = this.between(0.2, 0.9); }
    });
    this.pieces.forEach((p, i) => {
      if (p.v <= 0) return; const dz = p.goal - p.p[2], st = p.v * dt;
      if (Math.abs(dz) <= st) { p.p[2] = p.goal; p.v = 0; } else p.p[2] += dz > 0 ? st : -st;
      const a = 0.15 * st * ((i % 3) - 1), b = 0.15 * st * ((Math.floor(i / 3) % 3) - 1), [w, x, y, z] = p.q, q = [w - a * x - b * y, x + a * w + b * z, y + b * w - a * z, z + a * y - b * x], n = Math.hypot(...q);
      p.q = q.map((v) => v / n) as Piece['q']; this.write(p);
    });
  }
}

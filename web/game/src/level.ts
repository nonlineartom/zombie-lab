// The yard. One set of measurements for the solver, the route planner and the picture.
// Physics axes: +X forward, +Y left, +Z up, metres, full extents.
export const HX = 18, HY = 11, WALL = 3.4, GATE = 3.4, DEEP = 4.2;
export type Kind = 'wall' | 'container' | 'car' | 'barrier' | 'crate' | 'mast';
export interface Box { kind: Kind; x: number; y: number; w: number; d: number; h: number }
export interface Slab { x: number; y: number; z: number; s: [number, number, number]; q: [number, number, number, number] }
export interface Barrel { x: number; y: number }
export interface Gate { x: number; y: number; yaw: number; name: string; /** Which group he stands with on the plain, -1 on his own. */ pack?: number }

const T = (globalThis as unknown as { T?: Record<string, number> }).T ?? {};
/** The high ground: the west end stands on a rise the full width of the field. 5 degrees: measured, the steepest the whole cast can walk up (none of them trained on a slope). */
export const DECK = { x0: -HX, x1: -11, h: T.h ?? 2.2, ramp: 24 };

/** Where they come in: three breaches at the far end, and later one in each flank. */
export const gates: Gate[] = [
  { x: HX + DEEP * 0.6, y: -6.6, yaw: Math.PI, name: 'east' }, { x: HX + DEEP * 0.6, y: 0, yaw: Math.PI, name: 'east' }, { x: HX + DEEP * 0.6, y: 6.6, yaw: Math.PI, name: 'east' },
  { x: 7.2, y: HY + DEEP * 0.6, yaw: -Math.PI / 2, name: 'north' }, { x: 5, y: -HY - DEEP * 0.6, yaw: Math.PI / 2, name: 'south' },
];
export const FAR_GATES = 3;
/** The three that only crawl would need minutes from a gate: they lie in the field already. */
export const lairs: Gate[] = [[-3.9, 8.8], [-1.6, -7.6], [1.6, -8.4], [-8.4, -6.2], [-5.6, 0], [3.4, 7.4], [-9.2, 5.2]].map(([x, y]) => ({ x, y, yaw: 3, name: 'lair' }));

function shell(east = true): Box[] {
  const out: Box[] = [], t = 0.5, box = (x: number, y: number, w: number, d: number) => out.push({ kind: 'wall', x, y, w, d, h: WALL + DECK.h });
  const run = (side: 1 | -1, along: 'x' | 'y', half: number, at: number, openings: number[]) => { // a wall with its openings, and the recess behind each
    const p = side * (at + t / 2); let from = -half - t;
    const put = (lo: number, hi: number, q: number, th: number) => (along === 'x' ? box((lo + hi) / 2, q, hi - lo, th) : box(q, (lo + hi) / 2, th, hi - lo));
    for (const gate of openings) {
    const b = gate - GATE / 2, c = gate + GATE / 2; put(from, b, p, t); from = c;
    const mid = side * (at + t + DEEP / 2), back = side * (at + t + DEEP + t / 2);
    put(b - t, c + t, back, t);
    for (const s of [b - t / 2, c + t / 2]) { if (along === 'x') box(s, mid, t, DEEP); else box(mid, s, DEEP, t); }
    }
    put(from, half + t, p, t);
  };
  if (east) run(1, 'y', HY, HX, [-6.6, 0, 6.6]); run(-1, 'y', HY, HX, []); run(1, 'x', HX, HY, [gates[3].x]); run(-1, 'x', HX, HY, [gates[4].x]);
  return out;
}
export const props: Box[] = [
  { kind: 'container', x: -8.6, y: 9.4, w: 6.1, d: 2.44, h: 2.6 }, { kind: 'container', x: 2.4, y: 9.6, w: 6.1, d: 2.44, h: 2.6 }, { kind: 'container', x: 11.4, y: -9.5, w: 6.1, d: 2.44, h: 2.6 },
  { kind: 'car', x: -6.6, y: -8.3, w: 4.4, d: 1.6, h: 1.15 }, { kind: 'car', x: 8.0, y: 7.4, w: 1.6, d: 4.4, h: 1.15 }, { kind: 'car', x: 14.1, y: 3.2, w: 4.4, d: 1.6, h: 1.15 },
  { kind: 'barrier', x: -6.2, y: 5.4, w: 0.5, d: 3.2, h: 0.95 }, { kind: 'barrier', x: 13.5, y: -3.3, w: 0.5, d: 3.2, h: 0.95 },
  { kind: 'crate', x: -12.4, y: 2.6, w: 1.4, d: 1.4, h: 1.05 }, { kind: 'crate', x: -9.2, y: -3.6, w: 1.4, d: 1.4, h: 1.05 }, { kind: 'crate', x: 15.1, y: 9.6, w: 1.5, d: 1.5, h: 1.1 }, { kind: 'crate', x: -1.1, y: -9.9, w: 1.4, d: 1.4, h: 1.1 },
  { kind: 'crate', x: 8.6, y: -3.6, w: 1.5, d: 1.5, h: 1.1 },
  { kind: 'mast', x: -10.4, y: -9.9, w: 0.5, d: 0.5, h: 6 }, { kind: 'mast', x: 5.7, y: 10.2, w: 0.5, d: 0.5, h: 6 }, { kind: 'mast', x: 15.6, y: -10.2, w: 0.5, d: 0.5, h: 6 },
];
export const boxes: Box[] = [...shell(), ...props];
/** In the big hordes only: a container to stand on, and the crates to climb it by. */
export const lookout: Box[] = [{ kind: 'container', x: -16.1, y: 6.2, w: 2.44, d: 6.1, h: 2.6 }, { kind: 'crate', x: -14.1, y: 6.9, w: 1.4, d: 1.5, h: 2.0 }, { kind: 'crate', x: -14.1, y: 5.3, w: 1.4, d: 1.5, h: 1.05 }];
export const ROOF = { x: -15.8, y: 5.4 };
/** For the big hordes the east wall is down and the yard opens on a plain. Page and workers must agree on it before they build anything. */
export let open = false;
export function setOpen(on: boolean) { if (on === open) return; open = on; boxes.splice(0, boxes.length, ...shell(!on), ...props, ...(on ? lookout : [])); }
export const barrels: Barrel[] = [{ x: -3.9, y: -3.2 }, { x: -2.8, y: 6.1 }, { x: 2.8, y: 3.0 }, { x: 6.8, y: -5.4 }, { x: 9.4, y: 2.9 }, { x: 12.0, y: 6.6 }, { x: 12.7, y: -3.1 }];
export const BARREL = { r: 0.3, h: 0.92 };
/** The way through the rubble: cleared, for whoever runs. */
export const ROAD = { y: 0, half: 1.9 };
/** Belts of broken ground across the field: how many pieces, how far out of level (m). The sides stay lower for those that never trained on it. */
export const BELTS = [
  { x: -2.6, rx: 2.4, y: 0, ry: 6.8, n: 54, top: 0.2 }, // slabs on the slope
  { x: 4.6, rx: 2.9, y: -0.2, ry: 6.6, n: 64, top: 0.32, mound: true }, // a heap, highest in the middle
  { x: 11.6, rx: 2.3, y: 0.2, ry: 6.6, n: 48, top: 0.18 },
];
export const start = { x: -13.2, y: 0, yaw: 0 };

export const random = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Fresh broken ground for every game, laid as the training ground was (web/src/terrain.ts): slabs sunk in the floor, turned and tipped. */
export function heap(seed: number): Slab[] {
  const r = random(seed), out: Slab[] = [], H = 0.6;
  for (const belt of BELTS) for (let i = 0; i < belt.n; i++) {
    const u = r() * 2 - 1, v = r() * 2 - 1, edge = belt.mound ? Math.max(1 - Math.hypot(u, v), 0) : Math.min(1, 2.2 * (1 - Math.abs(u)), 0.35 + 2.2 * (1 - Math.abs(v)));
    const x = belt.x + belt.rx * u, y = belt.y + belt.ry * v, sx = 0.24 + 0.52 * r(), sy = 0.22 + 0.42 * r(), top = Math.max((T.top ?? 1) * belt.top * (0.25 + 0.75 * edge) * (0.45 + 0.55 * r()), 0.05);
    const tilt = Math.min(0.2, (0.8 * top) / Math.max(sx, sy)), tx = (r() * 2 - 1) * tilt, ty = (r() * 2 - 1) * tilt, yaw = r() * Math.PI;
    const t = Math.hypot(tx, ty) || 1e-9, b = [Math.cos(t / 2), (tx / t) * Math.sin(t / 2), (ty / t) * Math.sin(t / 2)], c = Math.cos(yaw / 2), s = Math.sin(yaw / 2);
    if (Math.abs(y - ROAD.y) < ROAD.half + 0.45 || insideBox(x, y, 0.5) || barrels.some((k) => Math.hypot(k.x - x, k.y - y) < 0.8)) continue;
    out.push({ x, y, z: hill(x) + top - H, s: [sx, sy, H], q: [b[0] * c, b[1] * c + b[2] * s, b[2] * c - b[1] * s, b[0] * s] });
  }
  return out;
}
/** Height of the rise. */
export function hill(x: number) { const d = DECK; return x <= d.x1 ? d.h : x < d.x1 + d.ramp ? d.h * (1 - (x - d.x1) / d.ramp) : 0; }

/** Height of the heap at a point. Twin of Terrain.top in web/src/terrain.ts. */
export function heapHeight(slabs: Slab[]) {
  const pre = slabs.map((p) => { const [w, x, y, z] = p.q; return { p, R: [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)] }; });
  const bins = Array.from({ length: 33 }, (_, i) => pre.filter(({ p }) => p.x > -8 + 0.8 * i - 1.1 && p.x < -8 + 0.8 * (i + 1) + 1.1));
  return (x: number, y: number) => {
    if (x < -6 || x > 16) return 0;
    let h = 0;
    for (const { p, R } of bins[Math.floor((x + 8) / 0.8)] ?? []) {
      const s = p.s, X = x - p.x - R[2] * s[2], Y = y - p.y - R[5] * s[2]; if (Math.abs(X) > 1.1 || Math.abs(Y) > 1.1) continue;
      const Z = -(R[2] * X + R[5] * Y) / R[8];
      if (Math.abs(R[0] * X + R[3] * Y + R[6] * Z) > s[0] || Math.abs(R[1] * X + R[4] * Y + R[7] * Z) > s[1]) continue;
      h = Math.max(h, p.z + R[8] * s[2] + Z);
    }
    return h;
  };
}

/** What a box stands on. Walls start at the bottom of the field. */
export const baseOf = (b: Box) => (b.kind === 'wall' ? 0 : hill(b.x + b.w / 2));
export const insideBox = (x: number, y: number, m = 0) => boxes.find((b) => Math.abs(x - b.x) < b.w / 2 + m && Math.abs(y - b.y) < b.d / 2 + m);

/** The top of whatever a person can stand on here, by the ball under their feet. */
export function footing(x: number, y: number, gone: (i: number) => boolean) {
  let z = hill(x); for (const b of boxes) if (b.h < 3 && Math.abs(x - b.x) < b.w / 2 + 0.14 && Math.abs(y - b.y) < b.d / 2 + 0.14) z = Math.max(z, baseOf(b) + b.h);
  barrels.forEach((b, i) => { if (!gone(i) && Math.hypot(x - b.x, y - b.y) < BARREL.r + 0.14) z = Math.max(z, hill(b.x) + BARREL.h); }); return z;
}

/** Solver geometry. Slabs touch zombies only, as the broken ground did in training. */
export function levelXml(slabs: Slab[]) {
  const n = (v: number) => v.toFixed(4), D = DECK, a = Math.atan2(D.h, D.ramp), th = 1, L = Math.hypot(D.h, D.ramp), wide = HY + DEEP + 1; // and on under the flank recesses
  return [
    `<geom name="hill_top" class="world" type="box" size="${n((D.x1 - D.x0 + 1) / 2)} ${wide} ${n(D.h / 2)}" pos="${n((D.x0 - 1 + D.x1) / 2)} 0 ${n(D.h / 2)}"/>`,
    `<geom name="hill" class="world" type="box" size="${n(L / 2)} ${wide} ${th / 2}" pos="${n(D.x1 + D.ramp / 2 - (th / 2) * Math.sin(a))} 0 ${n(D.h / 2 - (th / 2) * Math.cos(a))}" euler="0 ${n(a)} 0"/>`,
    ...boxes.map((b, i) => `<geom name="box_${i}" class="world" type="box" size="${n(b.w / 2)} ${n(b.d / 2)} ${n(b.h / 2)}" pos="${n(b.x)} ${n(b.y)} ${n(baseOf(b) + b.h / 2)}"/>`),
    ...barrels.map((b, i) => `<geom name="barrel_${i}" class="world" type="cylinder" size="${BARREL.r} ${BARREL.h / 2}" pos="${b.x} ${b.y} ${n(hill(b.x) + BARREL.h / 2)}"/>`),
    ...slabs.map((s, i) => `<geom name="slab_${i}" type="box" size="${s.s.map(n).join(' ')}" pos="${n(s.x)} ${n(s.y)} ${n(s.z)}" quat="${s.q.map(n).join(' ')}" contype="0" conaffinity="2" friction="1 0.02 0.01"/>`),
  ].join('\n');
}

/** Where one on the plain makes for: the open end of the yard, spread over its width and round the ends of its walls, or the player if he has come out. */
export function aim(x: number, y: number, px: number, py: number) {
  if (px > HX - 2.5) return { x: px, y: py }; const wide = Math.abs(y); if (wide > 10 && x < HX + 0.9 * (wide - 8)) return { x: HX + 2.6, y: 8 * Math.sign(y) };
  return { x: HX - 4, y: Math.max(-9, Math.min(9, y * (x > HX + 12 ? 0.45 : 0.8))) };
}

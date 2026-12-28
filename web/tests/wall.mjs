// Falls beside a wall and in a corner, on the page's own physics.  node tests/wall.mjs ZOMBIE [n] [S,L,H,K] [out.json]
// S: shoved down against the wall (runs in, keeps shoving until it is down, steps off).  K: the same into a corner.
// H: a limp heap already lying against the wall (thrown at it with the motors nearly off).  L: the same heap in a corner.  F: the same heap in the open.
import { writeFileSync } from 'node:fs';
const BASE = Number(process.env.SEED0 ?? 5000);
import { World } from './acceptance.mjs';
const [body, count = '20', which = 'S,K,H,L,F', out] = process.argv.slice(2), w = new World(body), rnd = Math.random, bt = (a, b) => a + (b - a) * Math.random();
const face = (s) => s.toZ, q = (a, p) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(p * s.length), s.length - 1)] : null; };
const scene = (n) => { w.begin({ n: BASE + n }); return { n: BASE + n, friction: bt(0.75, 1.2) }; };
const wallGeoms = []; for (let g = 0; g < w.sim.model.ngeom; g++) if (w.sim.geomBody[g] === 0 && w.sim.model.geom_type[g] === 6) wallGeoms.push(g);
function leave(d, inward) { return w.run(4, (s) => (s.d >= d ? null : { keys: 's!', yaw: Math.atan2(-inward[1], -inward[0]) })); }
/** stands at 2.6 m on the room side, looks at it, until it has come 1 m nearer on its feet, or touches */
function recover(sec, t0) { let from = null, ok = null, upT = null, onWall = 0, n = 0; const f = w.touchT;
  w.run(sec, (s) => { if (s.touch && w.touchStart > f + 0.31 && !s.down) { ok = w.t; return null; } if (s.upFor > 0.3) { upT ??= w.t; from = from === null ? s.d : Math.max(from, s.d); if (from - s.d >= 1) { ok = w.t; return null; } } else if (s.down) from = null; n++; return { yaw: face(s) }; });
  return { ok: ok !== null, seconds: ok === null ? null : ok - t0, rise: upT === null ? null : upT - t0, end: w.see().z, endCom: w.see().com, dist: w.see().d }; }
const T = {
  S(n, corner = false) { const c = scene(n), side = corner ? 10.9 : bt(-4, 4), fast = true, off = bt(-0.2, 0.2);
    w.begin({ ...c, dist: 3, bearing: Math.PI + (corner ? Math.PI / 4 : 0) + bt(-0.4, 0.4), at: [10.9, side] }); let runs = 0;
    while (!w.falls && runs < 10) { runs++; let t = null; w.run(4, (s) => { if (s.down) return null; if (t === null && w.touch) t = w.t; return t !== null && w.t - t > 1.5 ? null : { keys: 'w!', yaw: s.toZ + Math.atan2(off, Math.max(s.d, 0.35)) }; }); if (!w.falls) { w.run(0.4, () => ({ keys: '' })); if (!w.falls) leave(2, corner ? [-1, -1] : [-1, 0]); } }
    if (!w.falls) return { nofall: true }; const t0 = w.downT; const s = w.see(), gap = 12 - Math.max(s.com[0], corner ? s.com[1] : -99); leave(2.6, corner ? [-0.7, -0.7] : [-1, 0]); return { gap, way: w.way, ...recover(Number(process.env.REC ?? 20), t0) }; },
  K(n) { return T.S(n, true); },
  H(n, corner = false, open = false) { const c = scene(n), { sim } = w, m = sim.model, d = sim.data; w.begin({ ...c, dist: 3, bearing: Math.PI, at: open ? [0, 0] : [11.2, corner ? 11.2 : bt(-4, 4)] });
    // random pose, thrown at the wall limp for 1.2 s
    const qp = d.qpos, r = sim.rootQ, g4 = [0, 0, 0, 0].map(() => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd())), nn = Math.hypot(...g4); for (let k = 0; k < 4; k++) qp[r + 3 + k] = g4[k] / nn; qp[r + 2] = 1.15;
    if (!open) { qp[r] = 11.05; if (corner) qp[r + 1] = 11.05; }
    sim.setStrengths([0, 0, 0, 0, 0], 0.05); w.traits.dirty = true; const F = 60 * sim.totalMass / 70 * 3; // a steady push toward the wall while it falls
    for (let i = 0; i < 260; i++) { if (!open) { d.xfrc_applied[6 * w.chest] = F; d.xfrc_applied[6 * sim.pelvis] = F; if (corner) { d.xfrc_applied[6 * w.chest + 1] = F; d.xfrc_applied[6 * sim.pelvis + 1] = F; } } w.tick(0, 0, 0); }
    d.xfrc_applied.fill(0); w.traits.apply(sim); w.traits.dirty = false; w.falls = 1; w.down = true; w.upFor = 0; w.touchT = w.t; const s = w.see(); const z = d.xmat[9 * w.chest + 6];
    return { gap: 12 - Math.max(s.com[0], corner ? s.com[1] : -99), way: z > 0.5 ? 'face up' : z < -0.5 ? 'face down' : 'side', ...recover(Number(process.env.REC ?? 20), w.t) }; },
  L(n) { return T.H(n, true); }, F(n) { return T.H(n, false, true); },
};
export { T, w };
if (process.env.LIB !== '1') { const all = {};
  for (const id of which.split(',')) { const rows = Array.from({ length: +count }, (_, n) => T[id](n)), r = rows.filter((x) => !x.nofall); all[id] = rows; const f = (x) => (x == null ? '-' : x.toFixed(1));
    console.log(`${body.padEnd(15)} ${id} up and coming ${r.filter((x) => x.ok).length}/${r.length}, within 12 s ${r.filter((x) => x.ok && x.seconds <= 12).length}, rise ${f(q(r.map((x) => x.rise), 0.5))} s, coming ${f(q(r.map((x) => x.seconds), 0.5))} / ${f(q(r.map((x) => x.seconds), 0.95))} s, gap ${(q(r.map((x) => x.gap), 0.5) ?? 0).toFixed(2)} m; bad ${rows.map((x, n) => (x.nofall ? null : x.ok ? null : `${n}(${x.way})`)).filter(Boolean).join(' ')}`); }
  if (out) writeFileSync(out, JSON.stringify(all)); }

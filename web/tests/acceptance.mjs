// Controlled trials for docs/PHASE_1_ACCEPTANCE.md, section 2, on the page's own physics, controller and movement keys, faster than
// real time. A trial sets the starting scene; after that only keys (W A S D, Shift) and a view that turns at most 6 rad/s act on it.
//   node tests/acceptance.mjs ZOMBIE [trials per condition] [scenarios, e.g. P1,C2] [out.json]
// BUNDLE=<id> tests one controller of bundles/, hidden or not.
// LAB=<folder of a built page>/lab tests exactly what that page serves; without it, the bundles and bodies of the project.
import loadMujoco from '@mujoco/mujoco';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Policy } from '../src/policy.ts';
import { Sim } from '../src/sim.ts';
import { SpeedRequest, Traits } from '../src/traits.ts';

const root = new URL('../../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
const lab = process.env.LAB ? pathToFileURL(`${process.env.LAB}/`) : null, served = (f) => readFileSync(new URL(f, lab), 'utf8');
const mj = await loadMujoco(), spec = JSON.parse(read('spec/controller_spec.json')), people = lab ? JSON.parse(served('manifest.json')).characters : JSON.parse(read('model/characters.json')), P = spec.player;
if (process.env.TRAITS) for (const c of Object.values(people)) Object.assign(c, JSON.parse(process.env.TRAITS)); // try other values for a character
let seed = 1; const rnd = Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const between = (a, b) => a + (b - a) * rnd(), turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), DEG = 180 / Math.PI;

/** The controller the page would choose for a body: the default one if it drives it, else the newest that is not hidden. */
export function bundleFor(body) {
  if (process.env.BUNDLE) return JSON.parse(read(`bundles/${process.env.BUNDLE}/policy.json`)); // a trial controller, not on the page yet
  if (lab) {
    const m = JSON.parse(served('manifest.json')), ids = m.policies.filter((p) => p.obs_version === 2 && p.bodies.includes(body)).map((p) => p.id);
    return JSON.parse(served(`policies/${ids.includes(m.current) ? m.current : ids.at(-1)}.json`));
  }
  const at = (id) => new URL(`bundles/${id}/policy.json`, root), all = readdirSync(new URL('bundles/', root)).filter((id) => existsSync(at(id)) && !existsSync(new URL(`bundles/${id}/HIDDEN`, root)));
  const drives = (id) => { const b = JSON.parse(readFileSync(at(id), 'utf8')); return b.obs_version === 2 && b.bodies?.includes(body) ? b : null; };
  return drives('current') ?? all.map(drives).filter(Boolean).sort((a, b) => (a.meta.exported < b.meta.exported ? 1 : -1))[0];
}

export class World {
  constructor(body, bundle = bundleFor(body)) {
    this.body = body; this.bundle = bundle; this.policy = new Policy(bundle);
    this.sim = new Sim(mj, lab ? served(`bodies/${body}.xml`) : read(`model/bodies/${body}.xml`), spec, this.policy.simOptions); this.dt = this.sim.dt;
    this.traits = new Traits(bundle, new URLSearchParams(), people); this.traits.fit(this.sim, body); this.traits.apply(this.sim);
    this.fric0 = Float64Array.from(this.sim.model.geom_friction); this.chest = mj.mj_name2id(this.sim.model, 1, 'chest');
    this.solo = false; // a control run: the two bodies pass through each other
    this.slow = this.sim.crawler;
  }
  /** Starting scene. The zombie faces +x. bearing: of the player from the zombie, rad. at: where the zombie stands. */
  begin({ n, dist = 6, bearing = 0, at = [0, 0], friction = 1, pair = !this.solo }) {
    seed = 100003 + 7919 * n; for (let i = 0; i < 5; i++) rnd();
    const { sim } = this, m = sim.model, q = () => sim.data.qpos;
    m.geom_friction.set(this.fric0); for (let g = 0; g < m.ngeom; g++) if (sim.geomBody[g] === 0) m.geom_friction[3 * g] *= friction;
    if (friction !== 1) for (let g = 0; g < m.ngeom; g++) if (sim.bodyRoot[sim.geomBody[g]] === sim.pelvis) m.geom_friction[3 * g] = this.fric0[3 * g] * friction; // the solver takes the larger of the two
    for (let g = 0; g < m.ngeom; g++) if (sim.geomBody[g] === sim.playerBody) { m.geom_contype[g] = pair ? 4 : 0; m.geom_conaffinity[g] = pair ? 3 : 1; }
    sim.reset(at[0] + dist * Math.cos(bearing), at[1] + dist * Math.sin(bearing));
    q()[sim.rootQ] += at[0]; q()[sim.rootQ + 1] += at[1]; mj.mj_forward(m, sim.data);
    this.request = new SpeedRequest(); this.yaw = bearing + Math.PI; this.t = 0; this.i = 0; this.acc = 0; this.touchT = -9; this.touch = false; this.down = false; this.upFor = 0;
    this.falls = 0; this.rises = 0; this.log = []; this.deep = 0; this.wallDeep = 0; this.keys = ''; this.saturated = 0; this.way = '';
    return this.see();
  }
  heading() { const R = this.sim.pelvisR(); return this.slow ? Math.atan2(R[5], R[2]) : Math.atan2(R[3], R[0]); }
  see() {
    const { sim } = this, [px, py] = sim.playerXY(), [zx, zy, zz] = sim.pelvisPos(), v = sim.data.qvel, R = sim.pelvisR(), c = 3 * sim.pelvis, com = sim.data.subtree_com;
    return { t: this.t, p: [px, py], pv: [v[sim.pxV], v[sim.pyV]], z: [zx, zy, zz], com: [com[c], com[c + 1], com[c + 2]], d: Math.hypot(px - zx, py - zy), toZ: Math.atan2(zy - py, zx - px),
      // the crawler faces along its spine, head first
      facing: sim.crawler ? Math.atan2(R[5], R[2]) : Math.atan2(R[3], R[0]), touch: this.touch, down: this.down, up: this.upNow, upFor: this.upFor, falls: this.falls, rises: this.rises, head: this.headZ };
  }
  /** Holds keys for a while. decide(s, t) says which, once a picture; null ends it. */
  run(seconds, decide, fps = 60) {
    const { sim, dt } = this, t0 = this.t; let s = this.see();
    while (this.t - t0 < seconds) {
      const a = decide(s, this.t - t0); if (!a) break;
      const k = a.keys ?? '', most = 6 / fps; if (a.yaw !== undefined) this.yaw += Math.min(Math.max(turnTo(this.yaw, a.yaw), -most), most);
      const f = (k.includes('w') ? 1 : 0) - (k.includes('s') ? 1 : 0), r = (k.includes('d') ? 1 : 0) - (k.includes('a') ? 1 : 0), fast = k.includes('!');
      let x = f * Math.cos(this.yaw) + r * Math.sin(this.yaw), y = f * Math.sin(this.yaw) - r * Math.cos(this.yaw); const n = Math.hypot(x, y) || 1, v = fast ? P.run_speed : P.walk_speed, cap = fast ? P.run_force_cap : P.walk_force_cap;
      x *= v / n; y *= v / n;
      this.acc += 1 / fps; while (this.acc >= dt) { this.acc -= dt; this.tick(x, y, cap); }
      s = this.see();
    }
    return s;
  }
  tick(vx, vy, cap) {
    const { sim } = this;
    if (this.i % sim.substeps === 0) sim.setAction(sim.stir(this.policy.act(sim.observe(this.request.next(this.traits.values.speed, this.traits.values.lurch, spec.control_dt)))));
    sim.step(vx, vy, cap); this.i++; this.t = this.i * this.dt;
    const c = sim.scanContacts(); if (c.pairContacts) { if (!this.touch) { this.touchStart = this.t; this.pAt = sim.playerXY(); this.faceAt = [this.heading()]; } this.touch = true; this.touchT = this.t; } else if (this.t - this.touchT > 0.3) this.touch = false;
    mj.mj_kinematics(sim.model, sim.data);
    const p = sim.posture(); this.headZ = p.head; this.upNow = p.up;
    if (!this.down && p.low) { this.down = true; this.falls++; this.downT = this.t; this.way = ''; } else if (this.down && p.up) { this.down = false; this.rises++; this.upT = this.t; }
    if (this.faceAt?.length === 1 && this.t - this.touchStart >= 0.4) this.faceAt.push(this.heading()); // how far the hit turned it
    this.upFor = p.up && !this.down ? this.upFor + this.dt : 0;
    if (this.down && !this.way && this.t - this.downT > 0.4) { const z = sim.data.xmat[9 * this.chest + 6]; this.way = z > 0.5 ? 'face up' : z < -0.5 ? 'face down' : 'side'; }
    const s = 3 * sim.pelvis, com = sim.data.subtree_com, v = sim.data.qvel;
    this.log.push([this.t, com[s], com[s + 1], com[s + 2], c.pair[0], c.pair[1], c.pair[2], v[sim.pxV], v[sim.pyV], c.pairContacts, sim.driveForce[0], sim.driveForce[1], this.down ? 1 : 0]);
    if (this.i % 4 === 0) this.depth();
  }
  /** Deepest overlap with the player and with a wall so far, m. */
  depth() {
    const { sim } = this, d = sim.data, all = d.contact, n = d.ncon;
    for (let i = 0; i < n; i++) { const c = all.get(i), b1 = sim.geomBody[c.geom1], b2 = sim.geomBody[c.geom2];
      if (b1 === sim.playerBody || b2 === sim.playerBody) this.deep = Math.min(this.deep, c.dist); else if ((b1 === 0 && sim.model.geom_type[c.geom1] === 6) || (b2 === 0 && sim.model.geom_type[c.geom2] === 6)) this.wallDeep = Math.min(this.wallDeep, c.dist);
      c.delete(); }
    all.delete();
  }
  at(t) { return this.log[Math.min(Math.max(Math.round(t / this.dt) - 1, 0), this.log.length - 1)]; }
  /** Centre-of-mass velocity of the zombie over a window, m/s. */
  vel(t, w = 0.05) { const a = this.at(t - w / 2), b = this.at(t + w / 2), T = Math.max(b[0] - a[0], this.dt); return [(b[1] - a[1]) / T, (b[2] - a[2]) / T]; }
  free() { this.sim.dispose(); }
}

// ---------- what a person does ----------
const face = (s) => s.toZ;
const wait = (w, sec, until = () => false) => w.run(sec, (s) => (until(s) ? null : { yaw: face(s) }));
/** Keys that make room, facing it, bending inward near a wall. */
function away(s) {
  const back = s.toZ + Math.PI, near = Math.hypot(s.p[0] + 2 * Math.cos(back), s.p[1] + 2 * Math.sin(back)) > 8.5; if (!near) return 's';
  const inward = Math.atan2(-s.p[1], -s.p[0]), side = turnTo(s.toZ, inward); return (side > 0 ? 'a' : 'd') + (Math.abs(side) > Math.PI / 2 ? 's' : '');
}
const leave = (w, dist, fast = true, sec = 6) => w.run(sec, (s) => (s.d >= dist ? null : { keys: away(s) + (fast ? '!' : ''), yaw: face(s) }));
/** Runs (or walks) in. offset: m left of its middle. press: s the key stays down after contact. Returns the moment of contact, or null. */
function runIn(w, { fast = true, offset = 0, press = 0.1, sec = 4 } = {}) {
  let c = null; const t0 = w.t;
  w.run(sec, (s) => {
    if (c === null && w.touch && w.touchStart > t0) c = w.touchStart;
    if (c !== null && w.t - c >= press) return null;
    if (c === null && s.d < 0.2) return null;
    return { keys: 'w' + (fast ? '!' : ''), yaw: s.toZ + Math.atan2(offset, Math.max(s.d, 0.35)) };
  });
  return c;
}
/** Let it come from wherever it is, then have 2.6-3.8 m between us and it on its feet. */
function lineUp(w) {
  if (w.slow) { wait(w, 6, (s) => s.upFor > 0.5); const s = w.see(); if (s.d < 1.6) leave(w, 1.8, false); return wait(w, between(0.5, 2)); }
  wait(w, 12, (s) => s.d < 4 && s.upFor > 0.5); let s = w.see();
  if (s.d < 2.6) { leave(w, between(3, 3.8)); s = wait(w, between(0.1, 0.5)); }
  return s;
}
/** After a hit: clear out to 2.6 m, stand still, and see when it comes again. Recovery is over when it has come 1 m closer (the crawler 0.4 m), or touches. */
function recover(w, tHit, sec = w.slow ? 40 : 14, clear = w.slow ? 2 : 2.6) {
  const nearer = w.slow ? 0.4 : 1; // m
  const end = () => w.touchT; // last moment it was pressed on
  leave(w, clear, true, 4);
  const free = end(), s0 = w.see(); let from = null, ok = null, still = w.t;
  w.run(sec, (s) => {
    if (s.touch && w.touchStart > free + 0.31) { ok = w.t; return null; }
    if (s.upFor > 0.3 && from === null) from = s.d;
    if (s.down) from = null;
    if (from !== null) { from = Math.max(from, s.d); if (from - s.d >= nearer) { ok = w.t; return null; } }
    return { yaw: face(s) };
  });
  return { ok: ok !== null, seconds: ok === null ? null : ok - free, down: w.log.slice(Math.round(tHit / w.dt)).some((r) => r[12]), way: w.way };
}
/** What the hit did, along the line from the player to the zombie at first contact. */
function blow(w, c) {
  const a = w.at(c - w.dt), s = w.log, i0 = Math.round(c / w.dt) - 1, p = w.playerAt ?? null; let j = 0, best = 0, far = 0, pmin = 9, peak = 0, jt = 0;
  const L = w.line, before = w.vel(c - 0.06, 0.08), vb = before[0] * L[0] + before[1] * L[1], pv0 = a[7] * L[0] + a[8] * L[1];
  for (let i = i0; i < Math.min(i0 + 1.5 / w.dt, s.length); i++) {
    const r = s[i], f = r[4] * L[0] + r[5] * L[1]; if (r[0] - c < 0.8) { j += f * w.dt; jt += (r[4] * -L[1] + r[5] * L[0]) * w.dt; } peak = Math.max(peak, Math.hypot(r[4], r[5], r[6]));
    far = Math.max(far, (r[1] - a[1]) * L[0] + (r[2] - a[2]) * L[1]); if (r[0] - c < 0.8) { const v = w.vel(r[0], 0.05); best = Math.max(best, v[0] * L[0] + v[1] * L[1]); } if (r[0] - c < 0.25) pmin = Math.min(pmin, r[7] * L[0] + r[8] * L[1]);
  }
  // beside: how far its centre of mass is to the left of the line the player runs along; a push through the right of it turns it left
  const speed = Math.hypot(a[7], a[8]) || 1, beside = (a[7] * (a[2] - w.pAt[1]) - a[8] * (a[1] - w.pAt[0])) / speed;
  return { before: vb, after: best, back: far, impulse: j, side: jt, peak, player: [pv0, pmin], beside, spin: w.faceAt.length > 1 ? turnTo(w.faceAt[0], w.faceAt[1]) * DEG : null };
}
const lineOf = (s) => { const x = s.z[0] - s.p[0], y = s.z[1] - s.p[1], n = Math.hypot(x, y); return [x / n, y / n]; };

// ---------- the scenarios ----------
const limit = (w, dist) => 3 + 1.5 * (dist - 0.7) / w.traits.values.speed; // s: its own pace, half as long again, and 3 s to turn
const scene = (n) => { seed = 55001 + 104729 * n; for (let i = 0; i < 5; i++) rnd(); return { n, friction: between(0.75, 1.2) }; };
export const TESTS = {
  P1(w, n) { // it comes to someone standing still
    const c = scene(n), dist = (w.slow ? [2.5, 2.5, 1.8, 4] : [6, 6, 3, 9])[n % 4], bearing = [0, 180, 90, -90, 45, -135, 135, -45][(n >> 1) % 8] / DEG + between(-0.2, 0.2);
    let s = w.begin({ ...c, dist, bearing }), len = 0, last = s.com, turned = null;
    s = w.run(limit(w, dist) * (w.slow ? 3 : 1) + 6, (s) => { len += Math.hypot(s.com[0] - last[0], s.com[1] - last[1]); last = s.com; if (turned === null && Math.abs(turnTo(s.facing, s.toZ + Math.PI)) < 0.4) turned = s.t; return s.touch ? null : { yaw: face(s) }; });
    return { ok: s.touch && s.t <= limit(w, dist), seconds: s.touch ? s.t : null, limit: limit(w, dist), dist, behind: Math.abs(bearing) > 1.6, turned, detour: len / Math.max(dist - s.d, 0.1), falls: s.falls };
  },
  P2(w, n) { // cross its path, circle it, back away, run behind it, stop
    const c = scene(n), turn = rnd() < 0.5 ? 'a' : 'd'; w.begin({ ...c, dist: w.slow ? 2 : 5, bearing: between(-0.6, 0.6) });
    w.run(1.8, (s) => ({ keys: turn, yaw: face(s) })); const other = turn === 'a' ? 'd' : 'a'; w.run(1.2, (s) => ({ keys: other, yaw: face(s) }));
    w.run(4, (s) => ({ keys: s.d < 1.7 ? turn + 's' : s.d > 2.3 ? turn + 'w' : turn, yaw: face(s) })); // round it at about 2 m
    const d0 = w.see().d; const e = w.run(1.5, (s) => ({ keys: away(s) + '!', yaw: face(s) })); const escaped = e.d - d0;
    let s = w.run(2.5, (s) => ({ keys: (s.d > 1.5 ? 'w' : '') + turn + '!', yaw: face(s) })); // to its back
    leave(w, w.slow ? 1.8 : 2.5, true, 2); s = w.see(); const off0 = Math.abs(turnTo(s.facing, s.toZ + Math.PI)), d1 = s.d, t1 = s.t; let turned = null;
    s = w.run(limit(w, d1) * (w.slow ? 3 : 1) + 6, (s) => { if (turned === null && Math.abs(turnTo(s.facing, s.toZ + Math.PI)) < 0.4) turned = s.t - t1; return s.touch ? null : { yaw: face(s) }; });
    return { ok: s.touch && s.t - t1 <= limit(w, d1), seconds: s.touch ? s.t - t1 : null, off: off0 * DEG, turned, escaped, falls: s.falls };
  },
  C1(w, n) { // stand in its way, then walk into it
    const c = scene(n); w.begin({ ...c, dist: w.slow ? 1.6 : 3, bearing: between(-0.3, 0.3) }); let s = wait(w, w.slow ? 60 : 20, (s) => s.touch); if (!s.touch) return { ok: false, why: 'never came' };
    s = wait(w, between(1.5, 3)); const held = s.falls; leave(w, 1.6, false, 3); wait(w, 0.4); w.line = lineOf(w.see()); const t = runIn(w, { fast: false, press: between(0.3, 0.8) }); const fast = Math.max(...w.log.slice(-200).map((r, i, a) => (i > 10 ? Math.hypot(r[1] - a[i - 10][1], r[2] - a[i - 10][2]) / (10 * w.dt) : 0)));
    const b = t === null ? null : blow(w, t); const r = recover(w, w.t);
    return { ok: r.ok && !held && w.falls === 0 && w.deep > -0.06, seconds: r.seconds, fell: w.falls, deep: w.deep, fastest: fast, touched: t !== null, back: b?.back, impulse: b?.impulse };
  },
  C2(w, n, o = {}) { // a committed run into its chest, key let go at contact: it goes back more than 0.3 m, and comes again
    const c = scene(n), press = o.press ?? between(0.05, 0.2), offset = o.offset ?? between(-0.05, 0.05); w.begin({ ...c, dist: w.slow ? 2.2 : between(4, 5.5), bearing: o.bearing ?? between(-0.5, 0.5) });
    let s = lineUp(w); if (s.d > 4.5) return { ok: false, why: 'never came' }; const f0 = s.falls, yaw0 = w.see().facing;
    const t = runIn(w, { offset, press }); if (t === null) return { ok: false, why: 'missed', miss: true };
    w.line = lineOf(w.see()); const cut = w.i; w.run(0.6, () => ({ keys: '' })); leave(w, 1, true, 0.8); const b = blow(w, t); // its line is taken at contact, below
    const turned = turnTo(yaw0, w.see().facing) * DEG, r = recover(w, t);
    const row = { ok: r.ok && b.back > 0.3, again: r.ok, seconds: r.seconds, fell: w.falls > f0, way: r.way, falls: w.falls, ...b, turned, offset, press, deep: w.deep, warnings: w.sim.warningCount() };
    if (!o.press && o.offset === undefined && n % 4 === 0) { // the same moment without a collision: how far would it have gone by itself?
      const L = w.line; w.solo = true; w.begin({ ...scene(n), dist: w.slow ? 2.2 : between(4, 5.5), bearing: o.bearing ?? between(-0.5, 0.5) }); w.solo = false;
      lineUp(w); w.run(4, (s) => (s.t >= t + 1.6 ? null : { keys: s.t < t ? 'w!' : '', yaw: s.toZ })); const a = w.at(t - w.dt); let far = 0;
      for (const x of w.log) if (x[0] > t && x[0] < t + 1.5) far = Math.max(far, (x[1] - a[1]) * L[0] + (x[2] - a[2]) * L[1]);
      row.alone = far;
    }
    return row;
  },
  C3(w, n) { // the same run, off its middle, from in front or from its side; every fifth one aims past it
    const miss = n % 5 === 4, side = n % 2 ? 1 : -1, offset = side * (miss ? 1 : between(0.12, 0.26)), flank = n % 3 === 2;
    if (!miss && !flank) { const r = TESTS.C2(w, n, { offset }); return { ...r, ok: !!r.again, kind: 'front' }; }
    const c = scene(n); w.begin({ ...c, dist: w.slow ? 2.2 : between(3.6, 4.6), bearing: flank ? side * between(1.2, 1.9) : between(-0.4, 0.4) });
    if (!flank) lineUp(w); const s0 = w.see(), f0 = s0.falls;
    if (miss) { // straight past it, about a metre to the side
      const yaw = s0.toZ + Math.atan2(offset, s0.d), n0 = w.log.length; w.run(1.1, () => ({ keys: 'w!', yaw })); const touched = w.log.slice(n0).some((r) => r[9]); const r = recover(w, w.t); return { ok: r.ok, kind: 'near miss', touched, fell: w.falls > f0, seconds: r.seconds }; }
    const t = runIn(w, { offset: offset * 0.6, press: 0.1 }); if (t === null) return { ok: false, why: 'missed', miss: true, kind: 'flank' };
    w.line = lineOf(w.see()); w.run(0.6, () => ({ keys: '' })); leave(w, 1, true, 0.8); const b = blow(w, t), turned = turnTo(s0.facing, w.see().facing) * DEG, r = recover(w, t);
    return { ok: r.ok, kind: 'flank', seconds: r.seconds, fell: w.falls > f0, way: r.way, ...b, turned, offset };
  },
  C4(w, n) { // hold it against a wall for 2 s, then let go
    const c = scene(n), side = between(-4, 4), fast = n % 2 === 1; w.begin({ ...c, dist: 2.2, bearing: Math.PI + between(-0.3, 0.3), at: [10.9, side] }); // it stands 1.1 m from the wall, its back to us
    let t = null; w.run(5, (s) => { if (t === null && w.touch) t = w.touchStart; return (t !== null && w.t - t > 2) || s.com[0] < s.p[0] + 0.1 ? null : { keys: 'w' + (fast ? '!' : ''), yaw: s.toZ }; }); // until 2 s are over or it has slipped out past us
    if (t === null) return { ok: false, why: 'never touched' }; const held = w.t - t;
    const i0 = w.i, squeezed = w.log.slice(-200).reduce((a, r) => Math.max(a, Math.hypot(r[4], r[5])), 0); const tail = w.run(0.7, (s) => ({ keys: 's', yaw: face(s) }));
    let out = 0; for (let i = i0 + 10; i < w.i; i++) if (!w.log[i][9]) out = Math.max(out, -w.vel(w.log[i][0], 0.05)[0]); // away from the wall, with no one pushing
    const r = recover(w, t); const outside = Math.max(Math.abs(tail.com[0]), Math.abs(tail.com[1])) > 12;
    return { ok: r.ok && !outside && w.wallDeep > -0.08 && out < 2, again: r.ok, seconds: r.seconds, eject: out, wall: w.wallDeep, deep: w.deep, squeeze: squeezed, fell: w.falls > 0, fast, held };
  },
  R2(w, n) { // run in and keep shoving until it goes down; step off; wait
    const c = scene(n); w.begin({ ...c, dist: w.slow ? 2.2 : between(4, 5.5), bearing: between(-1.2, 1.2) }); let runs = 0;
    while (w.falls === 0 && runs < 8) { lineUp(w); runs++; if (runIn(w, { press: 0, offset: between(-0.2, 0.2) }) === null) continue; w.run(0.9, (s) => (s.down ? null : { keys: 'w!', yaw: face(s) })); w.run(0.5, () => ({ keys: '' })); }
    if (!w.falls) return { ok: false, why: 'would not fall', runs, nofall: true };
    const t = w.downT, f0 = w.falls, r = recover(w, t, 26); const up = w.log.findIndex((x) => x[0] > t && !x[12]);
    return { ok: r.ok, in12: r.ok && r.seconds <= 12, seconds: r.seconds, rise: w.rises ? w.log[up]?.[0] - t : null, way: r.way, again: w.falls - f0, runs };
  },
  R3(w, n) { // while it is down go round to another side; bump it when it is half up; stand clear
    const c = scene(n); w.begin({ ...c, dist: 4.5, bearing: between(-0.8, 0.8) }); let runs = 0;
    while (!w.see().down && runs < 8) { lineUp(w); runs++; if (runIn(w, { press: 0, offset: between(-0.2, 0.2) }) === null) continue; w.run(0.9, (s) => (s.down ? null : { keys: 'w!', yaw: face(s) })); w.run(0.7, (s) => (s.down ? null : { keys: '' })); }
    if (!w.falls) return { ok: false, why: 'would not fall', nofall: true };
    leave(w, 1.6); const a = rnd() < 0.5 ? 'a' : 'd', b0 = w.see().toZ; let s = w.run(5, (s) => (Math.abs(turnTo(b0, s.toZ)) > 1.8 ? null : { keys: a + (s.d < 1.5 ? 's' : s.d > 2 ? 'w' : '') + '!', yaw: face(s) }));
    const moved = Math.abs(turnTo(b0, s.toZ)) * DEG, half = () => w.headZ / w.sim.restHead;
    s = wait(w, 20, (s) => !s.down || half() > 0.55); const mid = s.down; const t0 = w.t, rises0 = w.rises; if (s.d < 1.2) leave(w, 1.2); const t = runIn(w, { fast: false, press: 0.35, sec: 3 }); const r = recover(w, w.t, 26);
    return { ok: r.ok, seconds: r.seconds, moved, bumped: t !== null, during: mid, dropped: w.rises === rises0 || r.down, falls: w.falls };
  },
  W1(w, n) { // the same chase and run-in with the keys read 30, 60, 120 and 144 times a second. Stalls are tried in the real page: tests/live/play.mjs
    const runs = [30, 60, 120, 144].map((fps) => {
      const c = scene(n); let s = w.begin({ ...c, dist: w.slow ? 2 : 4.5, bearing: 0.2 });
      s = w.run(w.slow ? 60 : 20, (s) => (s.d < (w.slow ? 1.6 : 3.2) ? null : { yaw: s.toZ }), fps); const from = s.t; let t = null;
      w.run(4, (s) => { if (t === null && w.touch) t = w.touchStart; return t !== null && w.t - t > 0.1 ? null : { keys: 'w!', yaw: s.toZ }; }, fps); if (t === null) return { fps, ok: false };
      w.line = lineOf(w.see()); w.run(0.8, () => ({ keys: '' }), fps); const b = blow(w, t); return { fps, ok: true, came: from, hit: t - from, impulse: b.impulse, back: b.back, steps: w.i, seconds: w.t };
    });
    const v = runs.filter((r) => r.ok), span = (k) => Math.max(...v.map((r) => r[k])) - Math.min(...v.map((r) => r[k]));
    return { ok: v.length === runs.length && v.every((r) => Math.abs(r.steps * w.dt - r.seconds) < 1e-9) && span('hit') < 0.1 && span('impulse') < 0.35 * v[1].impulse, seconds: null, runs };
  },
  X1(w, n) { // motors off: the hit still moves it, and it never stands up again
    const c = scene(n), { sim } = w, was = sim.setStrengths; w.begin({ ...c, dist: 1.6, bearing: 0 }); sim.setStrengths([0, 0, 0, 0, 0], 0); w.traits.dirty = true;
    const t = runIn(w, { press: 0.1, sec: 2 }); w.line = lineOf(w.see()); w.run(0.6, () => ({ keys: '' })); const b = t === null ? null : blow(w, t); leave(w, 2.6); wait(w, 8); const s = w.see(); w.traits.apply(sim);
    return { ok: t !== null && b.impulse > 20 && !s.up, seconds: null, back: b?.back, impulse: b?.impulse, up: s.up };
  },
};

const q = (a, p) => { const s = a.filter((x) => x !== null && x !== undefined && Number.isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.min(Math.floor(p * s.length), s.length - 1)] : null; };
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [body = 'office_worker', count = '20', which = Object.keys(TESTS).join(','), out] = process.argv.slice(2), w = new World(body), all = {};
  console.log(`${body} on ${w.bundle.policy_id} (${(w.bundle.meta.train_steps / 1e6).toFixed(0)}M, exported ${w.bundle.meta.exported}), ${w.sim.totalMass.toFixed(0)} kg, asked ${w.traits.values.speed} m/s`);
  for (const id of which.split(',')) {
    if (w.slow && ['R2', 'R3', 'X1'].includes(id)) continue; // lives on the floor
    const rows = Array.from({ length: Number(count) }, (_, n) => TESTS[id](w, n)), good = rows.filter((r) => r.ok).length; all[id] = rows;
    const sec = rows.map((r) => r.seconds), f = (x, d = 1) => (x === null || x === undefined ? '-' : x.toFixed(d)), mean = (k) => q(rows.map((r) => r[k]), 0.5);
    console.log(`${id} ${good}/${rows.length}  median ${f(q(sec, 0.5))} s, p95 ${f(q(sec, 0.95))} s${['C2', 'C3'].includes(id) ? `  fell ${rows.filter((r) => r.fell).length}; its speed ${f(mean('before'), 2)} -> ${f(mean('after'), 2)} m/s, back ${f(mean('back'), 2)} m, ${f(mean('impulse'), 0)} N s, player ${f(q(rows.map((r) => r.player?.[0]), 0.5))} -> ${f(q(rows.map((r) => r.player?.[1]), 0.5))}` : ''}${id === 'R2' ? `  rise ${f(mean('rise'))} s, in 12 s ${rows.filter((r) => r.in12).length}; ${['face up', 'face down', 'side'].map((k) => `${k} ${rows.filter((r) => r.way === k && r.ok).length}/${rows.filter((r) => r.way === k).length}`).join(', ')}; runs ${mean('runs')}` : ''}${id === 'C4' ? `  out ${f(q(rows.map((r) => r.eject), 1), 2)} m/s, wall ${f(1000 * Math.min(...rows.map((r) => r.wall ?? 0)), 0)} mm` : ''}${id === 'C1' ? `  fell ${rows.filter((r) => r.fell).length}, overlap ${f(1000 * Math.min(...rows.map((r) => r.deep ?? 0)), 0)} mm` : ''}  not ok: ${rows.map((r, i) => (r.ok ? '' : `${i}${r.why ? ` ${r.why}` : ''}`)).filter(Boolean).join(', ') || 'none'}`);
  }
  if (out) writeFileSync(out, JSON.stringify({ body, controller: w.bundle.policy_id, steps: w.bundle.meta.train_steps, exported: w.bundle.meta.exported, kg: w.sim.totalMass, traits: w.traits.values, made: new Date().toISOString(), trials: all }, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
}

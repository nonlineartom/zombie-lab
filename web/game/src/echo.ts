// The far crowd. Each one repeats steps its own kind really took (walks.ts), seldom redrawn, and cannot fall. Whoever comes near, or is shot, gets a
// real body in the middle of his step, and the solver has him from then on. Bodies go to the nearest; when none is free, one far away gives his up.
import { aim, hill, HX, random } from './level.ts';
import type { Arrival, Binding, Shot } from './world.ts';
import type { Far } from './waves.ts';
import type { Mind } from './mind.ts';
import { spin, type Walk } from './walks.ts';

const OFF = 0, ON = 1, /** Asked for a body; stands still till it is seen. */ CROSSING = 2, /** Takes the place of one who is giving his body up, once that is out of sight. */ LANDING = 3;
/** Nearer than this nobody is an echo if it can be helped. */
export const NEAR = 17;
interface One { slot: number; body: number; walk: Walk; state: number; x: number; y: number; h: number; f: number; rate: number; pace: number; wait: number; runs: boolean; hit: Shot[]; real: number; asked: number; again: number; urgent: boolean; /** The body being given up for him, and since when. */ seat: number; since: number; /** The solver has him. */ in: boolean; /** A grenade is about to go off by him. */ doomed: boolean; /** The body he last went to, and when it was first seen. */ gone: number; goneAt: number; chest: number }
export class Echo {
  all: One[] = []; waiting = 0; private from = 0; private own = 0; private b: Binding | null = null; private r = random(7); private claim = new Map<number, One>(); private kept = new Map<number, One>(); private kinds = new Map<string, One[]>(); private seats = new Map<string, number[]>(); private part = new Int16Array(0); private limit: number[] = []; private most = 0; private t = 0; private swapAt = 0; private trimAt = 0; private easeAt = 0; private late = 0;
  private cells = new Int32Array(16384); private chain = new Int32Array(0); private sx = new Float32Array(0); private sy = new Float32Array(0); spots = new Float32Array(0);
  /** Who decides where they go. */ mind: Mind | null = null; private pack = { x: 0, y: 0, n: 0 };
  adopt: Arrival[] = []; drop: number[] = []; shots: Shot[] = []; /** For the tests. */ count = { crossed: 0, refused: 0, gave: 0, trimmed: 0 };
  /** Called when one changes places with a body, so that he keeps his colours. */ same: (from: number, to: number) => void = () => {};

  /** Room for the far crowd after the real ones: same bodies, same shapes to shoot at. `own`: slots before this are the yard's. `parts`: first slot of each company. */
  bind(b: Binding, far: Far | undefined, walks: Map<string, Walk>, own: number, parts: number[]): Binding {
    this.all = []; this.waiting = 0; this.claim.clear(); this.kept.clear(); this.kinds.clear(); this.seats.clear(); this.adopt = []; this.drop = []; this.shots = []; this.from = b.slots.length; this.own = own; this.b = b; this.spots = new Float32Array(0); this.t = this.swapAt = this.trimAt = this.late = 0; this.count = { crossed: 0, refused: 0, gave: 0, trimmed: 0 }; if (!far) return b;
    this.part = Int16Array.from(b.slots, (_, i) => { let k = 0; while (k + 1 < parts.length && i >= parts[k + 1]) k++; return k; }); this.limit = parts.map(() => 1e9); this.waiting = far.waiting; this.most = far.lineup.length;
    const slots = [...b.slots], geoms = [...b.geoms], like = new Map<string, number>(); let body = b.nbody; b.slots.forEach((s, i) => { if (i >= own) { like.set(s.id, i); const l = this.seats.get(s.id); if (l) l.push(i); else this.seats.set(s.id, [i]); } }); const shape = new Map<number, Binding['geoms']>(); for (const g of b.geoms) { const l = shape.get(g.slot); if (l) l.push(g); else shape.set(g.slot, [g]); }
    const add = (id: string, at: { x: number; y: number; yaw: number } | null) => {
      const i = like.get(id), walk = walks.get(id); if (i === undefined || !walk) return false; const s = b.slots[i], first = s.bodies[0][1], slot = slots.length, off = body - first;
      slots.push({ ...s, bodies: s.bodies.map(([n, j]) => [n, j + off] as [string, number]) }); for (const g of shape.get(i) ?? []) geoms.push({ ...g, slot, body: g.body + off });
      const o: One = { slot, body, walk, state: at ? ON : OFF, x: at?.x ?? 0, y: at?.y ?? 0, h: at?.yaw ?? 0, f: this.r() * walk.n, rate: 1, pace: 0.88 + 0.22 * this.r(), wait: 9, runs: this.r() < far.runs, hit: [], real: -1, asked: 0, again: 0, urgent: false, seat: -1, since: 0, in: false, doomed: false, gone: -1, goneAt: -9, chest: Math.max(0, s.bodies.findIndex(([n]) => n === 'chest')) }; this.all.push(o); const l = this.kinds.get(id); if (l) l.push(o); else this.kinds.set(id, [o]); body += s.bodies.length; return true;
    };
    const ids = [...like.keys()].filter((id) => walks.has(id)); far.lineup.forEach((id, i) => { if (!add(id, far.places[i]) && ids.length) add(ids[i % ids.length], far.places[i]); }); if (!ids.length) this.waiting = 0;
    for (const id of ids) for (let k = 0; k < 2 + Math.ceil(0.6 * this.seats.get(id)!.length); k++) add(id, null); // for those who will give their bodies up
    const n = this.all.length; this.spots = new Float32Array(2 * n).fill(NaN); this.chain = new Int32Array(n + this.from + 1); this.sx = new Float32Array(n + this.from + 1); this.sy = new Float32Array(n + this.from + 1);
    return { ...b, nbody: body, slots, geoms };
  }
  /** Still to be put down, besides those with bodies. `state`: the newest the solver has said. */
  left(state: Uint8Array) { let n = this.waiting; for (const o of this.all) n += Number(o.state === ON || (o.state === CROSSING && !o.in) || (o.state === LANDING && state[o.real] !== 1)); return n; }
  get out() { let n = 0; for (const o of this.all) n += Number(o.state !== OFF); return n; }
  get on() { return this.all.length > 0; }

  private pass(o: One, s: Shot, slot: number) { this.shots.push({ ...s, slot, body: s.body - o.body + this.b!.slots[slot].bodies[0][1] }); }
  /** A bullet, at whoever is drawn there: what is drawn runs a little behind what the solver knows, so it may be for the body he has just got, or for one who has just given his up. False: not ours. */
  hit(s: Shot): boolean {
    if (s.slot < this.from) { const o = this.claim.get(s.slot); if (o?.state !== LANDING) return false; if (o.hit.length < 12) o.hit.push({ ...s, slot: o.slot, body: s.body - this.b!.slots[s.slot].bodies[0][1] + o.body }); o.urgent = true; return true; }
    const o = this.all[s.slot - this.from]; if (!o) return true; if (o.state === OFF) { if (this.t - o.goneAt < 0.4) this.pass(o, s, o.gone); return true; }
    if (o.state === CROSSING && o.in) { this.pass(o, s, o.real); return true; } o.urgent = true; if (o.hit.length < 12) o.hit.push(s); return true;
  }
  /** It went off. Those the solver has are its business; this is for any who had no body in time. */
  blast(x: number, y: number, z: number) { for (const o of this.all) { if (o.state !== ON && !(o.state === CROSSING && !o.in)) continue; const dx = o.x - x, dy = o.y - y, r = Math.max(Math.hypot(dx, dy), 0.3), k = 1 - r / 4.6; if (k <= 0) continue; o.urgent = o.doomed = true; o.hit.push({ slot: o.slot, body: o.body + o.chest, p: [o.x, o.y, z + 1.1], d: [0.9 * dx / r, 0.9 * dy / r, 0.43], impulse: 90 * k ** 1.3, damage: 260 * k * k + 54 * k }); } }
  /** Put down for good, perhaps before anybody saw him in his new body. */
  died(slot: number) { const o = this.claim.get(slot); if (o && o.state === CROSSING && o.in) { this.claim.delete(slot); this.count.crossed++; o.gone = slot; o.goneAt = -9; o.state = OFF; o.real = -1; o.in = false; o.urgent = o.doomed = false; } }
  /** The solver lost his new body before anybody saw it: he walks on as he was. */
  lost(slot: number) { const o = this.claim.get(slot); if (o && o.state === CROSSING && o.in) { this.claim.delete(slot); o.state = ON; o.in = false; o.real = -1; o.again = this.t + 0.5; } }
  /** Something is about to go off here. */
  wake(x: number, y: number, r: number) { for (const o of this.all) if (o.state === ON && Math.hypot(o.x - x, o.y - y) < r) o.urgent = o.doomed = true; }
  entered(slot: number) { const o = this.claim.get(slot); if (!o || o.state !== CROSSING) return; o.in = true; for (const s of o.hit.splice(0)) this.pass(o, s, slot); }
  refused(slot: number) { const o = this.claim.get(slot); this.claim.delete(slot); if (o && o.state === LANDING) { for (const s of o.hit.splice(0)) this.pass(o, s, slot); o.urgent = false; o.state = OFF; o.real = -1; const k = this.kept.get(slot); if (k) { k.seat = -1; this.kept.delete(slot); } return; } if (o && o.state === CROSSING) { this.count.refused++; o.state = ON; o.real = -1; o.in = false; o.again = this.t + 0.15 + 0.4 * this.r(); } }

  /** One picture. `state`, P, R: what is being shown, with room after the real ones. `flow`: how much of real time the solver manages. */
  step(dt: number, me: { x: number; y: number }, state: Uint8Array, health: Float32Array, up: Uint8Array, P: Float32Array, R: Float32Array, flow: number) {
    if (!this.on) return; this.t += dt; const b = this.b!, root = (i: number) => 3 * b.slots[i].bodies[0][1];
    for (const o of this.all) {
      if (o.state === CROSSING) { if (o.in && state[o.real]) { this.same(o.slot, o.real); this.claim.delete(o.real); this.count.crossed++; o.gone = o.real; o.goneAt = this.t; o.state = OFF; o.real = -1; o.urgent = o.doomed = false; } else if (this.t - o.asked > 3) this.refused(o.real); }
      else if (o.state === LANDING) { if (state[o.real] === 1) { const j = root(o.real), q = 4 * (j / 3); o.x = P[j]; o.y = P[j + 1]; o.h = Math.atan2(2 * (R[q] * R[q + 3] + R[q + 1] * R[q + 2]), 1 - 2 * (R[q + 2] ** 2 + R[q + 3] ** 2)); if (this.t - o.asked > 1.5) this.refused(o.real); } else if (state[o.real]) this.refused(o.real); /* he died first */ else { this.same(o.real, o.slot); if (this.claim.get(o.real) === o) this.claim.delete(o.real); o.state = ON; o.real = -1; o.wait = 9; } }
    }
    this.walk(dt, me, state, P, R, root); this.deal(me, state, health, up, P, R, root, flow);
    for (let i = 0; i < this.all.length; i++) { const o = this.all[i], on = o.state === ON || o.state === CROSSING; state[o.slot] = on ? 1 : 0; health[o.slot] = 1; up[o.slot] = 1; this.spots[2 * i] = o.state === ON ? o.x : NaN; this.spots[2 * i + 1] = o.state === ON ? o.y : NaN; }
  }
  private walk(dt: number, me: { x: number; y: number }, state: Uint8Array, P: Float32Array, R: Float32Array, root: (i: number) => number) {
    const { cells, chain, sx, sy } = this, key = (x: number, y: number) => (Math.imul(Math.floor(x / 1.5), 73856093) ^ Math.imul(Math.floor(y / 1.5), 19349663)) & 16383; cells.fill(-1); let n = 0; const put = (x: number, y: number) => { const c = key(x, y); sx[n] = x; sy[n] = y; chain[n] = cells[c]; cells[c] = n++; };
    for (let i = 0; i < this.from; i++) if (state[i] === 1) { const j = root(i); put(P[j], P[j + 1]); } put(me.x, me.y); for (const o of this.all) if (o.state === ON || o.state === CROSSING) put(o.x, o.y);
    for (const o of this.all) {
      if (o.state !== ON) continue; o.wait += dt; const far = Math.hypot(o.x - me.x, o.y - me.y); if (o.wait < (far < 22 ? 0 : far < 40 ? 0.06 : 0.11)) continue; const t = Math.min(o.wait, 0.25); o.wait = 0;
      const to = aim(o.x, o.y, me.x, me.y), w2 = this.mind?.want, hard = w2 ? Math.max(0.12, Math.min(1.35, w2[2 * o.slot + 1])) : 1; let want = Math.atan2(to.y - o.y, to.x - o.x) + (w2 ? w2[2 * o.slot] : 0), gap = 9, px = 0, py = 0; const C0 = Math.cos(o.h), S0 = Math.sin(o.h);
      for (let cx = -1; cx <= 1; cx++) for (let cy = -1; cy <= 1; cy++) for (let k = cells[key(o.x + 1.5 * cx, o.y + 1.5 * cy)]; k >= 0; k = chain[k]) { const dx = sx[k] - o.x, dy = sy[k] - o.y, d = Math.hypot(dx, dy); if (d < 1e-4 || d > 1.7) continue; if ((dx * C0 + dy * S0) / d > 0.45) gap = Math.min(gap, d); if (d < 1.15) { px -= (dx / d) * (1.15 - d); py -= (dy / d) * (1.15 - d); } }
      if (px || py) want = Math.atan2(Math.sin(want) + 1.3 * py, Math.cos(want) + 1.3 * px); let turn = want - o.h; turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI)); o.h += Math.max(-0.8 * t, Math.min(0.8 * t, turn));
      const room = o.x < HX + 2.5 || far < 13 ? 0.1 : Math.max(0.1, Math.min(1, (gap - 0.55) / 0.35)); o.rate += (room - o.rate) * Math.min(1, 3 * t); // one who is held up takes his steps slower, so his feet still hold the ground
      const w = o.walk, was = o.f; let f = was + 50 * t * o.rate * o.pace * hard, dx = -w.path[2 * Math.floor(was)], dy = -w.path[2 * Math.floor(was) + 1]; while (f >= w.n) { f -= w.n; dx += w.path[2 * w.n]; dy += w.path[2 * w.n + 1]; } o.f = f; const k = Math.floor(f); dx += w.path[2 * k]; dy += w.path[2 * k + 1];
      const C = Math.cos(o.h), S = Math.sin(o.h); { const x = o.x + C * dx - S * dy; if (x > HX + 2 || x > o.x) o.x = x; o.y += S * dx + C * dy; } this.pose(o, P, R);
    }
  }
  private pose(o: One, P: Float32Array, R: Float32Array) {
    const w = o.walk, k = w.bodies * Math.floor(o.f), C = Math.cos(o.h), S = Math.sin(o.h), c = Math.cos(o.h / 2), s = Math.sin(o.h / 2), z = hill(o.x);
    for (let b = 0; b < w.bodies; b++) { const i = 3 * (k + b), j = 3 * (o.body + b), x = w.pos[i], y = w.pos[i + 1]; P[j] = o.x + C * x - S * y; P[j + 1] = o.y + S * x + C * y; P[j + 2] = z + w.pos[i + 2]; spin(w.rot, 4 * (k + b), c, s, R, 4 * (o.body + b)); }
  }
  /** Who gets a body. */
  private deal(me: { x: number; y: number }, state: Uint8Array, health: Float32Array, up: Uint8Array, P: Float32Array, R: Float32Array, root: (i: number) => number, flow: number) {
    const b = this.b!, dist = (i: number) => { const j = root(i); return Math.hypot(P[j] - me.x, P[j + 1] - me.y); }, away = (o: One) => Math.hypot(o.x - me.x, o.y - me.y), alive = new Int32Array(this.limit.length); for (let i = this.own; i < this.from; i++) if (state[i] || this.claim.has(i)) alive[this.part[i]]++;
    const give = (slot: number): boolean => { const o = this.kinds.get(b.slots[slot].id)?.find((k) => k.state === OFF); if (!o) return false; o.state = LANDING; o.real = slot; o.asked = this.t; o.rate = 1; o.urgent = o.doomed = false; o.hit.length = 0; o.goneAt = -9; this.claim.set(slot, o); this.drop.push(slot); this.count.gave++; return true; };
    const fit = (i: number) => state[i] === 1 && !this.claim.has(i) && !this.kept.has(i) && health[i] > 0.995 && (up[i] === 1 || dist(i) > 22); // nobody who is hurt is swapped for one who is not, nor one on the floor where it would show
    const cross = (o: One, slot: number) => { const w = o.walk, k = Math.floor(o.f); this.adopt.push({ slot, x: o.x, y: o.y, yaw: o.h, q: w.q.slice(w.nq * k, w.nq * (k + 1)), v: w.v.slice(w.nv * k, w.nv * (k + 1)), a: w.a.slice(w.na * k, w.na * (k + 1)), pace: 1.15, runs: o.runs }); if (o.rate < 0.9) this.adopt[this.adopt.length - 1].v.forEach((v, i, l) => (l[i] = v * o.rate)); o.state = CROSSING; o.in = false; if (o.seat >= 0) { this.kept.delete(o.seat); o.seat = -1; } o.real = slot; o.asked = this.t; this.claim.set(slot, o); alive[this.part[slot]]++; };
    // too much for this machine: every company lets go of its furthest, and stays that much smaller until there is time to spare again
    if (flow < 0.94) this.late += 1; else this.late = Math.max(0, this.late - 2);
    if (this.late > 40 && this.t > this.trimAt) {
      this.trimAt = this.t + 0.6; const by: [number, number][][] = this.limit.map(() => []); for (let i = this.own; i < this.from; i++) if (fit(i)) { const d = dist(i); if (d > 13) by[this.part[i]].push([d, i]); }
      for (let k = 1; k < by.length; k++) { this.limit[k] = Math.max(6, Math.floor(Math.min(this.limit[k], alive[k]) * (flow < 0.8 ? 0.85 : 0.94))); by[k].sort((p, q) => q[0] - p[0]); for (const [, i] of by[k].slice(0, Math.max(0, alive[k] - this.limit[k]))) if (give(i)) this.count.trimmed++; }
    }
    if (flow > 0.985 && this.t > this.easeAt) { this.easeAt = this.t + 4; for (let k = 0; k < this.limit.length; k++) this.limit[k]++; }
    let n = 0;
    for (const o of this.all) { if (o.state === ON && !o.urgent && away(o) < NEAR) o.urgent = true; }
    for (const o of this.all) { // shot, or too near: now, whatever it takes
      if (o.state !== ON || !o.urgent || this.t < o.again || n >= 10) continue; if (o.seat >= 0) { if (!state[o.seat] && !this.claim.has(o.seat)) { cross(o, o.seat); n++; } else if (this.t - o.since > 1) { this.kept.delete(o.seat); o.seat = -1; } continue; }
      const seats = this.seats.get(o.walk.id)!, free = seats.find((i) => !state[i] && !this.claim.has(i) && !this.kept.has(i)); if (free !== undefined) { cross(o, free); n++; continue; }
      const shot = o.hit.length > 0 || o.doomed; let best = -1, far = shot ? 11 : Math.max(19, away(o) + 4); for (const i of seats) if (fit(i) || (shot && state[i] === 1 && !this.claim.has(i) && dist(i) > 20)) { const d = dist(i); if (d > far) { far = d; best = i; } } o.again = this.t + 0.12; if (best >= 0 && give(best)) { this.kept.set(best, o); o.seat = best; o.since = this.t; n++; }
    }
    for (const [id, seats] of this.seats) for (const i of seats) { // a free body goes to the nearest of its kind
      if (n >= 10) break; if (state[i] || this.claim.has(i) || this.kept.has(i) || alive[this.part[i]] >= this.limit[this.part[i]]) continue; let best: One | null = null, near = Infinity; for (const o of this.kinds.get(id) ?? []) if (o.state === ON && this.t >= o.again) { const d = away(o); if (d < near) { near = d; best = o; } } if (best) { cross(best, i); n++; }
    }
    if (this.t > this.swapAt) { // he has walked round to where they are thin: bodies follow him
      this.swapAt = this.t + 0.3; let k = 0; for (const [id, seats] of this.seats) { let e: One | null = null, near = 48; for (const o of this.kinds.get(id) ?? []) if (o.state === ON && !o.urgent) { const d = away(o); if (d < near) { near = d; e = o; } } if (!e || k > 3) continue; if (seats.some((i) => fit(i) && dist(i) > near + 12)) { e.urgent = true; k++; } }
    }
    if (this.waiting && this.out < this.most) { const spare = this.all.filter((o) => o.state === OFF); for (let k = 0; k < Math.min(3, this.waiting, this.most - this.out, spare.length - 20); k++) { const o = spare[Math.floor(this.r() * spare.length)]; if (o.state !== OFF) continue; o.state = ON; if (this.pack.n-- <= 0) this.pack = { x: Math.max(me.x + 62, 84) + 12 * this.r(), y: (this.r() - 0.5) * 70, n: 8 + Math.floor(34 * this.r()) }; /* they come in groups too */ { const q = 6.283 * this.r(), d = 4.5 * Math.sqrt(this.r()); o.x = this.pack.x + d * Math.cos(q); o.y = this.pack.y + d * Math.sin(q); } o.h = Math.PI; o.wait = 9; o.urgent = o.doomed = false; o.hit.length = 0; o.goneAt = -9; this.pose(o, P, R); this.waiting--; } }
  }
}

// The physics side of the game. Runs in a worker, and in Node for the tests.
// A bullet, a blast and a shove are impulses on a rigid body. A wound takes strength out of that limb's muscles. Everything a zombie
// does about it (stagger, limp, fall, get up, crawl) is its own trained network. Bodies are placed once, when they enter; never in play.
import type { MainModule } from '@mujoco/mujoco';
import { Pack } from '../../src/pack.ts';
import { Policy, type PolicyBundle } from '../../src/policy.ts';
import { createFastPolicy } from '../../src/fastPolicy.ts';
import { Interaction } from '../../src/interaction.ts';
import { Attention } from '../../src/attention.ts';
import { TouchSchedule } from '../../src/solverPreset.ts';
import { SpeedRequest, Traits } from '../../src/traits.ts';
import { varyIndividual } from '../../src/individual.ts';
import { Sprint } from './sprint.ts';
import { controllerFor, type Manifest } from '../../src/roster.ts';
import type { ControllerSpec, Sim } from '../../src/sim.ts';
import type { Actor } from '../../src/hordeWorld.ts';
import { aim, barrels, boxes, footing, gates, HX, open, lairs, baseOf, heapHeight, levelXml, hill, random, start, type Gate, type Slab } from './level.ts';
import { Routes } from './routes.ts';
import { spin } from './walks.ts';

/** How far past its own pace each is asked to go, towards the quickest it trained at. */
const HASTE = 0.8;
/** How much faster a runner's muscles shorten, at the same strength: hips at 11 rad/s, as in a person sprinting. He learned to run with this (train/hunt/sprint.zsh). */
const QUICK = 1.7;
/** Push off the ground, m/s: clears 1.25 m. */
const JUMP = 4.95;
/** One of the far crowd who is to have a real body from now on: where, which way, and the state his step was in (walks.ts). */
export interface Arrival { slot: number; x: number; y: number; yaw: number; q: Float32Array; v: Float32Array; a: Float32Array; pace: number; runs: boolean }
export const PARKED = 0, ALIVE = 1, DEAD = 2;
export type Zone = 'head' | 'torso' | 'l_arm' | 'r_arm' | 'l_leg' | 'r_leg';
const LIMB = ['l_arm', 'r_arm', 'l_leg', 'r_leg'] as const;
export interface Shot { slot: number; body: number; p: [number, number, number]; d: [number, number, number]; impulse: number; damage: number }
export interface Input { vx: number; vy: number; run: boolean; shove?: boolean; jump?: boolean; /** Where the player really is, for a company that only follows. */ me?: { x: number; y: number; z: number; vx: number; vy: number }; yaw: number }
export type Event =
  | { type: 'hurt'; slot: number; zone: Zone; damage: number; dead: boolean; lost: boolean }
  | { type: 'strike'; slot: number; kind: 'hand' | 'mouth' | 'grip'; damage: number; x: number; y: number }
  | { type: 'step' | 'thud'; slot: number; force: number }
  | { type: 'enter' | 'refused' | 'down' | 'up' | 'leave'; slot: number }
  | { type: 'blast'; x: number; y: number; z: number; barrel: number; damage: number }
  | { type: 'shoved'; slot: number };
export interface Geom { body: number; slot: number; type: number; size: number[]; pos: number[]; quat: number[] }
export interface SlotInfo { id: string; bodies: [string, number][]; mass: number; restPos: number[]; restQuat: number[]; skull: number[] | null }
export interface Binding { gen: number; nbody: number; slots: SlotInfo[]; geoms: Geom[] }
export interface Frame { gen: number; t: number; pos: Float32Array; rot: Float32Array; x: number; y: number; z: number; vx: number; vy: number; grips: number; state: Uint8Array; health: Float32Array; limbs: Float32Array; up: Uint8Array; events: Event[]; cost: number; /** How many companies are on longer physics steps. */ eased: number }
interface Push { body: number; f: [number, number, number]; m: [number, number, number]; left: number }
interface Slot {
  id: string; sim: Sim; act: (o: Float32Array) => Float32Array; traits: Traits; keen: number; quick: Float64Array; base: number[]; vigour: number; lean: number; urge: SpeedRequest; route: 0 | 1;
  state: number; hp: number; max: number; limbs: number[]; px: number; py: number; heads: number[]; pace: number; dead: number; was: boolean;
  hands: number[]; feet: number[]; trunk: number[]; loads: number[]; best: number; stall: number; dof: number; since: number;
}
export interface Assets { manifest: Manifest; spec: ControllerSpec; sprints?: Sprint[]; policy: (id: string) => Promise<Policy>; xml: (id: string) => Promise<string> }

export function assets(read: (path: string) => Promise<string>): Promise<Assets> {
  const policies = new Map<string, Promise<Policy>>(), bodies = new Map<string, Promise<string>>();
  const once = <T>(m: Map<string, Promise<T>>, k: string, f: () => Promise<T>) => { let p = m.get(k); if (!p) { p = f(); m.set(k, p); p.catch(() => m.delete(k)); } return p; };
  return Promise.all([read('manifest.json'), read('controller_spec.json')]).then(([m, s]) => ({
    manifest: JSON.parse(m), spec: JSON.parse(s),
    policy: (id) => once(policies, id, async () => { const p = new Policy(JSON.parse(await read(`policies/${id}.json`))); if (!(p.selfTest() < 1e-3)) throw Error(`Controller ${id} failed its self-test`); return p; }),
    xml: (id) => once(bodies, id, () => read(`bodies/${id}.xml`)),
  }));
}

/** Hit points by mass and character: a husk is paper, the giant is a wall. */
const TOUGH: Record<string, number> = { bloated_giant: 620, knuckle_brute: 430, builder: 170, riot_officer: 190, ball: 230, mutant_arm: 170, chef: 130, tiny_husk: 45, old_woman: 70, big_head: 120, two_heads: 150, legless: 70, half_crawler: 70, one_leg: 90 };
const zoneOf = (name: string): Zone => (/^head|^neck/.test(name) ? 'head' : /^[lr]_(upper_arm|forearm|hand)/.test(name) ? (`${name[0]}_arm` as Zone) : /^[lr]_(thigh|shin|foot)/.test(name) ? (`${name[0]}_leg` as Zone) : 'torso');

export class World {
  readonly pack: Pack; readonly slots: Slot[] = []; readonly fight: Interaction; readonly binding: Binding;
  readonly routes: Routes; readonly names: string[]; time = 0;
  private land = new Set<number>(); private attention: Attention; private sensors: TouchSchedule; private sprints: (Sprint | undefined)[] = []; private share: Float32Array; private chest: number[] = [];
  private slotOf: Int16Array; private pushes: Push[] = []; private events: Event[] = []; private ticks = 0; private r: () => number;
  private barrelGeom: number[]; private barrelOn = barrels.map(() => true); private fuses: { i: number; t: number }[] = []; private shoveAt = -9; private nbody: number; private height: (x: number, y: number) => number;
  private runs: Uint8Array; private actors: Actor[];
  /** Nothing hurts the player, for the title screen. */
  safe = false; cost = 0; lost = 0; private airborne = 0; private me: number; private grip: number; private jumpAt = -9; private biteAt = new Map<number, number>();

  static async build(mj: MainModule, a: Assets, ids: string[], slabs: Slab[], gen: number, seed: number, gone: number[] = [], at: { x: number; y: number } = start) {
    const cast = await Promise.all(ids.map(async (id) => { const c = controllerFor(id, a.manifest); if (!c) throw Error(`No controller for ${id}`); return { id, xml: await a.xml(id), policy: await a.policy(c.id) }; }));
    return new World(mj, a, cast, slabs, gen, seed, gone, at);
  }

  private constructor(mj: MainModule, a: Assets, cast: { id: string; xml: string; policy: Policy }[], slabs: Slab[], gen: number, seed: number, gone: number[], at: { x: number; y: number }) {
    this.r = random(seed ^ 0x51f15e);
    const pack = (this.pack = new Pack(mj, a.spec, cast.map((c) => ({ xml: c.xml, opts: c.policy.simOptions })), levelXml(slabs))), { model: m, data: d, sims } = pack;
    this.nbody = m.nbody; this.height = heapHeight(slabs); this.routes = new Routes(this.height);
    this.names = Array.from({ length: m.nbody }, (_, b) => mj.mj_id2name(m, 1, b) ?? '');
    this.barrelGeom = barrels.map((_, i) => mj.mj_name2id(m, 5, `barrel_${i}`)); for (const i of gone) this.remove(i);
    for (let g = 0; g < m.ngeom; g++) if (/^(floor|hill|slab_)/.test(mj.mj_id2name(m, 5, g) ?? '')) this.land.add(g);
    m.opt.disableflags |= mj.mjtDisableBit.mjDSBL_AUTORESET.value; // a bad number must never restart everybody at the origin
    this.me = mj.mj_name2id(m, 5, 'player_body'); this.grip = (m.geom_condim as Int32Array)[this.me];
    this.slotOf = new Int16Array(m.nbody).fill(-1);
    for (let b = 1; b < m.nbody; b++) this.slotOf[b] = sims.findIndex((s) => s.pelvis === sims[0].bodyRoot[b]);
    // bind pose: every body stands at the origin until the first reset
    const xp = Float64Array.from(d.xpos as Float64Array), xq = Float64Array.from(d.xquat as Float64Array), gx = d.geom_xpos as Float64Array;
    const gs = m.geom_size as Float64Array, gp = m.geom_pos as Float64Array, gq = m.geom_quat as Float64Array, gt = m.geom_type as Int32Array, geoms: Geom[] = [];
    for (let g = 0; g < m.ngeom; g++) { const b = sims[0].geomBody[g], s = this.slotOf[b]; if (s >= 0) geoms.push({ body: b, slot: s, type: gt[g], size: [...gs.subarray(3 * g, 3 * g + 3)], pos: [...gp.subarray(3 * g, 3 * g + 3)], quat: [...gq.subarray(4 * g, 4 * g + 4)] }); }
    this.chest = sims.map((s) => this.names.indexOf('chest' + s.suffix));
    this.fight = new Interaction(pack); this.fight.reset(seed);
    this.attention = new Attention(sims); this.sensors = new TouchSchedule(pack);
    this.binding = { gen, nbody: m.nbody, geoms, slots: sims.map((s, i) => {
      const bodies = this.names.map((n, b) => [n, b] as [string, number]).filter(([, b]) => this.slotOf[b] === i).map(([n, b]) => [n.slice(0, -s.suffix.length), b] as [string, number]), h = mj.mj_name2id(m, 5, 'head' + s.suffix);
      return { id: cast[i].id, bodies, mass: s.totalMass, restPos: bodies.flatMap(([, b]) => [...xp.subarray(3 * b, 3 * b + 3)]), restQuat: bodies.flatMap(([, b]) => [...xq.subarray(4 * b, 4 * b + 4)]), skull: h < 0 ? null : [gx[3 * h], gx[3 * h + 1], gx[3 * h + 2], gs[3 * h]] };
    }) };
    const n = sims.length, wall = (x: number, y: number) => { if (x > HX + 5.5) return 0; const b = boxes.find((b) => Math.abs(x - b.x) < b.w / 2 && Math.abs(y - b.y) < b.d / 2); return b ? baseOf(b) + b.h : Math.max(hill(x), this.height(x, y)); };
    sims.forEach((sim, i) => {
      const { id, policy } = cast[i], t = new Traits(policy.bundle, new URLSearchParams(), a.manifest.characters), rough = !!policy.bundle.terrain; t.fit(sim, id); if (cast.findIndex((c) => c.id === id) !== i) varyIndividual(t, seed, i); // the second nurse is not the first: her own pace and her own weak side
      sim.ground = (x, y) => { const h = wall(x, y); return this.runs?.[i] ? h - hill(x) + hill((d.qpos as Float64Array)[sim.rootQ]) : h; }; // a runner learned hills as a tilt, not as ground that rises ahead; heights are taken from the ground under it; those that trained on broken ground also feel it ahead
      const at = (re: RegExp) => sim.touchNames.flatMap((s, k) => (re.test(s) ? [sim.firstTouch + k] : [])), hp = TOUGH[id] ?? 100;
      this.slots.push({ id, sim, act: ((e) => (o: Float32Array) => e.act(o))(createFastPolicy(policy)), traits: t, keen: 0.82 + 0.2 * this.r(), quick: Float64Array.from(sim['wmax']), base: LIMB.map((k) => t.values[k]), vigour: t.values.vigour, lean: t.values.lean, urge: new SpeedRequest(this.r), route: rough ? 1 : 0, state: PARKED, hp, max: hp, limbs: [1, 1, 1, 1], px: 0, py: 0, heads: this.names.filter((s, b) => this.slotOf[b] === i && /^head/.test(s)).map(() => 1), pace: 1, dead: 0, was: true, hands: this.names.flatMap((m, b) => (this.slotOf[b] === i && /^[lr]_(hand|forearm)/.test(m) ? [b] : [])), feet: at(/heel|toe|foot/), trunk: at(/chest|pelvis|head/), loads: [0, 0], best: 99, stall: 0, dof: sim.nAct + 6, since: 0 });
    });
    this.runs = new Uint8Array(n); this.share = new Float32Array(n); this.sprints = cast.map((c) => a.sprints?.find((k) => k.fits(c.id, c.policy.bundle)));
    this.actors = this.slots.map((s) => ({ id: s.id, x: 0, y: 0, vx: 0, vy: 0, up: true, crawler: s.sim.crawler, touching: false, supported: false }));
    pack.reset(at.x, at.y, sims.map((_, i) => ({ x: 60 + 5 * i, y: 60, yaw: 0, z: 20 })), footing(at.x, at.y, (i) => gone.includes(i))); // he may be standing on something when a wave starts
    this.slots.forEach((_, i) => this.hold(i));
    this.fight.onImpact = (h) => { if (h.kind === 'hand' || h.kind === 'mouth' || h.kind === 'grip') this.events.push({ type: 'strike', slot: h.i, kind: h.kind, damage: this.safe ? 0 : h.damage, x: h.x, y: h.y }); };
  }

  private remove(i: number) { this.barrelOn[i] = false; (this.pack.model.geom_contype as Int32Array)[this.barrelGeom[i]] = 0; this.routes.burst(i); }

  /** Out on the plain: make for the open end of the yard, spread over its width, or straight for a player who has come out. */
  private plain(a: { x: number; y: number }, px: number, py: number) {
    const d = Math.hypot(px - a.x, py - a.y); if (px > HX - 2.5 || d < 1.6) return { x: px, y: py, far: d };
    const { x: gx, y: gy } = aim(a.x, a.y, px, py); return { x: gx, y: gy, far: Math.hypot(gx - a.x, gy - a.y) + Math.hypot(px - gx, py - gy) };
  }
  /** Zombies of the other companies: where they stand now, x and y, NaN for none. They are solid to ours through a soft push, as ours are to them. */
  others: Float32Array | null = null; /** What each makes of it all on the plain (mind.ts): a turn off the straight way and how hard he goes. */ want: Float32Array | null = null; mine = [0, 0]; private cells = new Int32Array(8192); private chain = new Int32Array(0);
  private press() {
    const o = this.others; if (!o) return; const n = o.length / 2, cells = this.cells; if (this.chain.length < n) this.chain = new Int32Array(n); cells.fill(-1);
    const key = (x: number, y: number) => (Math.imul(Math.floor(x), 73856093) ^ Math.imul(Math.floor(y), 19349663)) & 8191;
    for (let k = 0; k < n; k++) { if (k >= this.mine[0] && k < this.mine[1]) continue; const x = o[2 * k]; if (x !== x) continue; const c = key(x, o[2 * k + 1]); this.chain[k] = cells[c]; cells[c] = k; }
    this.slots.forEach((s, i) => {
      if (s.state !== ALIVE) return; const a = this.actors[i]; let fx = 0, fy = 0;
      for (let cx = -1; cx <= 1; cx++) for (let cy = -1; cy <= 1; cy++) for (let k = cells[key(a.x + cx, a.y + cy)]; k >= 0; k = this.chain[k]) { const dx = a.x - o[2 * k], dy = a.y - o[2 * k + 1], d = Math.hypot(dx, dy); if (d < 0.66 && d > 0.01) { const f = Math.min(1100 * (0.66 - d), 420) / d; fx += dx * f; fy += dy * f; } }
      s.px = fx; s.py = fy; const f = Math.hypot(fx, fy); if (f < 1) return; const k = (Math.min(f, 520) / f) * 0.02 * Math.min(s.sim.totalMass / 70, 1.6), b = s.sim.pelvis, c = this.chest[i], x = this.pack.data.xipos as Float64Array;
      this.kick(b, [x[3 * b], x[3 * b + 1], x[3 * b + 2]], [0.55 * fx * k, 0.55 * fy * k, 0], 4); this.kick(c, [x[3 * c], x[3 * c + 1], x[3 * c + 2]], [0.45 * fx * k, 0.45 * fy * k, 0], 4);
    });
  }
  /** Stand a whole company up at once, on ground known to be clear. */
  enterAll(places: Gate[], pace: number, runs: number) {
    const { data: d, model: m } = this.pack, q = d.qpos as Float64Array;
    places.forEach((g, i) => {
      const s = this.slots[i], sim = s.sim, r = sim.rootQ, key = this.pack['starts'][i]; q.set(key ?? (m.qpos0 as Float64Array).subarray(r, r + s.dof + 1), r); q[r] = g.x; q[r + 1] = g.y; q[r + 2] += hill(g.x) + 0.01;
      const c = Math.cos(g.yaw / 2), n = Math.sin(g.yaw / 2), w0 = q[r + 3], x0 = q[r + 4], y0 = q[r + 5], z0 = q[r + 6]; q[r + 3] = c * w0 - n * z0; q[r + 4] = c * x0 - n * y0; q[r + 5] = c * y0 + n * x0; q[r + 6] = c * z0 + n * w0;
      Object.assign(s, { state: ALIVE, hp: s.max, pace: pace * (0.85 + 0.3 * this.r()) }); this.runs[i] = Number(this.r() < runs && !!this.sprints[i]); sim.groundZ = hill(g.x); sim.beginControl(!!key); this.brace(s); this.actors[i].x = g.x; this.actors[i].y = g.y; this.events.push({ type: 'enter', slot: i });
    }); this.pack.mj.mj_forward(m, d);
  }
  /** One waiting its turn hangs far away, out of every contact. */
  private hold(i: number) {
    const { sim: s, dof } = this.slots[i], d = this.pack.data, q = d.qpos as Float64Array;
    q.set(this.pack['starts'][i] ?? (this.pack.model.qpos0 as Float64Array).subarray(s.rootQ, s.rootQ + dof + 1), s.rootQ); // the whole pose: a bad number left in a joint would touch everybody
    q[s.rootQ] = 60 + 5 * i; q[s.rootQ + 1] = 60; q[s.rootQ + 2] = 20; (d.qvel as Float64Array).fill(0, s.rootV, s.rootV + dof); (d.qacc_warmstart as Float64Array).fill(0, s.rootV, s.rootV + dof);
  }

  get alive() { return this.slots.filter((s) => s.state === ALIVE).length; }
  /** Bring one in through a gate. False if the gate is not clear yet. */
  enter(i: number, gate: number | Gate, pace = 1, runs = false): boolean {
    const s = this.slots[i], g = typeof gate === 'number' ? [...gates, ...lairs][gate] : gate, sim = s.sim, { data: d, model: m } = this.pack, q = d.qpos as Float64Array, r = sim.rootQ;
    if (s.state !== PARKED) return false;
    const along = (this.r() - 0.5) * (g.name === 'field' ? 0 : g.name === 'lair' ? 0.6 : 1.3), x = g.x + (g.yaw % Math.PI ? along : 0), y = g.y + (g.yaw % Math.PI ? 0 : along);
    if (this.slots.some((o) => o.state !== PARKED && Math.hypot(q[o.sim.rootQ] - x, q[o.sim.rootQ + 1] - y) < (o.sim.totalMass > 200 || sim.totalMass > 200 || sim.crawler ? 1.7 : 1.15)) || Math.hypot(q[sim.pxQ] - x, q[sim.pyQ] - y) < 3.5) return false;
    try { this.fight.replace(i, i + this.ticks, 7); } catch { return false; }
    const key = this.pack['starts'][i], yaw = g.yaw + (this.r() - 0.5) * 0.4;
    q.set(key ?? (m.qpos0 as Float64Array).subarray(r, r + s.dof + 1), r);
    const floor = hill(x); q[r] = x; q[r + 1] = y; q[r + 2] += floor; const c = Math.cos(yaw / 2), n = Math.sin(yaw / 2), w0 = q[r + 3], x0 = q[r + 4], y0 = q[r + 5], z0 = q[r + 6];
    q[r + 3] = c * w0 - n * z0; q[r + 4] = c * x0 - n * y0; q[r + 5] = c * y0 + n * x0; q[r + 6] = c * z0 + n * w0;
    (d.qvel as Float64Array).fill(0, sim.rootV, sim.rootV + s.dof); (d.qacc_warmstart as Float64Array).fill(0, sim.rootV, sim.rootV + s.dof);
    Object.assign(s, { state: ALIVE, hp: s.max, limbs: [1, 1, 1, 1], heads: s.heads.map(() => 1), pace, was: true, best: 99, stall: 0, since: 0, urge: new SpeedRequest(this.r) });
    this.runs[i] = Number(runs && !!this.sprints[i]); this.share[i] = 0;
    sim.groundZ = floor; sim.beginControl(!!key); this.attention.heads[i].state.fill(0); this.brace(s);
    this.pack.mj.mj_forward(m, d); let deep = this.overlap(i);
    if (deep.ground > 0.002) { q[r + 2] += deep.ground + 0.01; this.pack.mj.mj_forward(m, d); deep = this.overlap(i); }
    if (deep.other > 0.004 || deep.ground > 0.01) { s.state = PARKED; this.hold(i); return false; } // no room here: never let the solver push two bodies apart
    this.events.push({ type: 'enter', slot: i }); return true;
  }
  /** Give these a real body in the middle of their step. One with no room for it is refused, and stays as he was. */
  adopt(list: Arrival[]) {
    const { data: d, model: m, mj } = this.pack, q = d.qpos as Float64Array, v = d.qvel as Float64Array, s0 = this.slots[0].sim, done: number[] = [];
    for (const a of list) {
      const s = this.slots[a.slot], z = s?.sim, r = z?.rootQ; let ok = !!s && s.state === PARKED && a.q.length === s.dof + 1 && Math.hypot(a.x - q[s0.pxQ], a.y - q[s0.pyQ]) > 0.9; if (ok) try { this.fight.replace(a.slot, a.slot + this.ticks, 7); } catch { ok = false; }
      if (!ok) { this.events.push({ type: 'refused', slot: a.slot }); continue; }
      const c = Math.cos(a.yaw / 2), n = Math.sin(a.yaw / 2), C = Math.cos(a.yaw), S = Math.sin(a.yaw); q.set(a.q, r); spin(a.q, 3, c, n, q, r + 3); q[r] = a.x; q[r + 1] = a.y; q[r + 2] += hill(a.x) + 0.002;
      v.set(a.v, z.rootV); v[z.rootV] = C * a.v[0] - S * a.v[1]; v[z.rootV + 1] = S * a.v[0] + C * a.v[1]; (d.qacc_warmstart as Float64Array).fill(0, z.rootV, z.rootV + s.dof);
      Object.assign(s, { state: ALIVE, hp: s.max, limbs: [1, 1, 1, 1], heads: s.heads.map(() => 1), pace: a.pace, was: true, best: 99, stall: 0, since: 0, px: 0, py: 0, loads: [1, 0], urge: new SpeedRequest(this.r) });
      this.runs[a.slot] = Number(a.runs && !!this.sprints[a.slot]); this.share[a.slot] = 0; z.groundZ = hill(a.x); z.beginControl(true); z.prevAction.set(a.a); this.attention.heads[a.slot].state.fill(0); this.brace(s); this.actors[a.slot].x = a.x; this.actors[a.slot].y = a.y; done.push(a.slot);
    }
    if (!done.length) return; let sure = this.settle();
    for (const i of done.reverse()) if (!sure || this.overlap(i).other > 0.03) { this.slots[i].state = PARKED; this.hold(i); this.events.push({ type: 'refused', slot: i }); sure = this.settle(); } else this.events.push({ type: 'enter', slot: i }); // one at a time: of two in the same place the other may stay
  }

  /** These give their bodies up and walk on in the far crowd. Not one who was hit in the meantime: he would rise again. */
  yield(list: number[]) { for (const i of list) { const s = this.slots[i]; if (s.state === ALIVE && s.hp >= s.max && !this.pushes.some((p) => this.slotOf[p.body] === i && p.left > 4)) this.leave(i); else this.events.push({ type: 'refused', slot: i }); } }

  /** How far a body just placed is inside the ground, or inside anything else. */
  private overlap(i: number) {
    const { data: d } = this.pack, s0 = this.slots[0].sim, cs = d.contact, out = { ground: 0, other: 0 };
    for (let k = 0; k < d.ncon; k++) { const c = cs.get(k)!, a = s0.geomBody[c.geom1], b = s0.geomBody[c.geom2], ia = this.slotOf[a], ib = this.slotOf[b]; if ((ia === i) !== (ib === i)) { const g = ia === i ? c.geom2 : c.geom1, land = this.land.has(g); out[land ? 'ground' : 'other'] = Math.max(out[land ? 'ground' : 'other'], -c.dist); } c.delete(); }
    cs.delete(); return out;
  }
  leave(i: number) { const s = this.slots[i]; if (s.state === PARKED) return; s.state = PARKED; this.pushes = this.pushes.filter((p) => this.slotOf[p.body] !== i); this.hold(i); this.events.push({ type: 'leave', slot: i }); }

  /** Put what its wounds have left of each limb into the motors, and tell the network. */
  /** On his feet only: nobody springs up off the floor with a sprinter's legs. */
  private quicken(s: Slot, on: boolean) { const k = on ? QUICK : 1, w = s.sim['wmax']; if (w[0] !== s.quick[0] * k) for (let j = 0; j < s.sim.nAct; j++) w[j] = s.quick[j] * k; }
  private brace(s: Slot) {
    const v = s.traits.values, runs = this.runs[this.slots.indexOf(s)]; LIMB.forEach((k, j) => { v[k] = (runs && s.base[j] ? 1 : s.base[j]) * (0.12 + 0.88 * s.limbs[j]); });
    v.vigour = runs ? 1 : s.vigour; v.lean = runs ? Math.max(s.lean, 0.4) : s.lean; s.traits.apply(s.sim);
    const z = s.sim; if (runs) { z.spine = 1; z.slack = z.stoop = z.side = 0; z['own'][0] = v.l_arm; z['own'][1] = v.r_arm; } // a runner is a fresh one: nothing set or slack yet
    this.quicken(s, !!runs);
  }

  /** Physics steps in a 20 ms tick: 4, as they trained, or 2 on a core that cannot keep up. Their networks always decide 50 times a second: halving that saves 2% and makes a quarter more of them fall. */
  subs = 4; /** Tests: keep `subs` as set. */ fixed = false; private load = 0; private easedAt = 0;
  ease(subs: number) {
    if (subs === this.subs) return; this.subs = subs; this.easedAt = this.time; const dt = 0.02 / subs; this.pack.model.opt.timestep = dt; this.fight['dt'] = dt; for (const { sim } of this.slots) { sim.dt = dt; sim.substeps = subs; }
  }
  /** Every core waits for the slowest, so each looks after itself. `ms`: what this tick took of its 20. */
  private govern(ms: number) { this.load += (ms - this.load) * 0.06; if (this.time - this.easedAt < 1) return; if (this.subs === 4 && this.load > 16.5) this.ease(2); else if (this.subs === 2 && this.load < 8.5) this.ease(4); }

  private q0 = new Float64Array(0); private v0 = new Float64Array(0); private trips = 0; mended = 0; /** What went wrong, for whoever is testing. */ note: (m: string) => void = () => {};
  /** Nothing impossible goes into the solver: one body at a mad place or speed is compared with everybody, fills its memory, and can spoil that for good. So each step starts with a look, and such a one is taken out. */
  private sane() {
    const { data: d } = this.pack, q = d.qpos as Float64Array, v = d.qvel as Float64Array, s0 = this.slots[0].sim;
    this.slots.forEach((s, i) => { if (s.state === PARKED) { if (this.ticks && v[s.sim.rootV] === v[s.sim.rootV]) return; } const { rootQ: a, rootV: b } = s.sim; let ok = Math.abs(q[a]) < 400 && Math.abs(q[a + 1]) < 400 && Math.abs(q[a + 2]) < 100; for (let k = a + 3; ok && k <= a + s.dof; k++) ok = Math.abs(q[k]) < 100; for (let k = b; ok && k < b + s.dof; k++) { const u = v[k]; if (!(Math.abs(u) < 2000)) ok = false; else if (u > 150) v[k] = 150; else if (u < -150) v[k] = -150; }
      if (ok) return; this.note(`took out ${s.id} at ${this.time.toFixed(2)}`); if (s.state === PARKED) this.hold(i); else { if (s.state === ALIVE) this.lost++; this.leave(i); } });
    if (!(Math.abs(q[s0.pxQ]) < 400 && Math.abs(q[s0.pyQ]) < 400 && Math.abs(q[s0['playerZ']]) < 100 && Math.abs(v[s0.pxV]) < 400 && Math.abs(v[s0.pyV]) < 400 && Math.abs(v[s0.pyV + 1]) < 400)) { q[s0.pxQ] = this.safeAt[0]; q[s0.pyQ] = this.safeAt[1]; q[s0['playerZ']] = this.safeAt[2]; v.fill(0, s0.pxV, s0.pxV + 3); }
  }
  private safeAt = [0, 0, 0];
  private state() { const q = this.q0, v = this.v0; let bad = 0, top = 0; for (const x of q) bad += Number(!Number.isFinite(x)); for (const x of v) { bad += Number(!Number.isFinite(x)); top = Math.max(top, Math.abs(x)); } const at = this.slots.map((s) => [s.state, +q[s.sim.rootQ].toFixed(1), +q[s.sim.rootQ + 1].toFixed(1), +q[s.sim.rootQ + 2].toFixed(1)].join(',')); return `bad ${bad}, fastest ${top.toFixed(0)}, ${at.join(' ')}`; }
  /** Work the solver's state out afresh. After a failure its lists are rubbish, and reading them would bring the whole thing down: clear them first. */
  private settle(): boolean {
    const { model: m, data: d, mj } = this.pack; try { mj.mj_forward(m, d); return true; } catch (e) { this.note(`could not settle: ${String((e as Error)?.message ?? e).slice(0, 160)}`); const q = Float64Array.from(d.qpos as Float64Array), v = Float64Array.from(d.qvel as Float64Array), t = d.time; mj.mj_resetData(m, d); (d.qpos as Float64Array).set(q); (d.qvel as Float64Array).set(v); d.time = t; return false; }
  }
  /** A step the solver could not finish, or that threw the player: go back to where the tick began, without the one moving fastest if it happens again. */
  private mend(threw: boolean, time: number) {
    const { model: m, data: d, mj } = this.pack, s0 = this.slots[0].sim; this.mended++; if (threw) mj.mj_resetData(m, d); const q = d.qpos as Float64Array, v = d.qvel as Float64Array;
    q.set(this.q0); v.set(this.v0); d.time = time; (d.qacc_warmstart as Float64Array).fill(0); (d.xfrc_applied as Float64Array).fill(0); v.fill(0, s0.pxV, s0.pxV + 3); this.pushes = [];
    if (++this.trips > 1) { let worst = -1, top = -1; this.slots.forEach((s, i) => { if (s.state === PARKED) return; for (let k = s.sim.rootV; k < s.sim.rootV + s.dof; k++) { const u = Math.abs(v[k]); if (!(u <= top)) { top = u; worst = i; } } }); if (worst >= 0) { if (this.slots[worst].state === ALIVE) this.lost++; this.leave(worst); } }
    this.settle();
  }
  private kick(body: number, p: number[], j: number[], steps = 2) {
    const c = this.pack.data.xipos as Float64Array, k = 1 / (steps * 0.005), f = j.map((v) => v * k) as Push['f'], r = [0, 1, 2].map((a) => p[a] - c[3 * body + a]);
    this.pushes.push({ body, f, m: [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], left: steps });
  }
  private kill(i: number) {
    const s = this.slots[i]; s.state = DEAD; s.hp = 0; s.dead = this.time; s.sim.out = 1e9; // no strength left, and no more attacks: the learned grip lets go
    s.sim.setStrengths([0, 0, 0, 0, 0], 0);
  }
  hurt(i: number, zone: Zone, damage: number, head = 0) {
    const s = this.slots[i]; if (s.state !== ALIVE) return;
    let lost = false; const limb = LIMB.indexOf(zone as (typeof LIMB)[number]);
    if (zone === 'head') { damage *= s.max > 300 ? 2.2 : 4; if (s.heads.length > 1) { s.heads[head] -= damage / s.max / 0.6; lost = s.heads[head] <= 0; damage = s.heads.every((h) => h <= 0) ? 1e4 : Math.min(damage * 0.3, s.hp - 1); } }
    else if (limb >= 0) { const before = s.limbs[limb]; s.limbs[limb] = Math.max(0, before - damage / (0.55 * s.max)); lost = before > 0 && s.limbs[limb] === 0; damage *= 0.45; this.brace(s); }
    s.hp -= damage; if (s.hp <= 0) this.kill(i);
    this.events.push({ type: 'hurt', slot: i, zone, damage, dead: s.hp <= 0, lost });
  }
  shoot(shots: Shot[]) {
    for (const h of shots) {
      const s = this.slots[h.slot]; if (!s || s.state === PARKED || this.slotOf[h.body] !== h.slot) continue;
      this.kick(h.body, h.p, h.d.map((v) => v * h.impulse));
      const name = this.names[h.body]; this.hurt(h.slot, zoneOf(name), h.damage, /^head2/.test(name) ? 1 : 0);
    }
  }
  blast(x: number, y: number, z: number, barrel = -1) {
    const R = 4.6, d = this.pack.data, c = d.xipos as Float64Array, mass = this.pack.model.body_mass as Float64Array, q = d.qpos as Float64Array, s0 = this.slots[0].sim;
    for (let b = 1; b < this.nbody; b++) {
      const i = this.slotOf[b]; if (i < 0 || this.slots[i].state === PARKED) continue;
      const dx = c[3 * b] - x, dy = c[3 * b + 1] - y, dz = c[3 * b + 2] - z + 0.5, r = Math.max(Math.hypot(dx, dy, dz), 0.3); if (r > R) continue;
      const j = (mass[b] * 7.5 * (1 - r / R) ** 1.3) / r; this.kick(b, [c[3 * b], c[3 * b + 1], c[3 * b + 2]], [dx * j, dy * j, dz * j], 4);
    }
    this.slots.forEach((s, i) => {
      if (s.state !== ALIVE) return; const r = Math.hypot(q[s.sim.rootQ] - x, q[s.sim.rootQ + 1] - y), k = Math.max(1 - r / R, 0); if (!k) return;
      const near = LIMB[Math.floor(this.r() * 4)]; this.hurt(i, near, 120 * k); this.hurt(i, 'torso', 260 * k * k);
    });
    barrels.forEach((b, i) => { if (this.barrelOn[i] && i !== barrel && Math.hypot(b.x - x, b.y - y) < 3.4) this.burst(i, 0.16 + 0.05 * (i % 3)); });
    const far = Math.hypot(q[s0.pxQ] - x, q[s0.pyQ] - y);
    this.events.push({ type: 'blast', x, y, z, barrel, damage: this.safe ? 0 : Math.round(75 * Math.max(1 - far / (R * 0.85), 0)) });
  }
  burst(i: number, delay = 0) { if (!this.barrelOn[i] || this.fuses.some((f) => f.i === i)) return; this.fuses.push({ i, t: this.time + delay }); }

  /** Two hands in the chest of whoever stands in front. The reaction comes back through the player's own body. */
  private shove(yaw: number) {
    const q = this.pack.data.qpos as Float64Array, x = this.pack.data.xpos as Float64Array, s0 = this.slots[0].sim, px = q[s0.pxQ], py = q[s0.pyQ], cx = Math.cos(yaw), cy = Math.sin(yaw);
    this.slots.forEach((s, i) => {
      if (s.state !== ALIVE) return; const dx = q[s.sim.rootQ] - px, dy = q[s.sim.rootQ + 1] - py, r = Math.hypot(dx, dy);
      if (r > (s.sim.crawler ? 1.15 : 1.35) || (dx * cx + dy * cy) / Math.max(r, 0.01) < 0.35) return;
      const b = this.names.indexOf('chest' + s.sim.suffix), j = Math.min(150, 62 + 0.75 * s.sim.totalMass), ux = (0.5 * dx) / r + 0.5 * cx, uy = (0.5 * dy) / r + 0.5 * cy;
      this.kick(b, [x[3 * b], x[3 * b + 1], x[3 * b + 2] + 0.2], [ux * j, uy * j, 0.12 * j], 16); this.events.push({ type: 'shoved', slot: i });
    });
  }

  tick(input: Input): void {
    const t0 = performance.now(), { data: d, mj } = this.pack, q = d.qpos as Float64Array, v = d.qvel as Float64Array, s0 = this.slots[0].sim, dt = 0.02, me = input.me; if (me) { q[s0.pxQ] = me.x; q[s0.pyQ] = me.y; q[s0['playerZ']] = me.z; v[s0.pxV] = me.vx; v[s0.pyV] = me.vy; v[s0.pyV + 1] = 0; } this.press();
    const px = q[s0.pxQ], py = q[s0.pyQ], player = { x: px, y: py, vx: v[s0.pxV], vy: v[s0.pyV] };
    for (const f of this.fuses.splice(0)) { if (f.t > this.time) this.fuses.push(f); else { const b = barrels[f.i]; this.remove(f.i); this.blast(b.x, b.y, hill(b.x) + 0.4, f.i); } }
    if (this.ticks % 10 === 0) this.routes.update(((this.ticks / 10) % 2) as 0 | 1, px, py, this.slots.filter((s, i) => s.state === DEAD || (s.state === ALIVE && !this.actors[i].up && !s.sim.crawler)).map((s) => ({ x: q[s.sim.rootQ], y: q[s.sim.rootQ + 1] })));
    if (this.ticks === 0) this.routes.update(1, px, py, []);
    // A jump is one push off something solid; after that only gravity has a say.
    const pz = q[s0['playerZ']], vzAt = s0.pyV + 1, off = pz - footing(px, py, (i) => !this.barrelOn[i]); this.airborne = off < 0.06 || Math.abs(v[vzAt]) < 0.03 ? 0 : this.airborne + 1;
    if (input.jump) this.jumpAt = this.time; if (this.time - this.jumpAt < 0.14 && this.airborne < 4 && v[vzAt] < 1) { v[vzAt] = JUMP; this.jumpAt = -9; this.airborne = 9; }
    { const m = this.pack.model, g = this.me, air = this.airborne > 3; (m.geom_priority as Int32Array)[g] = air ? 3 : 0; (m.geom_condim as Int32Array)[g] = air ? 1 : this.grip; } // no scraping down the side of a box you jump at. Frictionless contacts, never a friction of zero: that makes the solver's cone infinitely stiff, and one touch of a zombie in the air threw him at 1500 m/s
    let shove = false; if (input.shove && this.time - this.shoveAt > 0.7) { this.shoveAt = this.time; shove = true; this.shove(input.yaw); }
    this.slots.forEach((s, i) => {
      const z = s.sim, a = this.actors[i];
      if (s.state === PARKED) { this.hold(i); return; }
      a.x = q[z.rootQ]; a.y = q[z.rootQ + 1]; a.vx = v[z.rootV]; a.vy = v[z.rootV + 1];
      if (s.state === DEAD) { this.fight.speed(i); this.slack(s); return; }
      const up = (a.up = z.posture().up); s.since += dt;
      if (up !== s.was && s.since > 0.5) { s.was = up; if (!z.crawler) this.events.push({ type: up ? 'up' : 'down', slot: i }); }
      const wide = open && a.x > HX - 1.5, mind = wide ? this.want : null, aim = wide ? this.plain(a, px, py) : this.routes.toward(this.runs[i] ? 0 : s.route, a.x, a.y, px, py), limp = 0.55 + 0.45 * Math.min(s.limbs[2], s.limbs[3]);
      let tx = aim.x, ty = aim.y; if (mind && aim.far > 2.5) { const c = Math.cos(mind[2 * i]), n = Math.sin(mind[2 * i]), ux = tx - a.x, uy = ty - a.y; tx = a.x + c * ux - n * uy; ty = a.y + n * ux + c * uy; }
      if (aim.far > 1.9) { // make room for the one in front
        if (s.px || s.py) { const n = Math.max(Math.hypot(tx - a.x, ty - a.y), 0.01); tx += s.px * 0.002 * n; ty += s.py * 0.002 * n; }
        for (let k = 0; k < this.slots.length; k++) { const o = this.slots[k]; if (k === i || o.state !== ALIVE) continue; const ox = q[o.sim.rootQ] - a.x, oy = q[o.sim.rootQ + 1] - a.y, r = Math.hypot(ox, oy); if (r < 1.1 && r > 0.01) { const n = Math.max(Math.hypot(tx - a.x, ty - a.y), 0.01), ahead = (ox * (tx - a.x) + oy * (ty - a.y)) / (r * n); if (ahead > 0) { const w = 0.8 * (1.1 - r) * n * ahead; tx -= (ox / r) * w; ty -= (oy / r) * w; } } }
        const n = Math.max(Math.hypot(tx - a.x, ty - a.y), 0.01), far = Math.min(Math.max(aim.far, n), 8.4); tx = a.x + ((tx - a.x) * far) / n; ty = a.y + ((ty - a.y) * far) / n;
      }
      const top = s.traits.ranges.speed![1], want = (s.traits.values.speed + HASTE * (0.85 * top - s.traits.values.speed)) * s.pace;
      const speed = s.urge.next(Math.min(top, want * limp * this.fight.speed(i) * (mind && aim.far > 4 ? mind[2 * i + 1] : 1)), s.traits.values.lurch * (this.runs[i] ? 0 : 1), dt);
      const obs = z.observe(speed, tx, ty, aim.far > 2.2 ? z.groundZ : undefined), action = s.act(obs);
      if (this.runs[i]) { // one that runs: flat out over open ground, back to his own gait for the last arm's length, a fall or a bad leg
        const fit = up && z.out <= 0 && Math.min(s.limbs[2], s.limbs[3]) > 0.55, ux = (tx - a.x) / Math.max(Math.hypot(tx - a.x, ty - a.y), 0.01), uy = (ty - a.y) / Math.max(Math.hypot(tx - a.x, ty - a.y), 0.01), slab = (k: number) => this.height(a.x + k * ux, a.y + k * uy) - hill(a.x + k * ux) > 0.03, open = fit && (!mind || mind[2 * i + 1] > 0.75) && !slab(0) && !slab(0.6) && !slab(1.2) && !slab(1.8) ? Math.min(1, Math.max(0, (aim.far - 1.1) / 0.9)) : 0; // no running over slabs
        this.quicken(s, up && z.out <= 0); this.share[i] = Math.min(open, this.share[i] + 0.06); if (this.share[i] > 0.01) this.sprints[i]!.run(z, obs, action, this.share[i], this.sprints[i]!.top * s.keen);
      }
      z.setAction(z.stir(this.attention.modulate(i, this.fight.modulate(i, action)), this.r));
      if (pz - z.groundZ > 0.55 && aim.far < 2.2 && z.out <= 0 && this.time > (this.biteAt.get(i) ?? 0)) { // you are standing on something: a hand that gets to your boots still hurts
        const onCar = boxes.some((b) => b.kind === 'car' && Math.abs(px - b.x) < b.w / 2 + 0.2 && Math.abs(py - b.y) < b.d / 2 + 0.2), x = this.pack.data.xipos as Float64Array; for (const b of s.hands) if (Math.hypot(x[3 * b] - px, x[3 * b + 1] - py) < (onCar ? 1.2 : 0.86) && x[3 * b + 2] > pz - 0.4) { this.biteAt.set(i, this.time + 1.2); this.events.push({ type: 'strike', slot: i, kind: 'hand', damage: this.safe ? 0 : 7, x: a.x, y: a.y }); break; }
      }
      if (!z.hasLimb[0] && !z.hasLimb[1] && aim.far < 1.25 && up && z.out <= 0 && this.time > (this.biteAt.get(i) ?? 0)) { // no hands to strike with: whatever part of him reaches you counts
        this.biteAt.set(i, this.time + 1.1); this.events.push({ type: 'strike', slot: i, kind: 'mouth', damage: this.safe ? 0 : 9, x: a.x, y: a.y });
      }
      // one that is getting nowhere goes back to a gate (told by the page, which knows what is in view); one that lost a leg bleeds
      if (aim.far < s.best - 0.4 || aim.far < 2.2) { s.best = aim.far; s.stall = 0; } else s.stall += dt; if (this.ticks % 500 === 0) s.best = Math.max(s.best, Math.min(s.best + 1, aim.far));
      if (Math.min(s.limbs[2], s.limbs[3]) <= 0 && s.sim.hasLimb[2]) { s.hp -= 4 * dt * (s.max / 100); if (s.hp <= 0) { this.kill(i); this.events.push({ type: 'hurt', slot: i, zone: 'torso', damage: 0, dead: true, lost: false }); } }
    });
    if (Number.isFinite(q[s0.pxQ] + q[s0.pyQ] + q[s0['playerZ']])) this.safeAt = [q[s0.pxQ], q[s0.pyQ], q[s0['playerZ']]]; const before = d.time; this.sane(); if (this.q0.length !== q.length) { this.q0 = new Float64Array(q.length); this.v0 = new Float64Array(v.length); } this.q0.set(d.qpos as Float64Array); this.v0.set(d.qvel as Float64Array); let threw = false; const unit = 4 / this.subs; // pushes are counted in steps of 5 ms
    const P = this.pack.sims[0].spec.player, speed = Math.hypot(input.vx, input.vy), cap = input.run ? P.run_force_cap : P.walk_force_cap + 90;
    try {
      this.sensors.begin();
      for (let k = 0; k < this.subs; k++) {
        this.sane();
        if (k === this.subs - 1) this.sensors.restore();
        const fx = d.xfrc_applied as Float64Array; // looked up every time: the solver's memory can move when it grows
        for (const p of this.pushes) if (p.left > 0) { const o = 6 * p.body, w = Math.min(p.left, unit) / unit; p.left -= unit; for (let a = 0; a < 3; a++) { fx[o + a] += w * p.f[a]; fx[o + 3 + a] += w * p.m[a]; } }
        this.fight.step(speed > 1e-3 ? input.vx : 0, speed > 1e-3 ? input.vy : 0, cap, shove ? { shove: true } : null);
        (d.xfrc_applied as Float64Array).fill(0); if (this.pushes.length) this.pushes = this.pushes.filter((p) => p.left > 0);
      }
    } catch (e) { threw = true; if (!this.trips) this.note(`step failed at ${this.time.toFixed(2)}: ${this.state()} ${String((e as Error)?.message ?? e).slice(0, 160)}`); if (this.trips > 20) throw e; } finally { this.sensors.restore(); }
    { const v = d.qvel as Float64Array; if (threw || !(Math.hypot(v[s0.pxV], v[s0.pyV], v[s0.pyV + 1]) < 25)) this.mend(threw, before); else this.trips = Math.max(0, this.trips - 0.1); }
    { const q = d.qpos as Float64Array, v = d.qvel as Float64Array; // the safety net: nobody here moves at 20 m/s, not even in a blast
      this.slots.forEach((s, i) => { if (s.state === PARKED) return; const r = s.sim.rootV, far = Math.hypot(v[r], v[r + 1], v[r + 2]); let ok = far < 20; for (let k = r + 3; k < r + s.dof; k++) { if (v[k] > 60) v[k] = 60; else if (v[k] < -60) v[k] = -60; else if (v[k] !== v[k]) ok = false; } if (!ok) { if (s.state === ALIVE) this.lost++; this.leave(i); } });
      if (!Number.isFinite(q[s0.pxQ] + q[s0.pyQ] + v[s0.pxV] + v[s0.pyV])) { q[s0.pxQ] = player.x; q[s0.pyQ] = player.y; q[s0['playerZ']] = footing(player.x, player.y, (i) => !this.barrelOn[i]); v.fill(0, s0.pxV, s0.pxV + 3); }
    }
    const touch = d.sensordata as Float64Array;
    this.slots.forEach((s, i) => { // what the ground felt: footfalls and bodies landing
      if (s.state === PARKED) return; const w = s.sim.totalMass * 9.81, sum = (ids: number[]) => ids.reduce((n, k) => n + touch[k], 0) / w, f = sum(s.feet), t = sum(s.trunk);
      if (Math.hypot(this.actors[i].x - player.x, this.actors[i].y - player.y) > 24) return; // too far to hear
      if (f > 0.35 && s.loads[0] < 0.12) this.events.push({ type: 'step', slot: i, force: f }); if (t > 0.9 && s.loads[1] < 0.3) this.events.push({ type: 'thud', slot: i, force: t });
      s.loads[0] += (f - s.loads[0]) * (f > s.loads[0] ? 1 : 0.35); s.loads[1] += (t - s.loads[1]) * (t > s.loads[1] ? 1 : 0.15);
    });
    void mj; this.ticks++; this.time += dt; const ms = performance.now() - t0; this.cost += (ms - this.cost) * 0.05; if (!this.fixed) this.govern(ms);
  }
  private slack(s: Slot) { s.sim.out = 1e9; (this.pack.model.actuator_forcerange as Float64Array).fill(0, 2 * s.sim.firstMotor, 2 * (s.sim.firstMotor + s.sim.nAct)); }

  player() { const q = this.pack.data.qpos as Float64Array, v = this.pack.data.qvel as Float64Array, s = this.slots[0].sim; return { x: q[s.pxQ], y: q[s.pyQ], z: q[s['playerZ']], vx: v[s.pxV], vy: v[s.pyV] }; }
  frame(): Frame {
    const d = this.pack.data, n = this.slots.length, events = this.events; this.events = [];
    return { gen: this.binding.gen, t: this.time, pos: Float32Array.from((d.xpos as Float64Array).subarray(0, 3 * this.nbody)), rot: Float32Array.from((d.xquat as Float64Array).subarray(0, 4 * this.nbody)), ...this.player(), grips: this.fight.stats().grips,
      state: Uint8Array.from(this.slots, (s) => s.state), health: Float32Array.from(this.slots, (s) => s.hp / s.max), limbs: Float32Array.from({ length: 4 * n }, (_, k) => this.slots[k >> 2].limbs[k & 3]), up: Uint8Array.from(this.actors, (a) => +a.up), events, cost: this.cost, eased: +(this.subs < 4) };
  }
  dispose() { this.fight.dispose(); this.pack.dispose(); }
}

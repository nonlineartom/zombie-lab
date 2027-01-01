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
import { barrels, boxes, footing, gates, lairs, baseOf, heapHeight, levelXml, hill, random, start, type Gate, type Slab } from './level.ts';
import { Routes } from './routes.ts';

/** How far past its own pace each is asked to go, towards the quickest it trained at. */
const HASTE = 0.8;
/** How much faster a runner's muscles shorten, at the same strength: hips at 11 rad/s, as in a person sprinting. He learned to run with this (train/hunt/sprint.zsh). */
const QUICK = 1.7;
/** Push off the ground, m/s: clears 1.25 m. */
const JUMP = 4.95;
export const PARKED = 0, ALIVE = 1, DEAD = 2;
export type Zone = 'head' | 'torso' | 'l_arm' | 'r_arm' | 'l_leg' | 'r_leg';
const LIMB = ['l_arm', 'r_arm', 'l_leg', 'r_leg'] as const;
export interface Shot { slot: number; body: number; p: [number, number, number]; d: [number, number, number]; impulse: number; damage: number }
export interface Input { vx: number; vy: number; run: boolean; shove?: boolean; jump?: boolean; yaw: number }
export type Event =
  | { type: 'hurt'; slot: number; zone: Zone; damage: number; dead: boolean; lost: boolean }
  | { type: 'strike'; slot: number; kind: 'hand' | 'mouth' | 'grip'; damage: number; x: number; y: number }
  | { type: 'step' | 'thud'; slot: number; force: number }
  | { type: 'enter' | 'down' | 'up' | 'leave'; slot: number }
  | { type: 'blast'; x: number; y: number; z: number; barrel: number; damage: number }
  | { type: 'shoved'; slot: number };
export interface Geom { body: number; slot: number; type: number; size: number[]; pos: number[]; quat: number[] }
export interface SlotInfo { id: string; bodies: [string, number][]; mass: number; restPos: number[]; restQuat: number[]; skull: number[] | null }
export interface Binding { gen: number; nbody: number; slots: SlotInfo[]; geoms: Geom[] }
export interface Frame { gen: number; t: number; pos: Float32Array; rot: Float32Array; x: number; y: number; z: number; vx: number; vy: number; grips: number; state: Uint8Array; health: Float32Array; limbs: Float32Array; up: Uint8Array; events: Event[]; cost: number }
interface Push { body: number; f: [number, number, number]; m: [number, number, number]; left: number }
interface Slot {
  id: string; sim: Sim; act: (o: Float32Array) => Float32Array; traits: Traits; keen: number; quick: Float64Array; base: number[]; vigour: number; lean: number; urge: SpeedRequest; route: 0 | 1;
  state: number; hp: number; max: number; limbs: number[]; heads: number[]; pace: number; dead: number; was: boolean;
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
  private land = new Set<number>(); private attention: Attention; private sensors: TouchSchedule; private sprints: (Sprint | undefined)[] = []; private share: Float32Array;
  private slotOf: Int16Array; private pushes: Push[] = []; private events: Event[] = []; private ticks = 0; private r: () => number;
  private barrelGeom: number[]; private barrelOn = barrels.map(() => true); private fuses: { i: number; t: number }[] = []; private shoveAt = -9; private nbody: number; private height: (x: number, y: number) => number;
  private runs: Uint8Array; private actors: Actor[];
  /** Nothing hurts the player, for the title screen. */
  safe = false; cost = 0; lost = 0; private airborne = 0; private me: number; private jumpAt = -9; private biteAt = new Map<number, number>();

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
    this.me = mj.mj_name2id(m, 5, 'player_body');
    this.slotOf = new Int16Array(m.nbody).fill(-1);
    for (let b = 1; b < m.nbody; b++) this.slotOf[b] = sims.findIndex((s) => s.pelvis === sims[0].bodyRoot[b]);
    // bind pose: every body stands at the origin until the first reset
    const xp = Float64Array.from(d.xpos as Float64Array), xq = Float64Array.from(d.xquat as Float64Array), gx = d.geom_xpos as Float64Array;
    const gs = m.geom_size as Float64Array, gp = m.geom_pos as Float64Array, gq = m.geom_quat as Float64Array, gt = m.geom_type as Int32Array, geoms: Geom[] = [];
    for (let g = 0; g < m.ngeom; g++) { const b = sims[0].geomBody[g], s = this.slotOf[b]; if (s >= 0) geoms.push({ body: b, slot: s, type: gt[g], size: [...gs.subarray(3 * g, 3 * g + 3)], pos: [...gp.subarray(3 * g, 3 * g + 3)], quat: [...gq.subarray(4 * g, 4 * g + 4)] }); }
    this.fight = new Interaction(pack); this.fight.reset(seed);
    this.attention = new Attention(sims); this.sensors = new TouchSchedule(pack);
    this.binding = { gen, nbody: m.nbody, geoms, slots: sims.map((s, i) => {
      const bodies = this.names.map((n, b) => [n, b] as [string, number]).filter(([, b]) => this.slotOf[b] === i).map(([n, b]) => [n.slice(0, -s.suffix.length), b] as [string, number]), h = mj.mj_name2id(m, 5, 'head' + s.suffix);
      return { id: cast[i].id, bodies, mass: s.totalMass, restPos: bodies.flatMap(([, b]) => [...xp.subarray(3 * b, 3 * b + 3)]), restQuat: bodies.flatMap(([, b]) => [...xq.subarray(4 * b, 4 * b + 4)]), skull: h < 0 ? null : [gx[3 * h], gx[3 * h + 1], gx[3 * h + 2], gs[3 * h]] };
    }) };
    const n = sims.length, wall = (x: number, y: number) => { const b = boxes.find((b) => Math.abs(x - b.x) < b.w / 2 && Math.abs(y - b.y) < b.d / 2); return b ? baseOf(b) + b.h : Math.max(hill(x), this.height(x, y)); };
    sims.forEach((sim, i) => {
      const { id, policy } = cast[i], t = new Traits(policy.bundle, new URLSearchParams(), a.manifest.characters), rough = !!policy.bundle.terrain; t.fit(sim, id); if (cast.findIndex((c) => c.id === id) !== i) varyIndividual(t, seed, i); // the second nurse is not the first: her own pace and her own weak side
      sim.ground = (x, y) => { const h = wall(x, y); return this.runs?.[i] ? h - hill(x) + hill((d.qpos as Float64Array)[sim.rootQ]) : h; }; // a runner learned hills as a tilt, not as ground that rises ahead; heights are taken from the ground under it; those that trained on broken ground also feel it ahead
      const at = (re: RegExp) => sim.touchNames.flatMap((s, k) => (re.test(s) ? [sim.firstTouch + k] : [])), hp = TOUGH[id] ?? 100;
      this.slots.push({ id, sim, act: ((e) => (o: Float32Array) => e.act(o))(createFastPolicy(policy)), traits: t, keen: 0.82 + 0.2 * this.r(), quick: Float64Array.from(sim['wmax']), base: LIMB.map((k) => t.values[k]), vigour: t.values.vigour, lean: t.values.lean, urge: new SpeedRequest(this.r), route: rough ? 1 : 0, state: PARKED, hp, max: hp, limbs: [1, 1, 1, 1], heads: this.names.filter((s, b) => this.slotOf[b] === i && /^head/.test(s)).map(() => 1), pace: 1, dead: 0, was: true, hands: this.names.flatMap((m, b) => (this.slotOf[b] === i && /^[lr]_(hand|forearm)/.test(m) ? [b] : [])), feet: at(/heel|toe|foot/), trunk: at(/chest|pelvis|head/), loads: [0, 0], best: 99, stall: 0, dof: sim.nAct + 6, since: 0 });
    });
    this.runs = new Uint8Array(n); this.share = new Float32Array(n); this.sprints = cast.map((c) => a.sprints?.find((k) => k.fits(c.id, c.policy.bundle)));
    this.actors = this.slots.map((s) => ({ id: s.id, x: 0, y: 0, vx: 0, vy: 0, up: true, crawler: s.sim.crawler, touching: false, supported: false }));
    pack.reset(at.x, at.y, sims.map((_, i) => ({ x: 60 + 5 * i, y: 60, yaw: 0, z: 20 })), footing(at.x, at.y, (i) => gone.includes(i))); // he may be standing on something when a wave starts
    this.slots.forEach((_, i) => this.hold(i));
    this.fight.onImpact = (h) => { if (h.kind === 'hand' || h.kind === 'mouth' || h.kind === 'grip') this.events.push({ type: 'strike', slot: h.i, kind: h.kind, damage: this.safe ? 0 : h.damage, x: h.x, y: h.y }); };
  }

  private remove(i: number) { this.barrelOn[i] = false; (this.pack.model.geom_contype as Int32Array)[this.barrelGeom[i]] = 0; this.routes.burst(i); }

  /** One waiting its turn hangs far away, out of every contact. */
  private hold(i: number) {
    const { sim: s, dof } = this.slots[i], d = this.pack.data, q = d.qpos as Float64Array;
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
    barrels.forEach((b, i) => { if (this.barrelOn[i] && i !== barrel && Math.hypot(b.x - x, b.y - y) < 3.4) this.burst(i, 0.16 + 0.1 * this.r()); });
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
    const t0 = performance.now(), { data: d, mj } = this.pack, q = d.qpos as Float64Array, v = d.qvel as Float64Array, s0 = this.slots[0].sim, dt = 0.02, px = q[s0.pxQ], py = q[s0.pyQ], player = { x: px, y: py, vx: v[s0.pxV], vy: v[s0.pyV] };
    for (const f of this.fuses.splice(0)) { if (f.t > this.time) this.fuses.push(f); else { const b = barrels[f.i]; this.remove(f.i); this.blast(b.x, b.y, hill(b.x) + 0.4, f.i); } }
    if (this.ticks % 10 === 0) this.routes.update(((this.ticks / 10) % 2) as 0 | 1, px, py, this.slots.filter((s, i) => s.state === DEAD || (s.state === ALIVE && !this.actors[i].up && !s.sim.crawler)).map((s) => ({ x: q[s.sim.rootQ], y: q[s.sim.rootQ + 1] })));
    if (this.ticks === 0) this.routes.update(1, px, py, []);
    // A jump is one push off something solid; after that only gravity has a say.
    const pz = q[s0['playerZ']], vzAt = s0.pyV + 1, off = pz - footing(px, py, (i) => !this.barrelOn[i]); this.airborne = off < 0.06 || Math.abs(v[vzAt]) < 0.03 ? 0 : this.airborne + 1;
    if (input.jump) this.jumpAt = this.time; if (this.time - this.jumpAt < 0.14 && this.airborne < 4 && v[vzAt] < 1) { v[vzAt] = JUMP; this.jumpAt = -9; this.airborne = 9; }
    { const m = this.pack.model, g = this.me, air = this.airborne > 3; (m.geom_priority as Int32Array)[g] = air ? 3 : 0; (m.geom_friction as Float64Array)[3 * g] = air ? 0 : 0.6; } // no scraping down the side of a box you jump at
    let shove = false; if (input.shove && this.time - this.shoveAt > 0.7) { this.shoveAt = this.time; shove = true; this.shove(input.yaw); }
    this.slots.forEach((s, i) => {
      const z = s.sim, a = this.actors[i];
      if (s.state === PARKED) { this.hold(i); return; }
      a.x = q[z.rootQ]; a.y = q[z.rootQ + 1]; a.vx = v[z.rootV]; a.vy = v[z.rootV + 1];
      if (s.state === DEAD) { this.fight.speed(i); this.slack(s); return; }
      const up = (a.up = z.posture().up); s.since += dt;
      if (up !== s.was && s.since > 0.5) { s.was = up; if (!z.crawler) this.events.push({ type: up ? 'up' : 'down', slot: i }); }
      const aim = this.routes.toward(this.runs[i] ? 0 : s.route, a.x, a.y, px, py), limp = 0.55 + 0.45 * Math.min(s.limbs[2], s.limbs[3]);
      let tx = aim.x, ty = aim.y;
      if (aim.far > 1.9) { // make room for the one in front
        for (let k = 0; k < this.slots.length; k++) { const o = this.slots[k]; if (k === i || o.state !== ALIVE) continue; const ox = q[o.sim.rootQ] - a.x, oy = q[o.sim.rootQ + 1] - a.y, r = Math.hypot(ox, oy); if (r < 1.1 && r > 0.01) { const n = Math.max(Math.hypot(tx - a.x, ty - a.y), 0.01), ahead = (ox * (tx - a.x) + oy * (ty - a.y)) / (r * n); if (ahead > 0) { const w = 0.8 * (1.1 - r) * n * ahead; tx -= (ox / r) * w; ty -= (oy / r) * w; } } }
        const n = Math.max(Math.hypot(tx - a.x, ty - a.y), 0.01), far = Math.min(Math.max(aim.far, n), 8.4); tx = a.x + ((tx - a.x) * far) / n; ty = a.y + ((ty - a.y) * far) / n;
      }
      const top = s.traits.ranges.speed![1], want = (s.traits.values.speed + HASTE * (0.85 * top - s.traits.values.speed)) * s.pace;
      const speed = s.urge.next(Math.min(top, want * limp * this.fight.speed(i)), s.traits.values.lurch * (this.runs[i] ? 0 : 1), dt);
      const obs = z.observe(speed, tx, ty, aim.far > 2.2 ? z.groundZ : undefined), action = s.act(obs);
      if (this.runs[i]) { // one that runs: flat out over open ground, back to his own gait for the last arm's length, a fall or a bad leg
        const fit = up && z.out <= 0 && Math.min(s.limbs[2], s.limbs[3]) > 0.55, ux = (tx - a.x) / Math.max(Math.hypot(tx - a.x, ty - a.y), 0.01), uy = (ty - a.y) / Math.max(Math.hypot(tx - a.x, ty - a.y), 0.01), slab = (k: number) => this.height(a.x + k * ux, a.y + k * uy) - hill(a.x + k * ux) > 0.03, open = fit && !slab(0) && !slab(0.6) && !slab(1.2) && !slab(1.8) ? Math.min(1, Math.max(0, (aim.far - 1.1) / 0.9)) : 0; // no running over slabs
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
    const P = this.pack.sims[0].spec.player, speed = Math.hypot(input.vx, input.vy), cap = input.run ? P.run_force_cap : P.walk_force_cap + 90;
    try {
      this.sensors.begin();
      for (let k = 0; k < 4; k++) {
        if (k === 3) this.sensors.restore();
        const fx = d.xfrc_applied as Float64Array; // looked up every time: the solver's memory can move when it grows
        for (const p of this.pushes) if (p.left-- > 0) { const o = 6 * p.body; for (let a = 0; a < 3; a++) { fx[o + a] += p.f[a]; fx[o + 3 + a] += p.m[a]; } }
        this.fight.step(speed > 1e-3 ? input.vx : 0, speed > 1e-3 ? input.vy : 0, cap, shove ? { shove: true } : null);
        (d.xfrc_applied as Float64Array).fill(0); if (this.pushes.length) this.pushes = this.pushes.filter((p) => p.left > 0);
      }
    } finally { this.sensors.restore(); }
    { const q = d.qpos as Float64Array, v = d.qvel as Float64Array; // the safety net: nobody here moves at 20 m/s, not even in a blast
      this.slots.forEach((s, i) => { if (s.state === PARKED) return; const r = s.sim.rootV, far = Math.hypot(v[r], v[r + 1], v[r + 2]); if (!(far < 20)) { this.lost++; this.leave(i); } });
      if (!Number.isFinite(q[s0.pxQ] + q[s0.pyQ] + v[s0.pxV] + v[s0.pyV])) { q[s0.pxQ] = player.x; q[s0.pyQ] = player.y; q[s0['playerZ']] = footing(player.x, player.y, (i) => !this.barrelOn[i]); v.fill(0, s0.pxV, s0.pxV + 3); }
    }
    const touch = d.sensordata as Float64Array;
    this.slots.forEach((s, i) => { // what the ground felt: footfalls and bodies landing
      if (s.state === PARKED) return; const w = s.sim.totalMass * 9.81, sum = (ids: number[]) => ids.reduce((n, k) => n + touch[k], 0) / w, f = sum(s.feet), t = sum(s.trunk);
      if (f > 0.35 && s.loads[0] < 0.12) this.events.push({ type: 'step', slot: i, force: f }); if (t > 0.9 && s.loads[1] < 0.3) this.events.push({ type: 'thud', slot: i, force: t });
      s.loads[0] += (f - s.loads[0]) * (f > s.loads[0] ? 1 : 0.35); s.loads[1] += (t - s.loads[1]) * (t > s.loads[1] ? 1 : 0.15);
    });
    void mj; this.ticks++; this.time += dt; this.cost += (performance.now() - t0 - this.cost) * 0.05;
  }
  private slack(s: Slot) { s.sim.out = 1e9; (this.pack.model.actuator_forcerange as Float64Array).fill(0, 2 * s.sim.firstMotor, 2 * (s.sim.firstMotor + s.sim.nAct)); }

  player() { const q = this.pack.data.qpos as Float64Array, v = this.pack.data.qvel as Float64Array, s = this.slots[0].sim; return { x: q[s.pxQ], y: q[s.pyQ], z: q[s['playerZ']], vx: v[s.pxV], vy: v[s.pyV] }; }
  frame(): Frame {
    const d = this.pack.data, n = this.slots.length, events = this.events; this.events = [];
    return { gen: this.binding.gen, t: this.time, pos: Float32Array.from((d.xpos as Float64Array).subarray(0, 3 * this.nbody)), rot: Float32Array.from((d.xquat as Float64Array).subarray(0, 4 * this.nbody)), ...this.player(), grips: this.fight.stats().grips,
      state: Uint8Array.from(this.slots, (s) => s.state), health: Float32Array.from(this.slots, (s) => s.hp / s.max), limbs: Float32Array.from({ length: 4 * n }, (_, k) => this.slots[k >> 2].limbs[k & 3]), up: Uint8Array.from(this.actors, (a) => +a.up), events, cost: this.cost };
  }
  dispose() { this.fight.dispose(); this.pack.dispose(); }
}

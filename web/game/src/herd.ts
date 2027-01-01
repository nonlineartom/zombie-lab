// The physics, on as many cores as the horde needs. Company 0 owns the yard and the player; the others follow where he is, take the same
// shots and blasts, and feel each other through a soft push. All step together, and a step is drawn when everyone has finished it.
import type { Boot, Build, FromWorker, Play, ToWorker } from './worker.ts';
import type { Walk } from './walks.ts';
import type { Arrival, Binding, Event, Frame, Input, Shot } from './world.ts';
import { ALIVE } from './world.ts';
import type { Wave } from './waves.ts';

export type LiveFrame = Frame & { left: number };
interface Part { bind: Binding; slot: number; body: number }
interface Ticket { gen: number; got: (LiveFrame[] | null)[]; need: number }
export class Herd {
  private crew: Worker[] = []; private boots: Promise<void>[] = []; private tickets: Ticket[] = []; private parts: Part[] = []; private size = 1; private boot: Boot; private waiting: { got: (Binding | null)[]; ok: (b: Binding) => void; no: (e: Error) => void } | null = null; private told: ((i: Binding['slots']) => void) | null = null; private spots: Float32Array | null = null; private last: LiveFrame | null = null; gen = 0;
  onframes: (f: LiveFrame[]) => void = () => {}; onerror: (m: string) => void = () => {};
  constructor(boot: Boot) { this.boot = boot; void this.muster(1); }
  /** Between two worlds: nothing to ask of either. */
  get building() { return !!this.waiting; }
  get asked() { return this.tickets.length; } get companies() { return this.size; }
  /** Slots after the solver's own, for the far crowd, and where those stand: they are in the way of the real ones. */
  extra = 0; also: () => Float32Array = () => new Float32Array(0); private tapes = new Map<string, Walk>(); private taping: Promise<void> = Promise.resolve();
  get parts0() { return this.parts.map((p) => p.slot); }
  /** One recorded walk of each, done once, on a worker of its own. */
  walks(ids: string[]): Promise<Map<string, Walk>> {
    return (this.taping = this.taping.catch(() => {}).then(() => { const lack = ids.filter((id) => !this.tapes.has(id)); if (!lack.length) return; return new Promise<void>((ok, no) => { const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), end = (e?: Error) => { w.terminate(); if (e) no(e); else ok(); }; w.onerror = (e) => end(Error(`The far crowd could not learn its steps: ${e.message}`)); w.onmessage = ({ data }: { data: FromWorker }) => { if ('walks' in data) { for (const k of data.walks) this.tapes.set(k.id, k); end(); } else if ('error' in data) end(Error(data.error)); }; w.postMessage({ boot: this.boot } satisfies ToWorker); w.postMessage({ rehearse: lack } satisfies ToWorker); }); })).then(() => this.tapes);
  }
  /** Slots of company 0: those are drawn and wounded one by one. */
  get own() { return this.parts[1]?.slot ?? Infinity; }
  muster(n: number, each: (k: number) => void = () => {}) {
    while (this.crew.length < n) {
      const k = this.crew.length, w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); this.crew.push(w);
      this.boots.push(new Promise<void>((ok, no) => { w.onerror = (e) => { no(Error(`The physics could not start: ${e.message}`)); this.onerror(`The physics could not start: ${e.message}`); }; w.onmessage = ({ data }: { data: FromWorker }) => { if ('ready' in data) { ok(); each(k); } else this.hear(k, data); }; }));
      w.postMessage({ boot: this.boot } satisfies ToWorker);
    }
    return Promise.all(this.boots.slice(0, n)).then(() => {});
  }
  /** Let go of cores a smaller horde does not need. */
  private dismiss(n: number) { for (const w of this.crew.splice(n)) w.terminate(); this.boots.length = Math.min(this.boots.length, n); }
  ahead(ids: string[]) { this.crew[0].postMessage({ fetch: ids } satisfies ToWorker); }
  measures(ids: string[]) { return new Promise<Binding['slots']>((ok) => { this.told = ok; this.crew[0].postMessage({ info: ids } satisfies ToWorker); }); }
  async build(waves: Wave[], b: Omit<Build, 'gen' | 'wave'>, each: (k: number) => void = () => {}): Promise<Binding> {
    await this.muster(waves.length, each); const gen = ++this.gen;
    const done = new Promise<Binding>((ok, no) => { this.waiting = { got: waves.map(() => null), ok, no }; });
    waves.forEach((wave, k) => this.crew[k].postMessage({ build: { ...b, gen, wave, open: waves.length > 1 || b.open, seed: b.seed + 977 * k } } satisfies ToWorker));
    const all = await done; this.dismiss(waves.length); return all;
  }
  play(p: { steps: number; input: Input; shots: Shot[]; blasts: Play['blasts']; barrels: number[]; safe: boolean; skip?: number; adopt?: Arrival[]; drop?: number[]; want?: Float32Array }) {
    const spots = this.spots && this.size > 1 ? this.crowd(this.spots) : null;
    this.tickets.push({ gen: this.gen, got: Array.from({ length: this.size }, () => null), need: this.size });
    for (let k = 0; k < this.size; k++) {
      const part = this.parts[k], next = this.parts[k + 1], shots = this.size === 1 ? p.shots : p.shots.filter((s) => s.slot >= part.slot && (!next || s.slot < next.slot)).map((s) => ({ ...s, slot: s.slot - part.slot, body: s.body - part.body })), l = this.last, mine = (s: number) => s >= part.slot && (!next || s < next.slot), end = part.slot + part.bind.slots.length;
      const input: Input = k && l ? { ...p.input, jump: false, me: { x: l.x, y: l.y, z: l.z, vx: l.vx, vy: l.vy } } : p.input;
      this.crew[k].postMessage({ play: { ...p, gen: this.gen, input, shots, adopt: p.adopt?.filter((a) => mine(a.slot)).map((a) => ({ ...a, slot: a.slot - part.slot })), drop: p.drop?.filter(mine).map((i) => i - part.slot), want: p.want?.slice(2 * part.slot, 2 * end), ...(spots ? { others: spots, mine: [part.slot, end] as [number, number] } : {}) } } satisfies ToWorker);
    }
  }
  private hear(k: number, m: FromWorker) {
    if ('note' in m) { console.warn(`company ${k}: ${m.note}`); return; }
    if ('error' in m) { if (m.trace) console.error(`company ${k}: ${m.trace}`); if (this.waiting) { const w = this.waiting; this.waiting = null; w.no(Error(m.error)); } else this.onerror(m.error); }
    else if ('info' in m) { this.told?.(m.info); this.told = null; }
    else if ('binding' in m) { const w = this.waiting; if (!w || m.binding.gen !== this.gen) return; w.got[k] = m.binding; if (w.got.every(Boolean)) { this.waiting = null; w.ok(this.join(w.got as Binding[])); } }
    else if ('frames' in m) {
      const t = this.tickets.find((t) => k < t.got.length && !t.got[k]); if (!t) return; t.got[k] = m.frames; if (--t.need) return;
      while (this.tickets.length && !this.tickets[0].need) { const d = this.tickets.shift()!; if (d.gen !== this.gen || this.waiting) continue; const n = Math.min(...d.got.map((g) => g!.length)), out: LiveFrame[] = []; for (let i = 0; i < n; i++) out.push(this.merge(d.got.map((g) => g![i]))); if (out.length) { this.note(out[out.length - 1]); this.onframes(out); } }
    }
  }
  private join(b: Binding[]): Binding {
    let slot = 0, body = 0; this.parts = b.map((bind) => { const p = { bind, slot, body }; slot += bind.slots.length; body += bind.nbody; return p; }); this.size = b.length; this.last = null; this.spots = null; this.extra = 0; if (b.length === 1) return b[0];
    return { gen: this.gen, nbody: body, slots: this.parts.flatMap((p) => p.bind.slots.map((s) => ({ ...s, bodies: s.bodies.map(([n, i]) => [n, i + p.body] as [string, number]) }))), geoms: this.parts.flatMap((p) => p.bind.geoms.map((g) => ({ ...g, slot: g.slot + p.slot, body: g.body + p.body }))) };
  }
  private merge(f: LiveFrame[]): LiveFrame {
    const a = f[0]; if (f.length === 1) return a; const end = this.parts[this.parts.length - 1], nb = end.body + end.bind.nbody, ns = end.slot + end.bind.slots.length + this.extra, events: Event[] = [];
    const o: LiveFrame = { ...a, pos: new Float32Array(3 * nb), rot: new Float32Array(4 * nb), state: new Uint8Array(ns), health: new Float32Array(ns), limbs: new Float32Array(4 * ns), up: new Uint8Array(ns), events, left: 0, grips: 0, cost: 0, eased: 0 };
    f.forEach((g, k) => { const p = this.parts[k]; o.pos.set(g.pos, 3 * p.body); o.rot.set(g.rot, 4 * p.body); o.state.set(g.state, p.slot); o.health.set(g.health, p.slot); o.limbs.set(g.limbs, 4 * p.slot); o.up.set(g.up, p.slot); o.left += g.left; o.grips += g.grips; o.eased += g.eased; o.cost = Math.max(o.cost, g.cost); for (const e of g.events) { if ('slot' in e) events.push({ ...e, slot: e.slot + p.slot }); else if (!k) events.push(e); } });
    return o;
  }
  private crowd(s: Float32Array) { const a = this.also(); if (!a.length) return s; const o = new Float32Array(s.length + a.length); o.set(s); o.set(a, s.length); return o; }
  private note(f: LiveFrame) {
    this.last = f; if (this.size < 2) return; const end = this.parts[this.parts.length - 1], n = end.slot + end.bind.slots.length, s = (this.spots = new Float32Array(2 * n));
    for (const p of this.parts) p.bind.slots.forEach((b, i) => { const k = p.slot + i, j = 3 * (b.bodies[0][1] + p.body); if (f.state[k] === ALIVE) { s[2 * k] = f.pos[j]; s[2 * k + 1] = f.pos[j + 1]; } else s[2 * k] = s[2 * k + 1] = NaN; });
  }
}

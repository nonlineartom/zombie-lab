// Who comes, when, and through which gate. Shared by the worker, the page and the tests.
import { heap, heapHeight, hill, insideBox, random } from './level.ts';
import { ALIVE, DEAD, PARKED, type Input, type World } from './world.ts';
import { FAR_GATES, gates, lairs } from './level.ts';

/** Not at home on broken ground, or too slow for the whole field: they come in by the flanks when those are open. */
const FLANK = new Set(['office_worker', 'hoodie_premium', 'nurse', 'farmer', 'hoodie_teen', 'one_arm', 'mutant_arm', 'lanky_stalker', 'builder', 'bloated_giant', 'knuckle_brute', 'ball']);
const CRAWL = new Set(['legless', 'half_crawler', 'one_leg']);
/** New faces per wave. Everyone has been met by the eighth. */
const INTRO: string[][] = [
  ['bride', 'riot_officer', 'chef', 'runner', 'stilt_legs', 'nurse'],
  ['old_woman', 'scythe_arm', 'legless'],
  ['armless', 'hoodie_teen'],
  ['two_heads', 'one_arm', 'office_worker'],
  ['bloated_giant', 'tiny_husk', 'hoodie_premium'],
  ['big_head', 'farmer', 'mutant_arm', 'half_crawler'],
  ['lanky_stalker', 'builder', 'one_leg'],
  ['knuckle_brute', 'ball'],
];
export const MET_ALL = INTRO.length;
export interface Wave { n: number; lineup: string[]; fresh: string[]; total: number; cap: number; pace: number; runs: number }
/** `seats`: how many the machine can carry at once. */
export function wave(n: number, seats: number, seed: number): Wave {
  const r = random(seed + 977 * n), fresh = INTRO[n - 1] ?? [], known = INTRO.slice(0, Math.min(n - 1, INTRO.length)).flat().sort(() => r() - 0.5);
  const size = Math.min(seats, 4 + 2 * n), lineup = [...fresh, ...known].slice(0, size), heavy = (id: string) => id === 'bloated_giant' || id === 'knuckle_brute';
  if (n > INTRO.length && !lineup.some(heavy)) lineup[0] = r() < 0.5 ? 'bloated_giant' : 'knuckle_brute';
  return { n, lineup, fresh, total: size + Math.round(size * Math.min(0.1 * (n - 1), 0.8)), cap: size, pace: Math.min(1 + 0.07 * (n - 1), 1.6), runs: Math.min(0.25 + 0.08 * (n - 1), 0.8) };
}

export class Director {
  private queue: number[] = []; private next = 0.6; private r: () => number; private w: World; private plan: Wave; private tries = 0; private lost = 0; private seenAlive: number[] = [];
  constructor(w: World, plan: Wave, seed: number, field: number | null = null) {
    this.w = w; this.plan = plan; this.r = random(seed ^ 0x2f6b);
    const n = plan.lineup.length, again = plan.lineup.map((id, i) => ({ id, i })).filter(({ id }) => id !== 'bloated_giant' && id !== 'knuckle_brute').map(({ i }) => i);
    this.queue = plan.lineup.map((_, i) => i).sort((a, b) => Number(CRAWL.has(plan.lineup[b])) - Number(CRAWL.has(plan.lineup[a])) || this.r() - 0.5);
    for (let k = n; k < plan.total; k++) this.queue.push(again[Math.floor(this.r() * again.length)]);
    this.queue.length = Math.max(plan.total, n); if (field !== null) this.muster(field);
  }
  /** The wave as the lights come back on: standing about in the far half of the field, well away from the player. */
  private muster(ground: number) {
    const { w } = this, p = w.player(), high = heapHeight(heap(ground));
    for (const i of this.queue.slice(0, this.plan.lineup.length)) {
      if (CRAWL.has(this.plan.lineup[i])) continue;
      for (let k = 0; k < 40; k++) {
        const near = FLANK.has(this.plan.lineup[i]), x = near ? 4 + 9 * this.r() : 6.5 + 10 * this.r(), y = (this.r() * 2 - 1) * 9.6;
        if (Math.hypot(x - p.x, y - p.y) < 11 || insideBox(x, y, 0.7) || high(x, y) > hill(x) + 0.09) continue;
        if (w.enter(i, { x, y, yaw: Math.atan2(p.y - y, p.x - x) + (this.r() - 0.5) * 1.6, name: 'field' }, this.plan.pace * (0.9 + 0.25 * this.r()), this.r() < this.plan.runs)) { this.queue.splice(this.queue.indexOf(i), 1); break; }
      }
    }
  }
  get left() { return this.queue.length + this.w.alive; }
  step(dt: number, input: Input) {
    const { w } = this, p = w.player();
    if (w.lost > this.lost) { this.lost = w.lost; for (const i of this.seenAlive) if (w.slots[i].state === PARKED && !this.queue.includes(i)) this.queue.push(i); }
    this.seenAlive = w.slots.map((s, i) => (s.state === ALIVE ? i : -1)).filter((i) => i >= 0);
    for (const [i, s] of w.slots.entries()) {
      if (s.state === DEAD && w.time - s.dead > 5.5) w.leave(i); // the page has faded it by now; an unseen body must not block a way in
      if (s.state !== ALIVE) continue;
      const [x, y] = s.sim.pelvisPos(), far = Math.hypot(x - p.x, y - p.y);
      if (s.stall > 20 && far > 6 && !this.seen([x, y], p, input.yaw)) { w.leave(i); this.queue.unshift(i); } // stuck behind something, out of sight: let it try another gate
      else if (s.stall > 45 && far > 2.5 && !this.seen([x, y], p, input.yaw)) { w.leave(i); this.queue.unshift(i); }
    }
    if ((this.next -= dt) > 0 || !this.queue.length || w.alive >= this.plan.cap) return;
    const k = this.queue.findIndex((i) => w.slots[i].state === PARKED); if (k < 0) return;
    const i = this.queue[k], id = this.plan.lineup[i], crawl = CRAWL.has(id), spots = crawl ? lairs.map((g, j) => ({ g, j: j + gates.length })) : gates.map((g, j) => ({ g, j })).filter((s) => (s.j >= FAR_GATES) === (FLANK.has(id) || (this.plan.n > 1 && this.queue.length <= this.plan.total - this.plan.lineup.length)));
    const all = spots.map((s) => ({ ...s, far: Math.hypot(s.g.x - p.x, s.g.y - p.y) })).filter((s) => s.far > 5), fit = all.filter((s) => (crawl ? s.far < 14 : s.far > 7)), open = (fit.length ? fit : all).map((s) => ({ ...s, worth: s.far * (crawl ? 1 : 0.35) + 9 * this.r() + (crawl && this.seen([s.g.x, s.g.y], p, input.yaw) ? 30 : 0) })).sort((a, b) => a.worth - b.worth);
    const spot = open[this.tries % Math.max(open.length, 1)]; if (!spot) { this.next = 0.3; return; }
    if (w.enter(i, spot.j, this.plan.pace * (0.9 + 0.25 * this.r()), this.r() < this.plan.runs)) { this.queue.splice(k, 1); this.tries = 0; this.next = 0.45; } else { this.tries++; this.next = 0.15; }
  }
  private seen(at: ArrayLike<number>, p: { x: number; y: number }, yaw: number) { const dx = at[0] - p.x, dy = at[1] - p.y, r = Math.hypot(dx, dy); return r < 1.5 || (dx * Math.cos(yaw) + dy * Math.sin(yaw)) / r > 0.55; }
}

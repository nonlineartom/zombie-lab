// Who comes, when, and through which gate. Shared by the worker, the page and the tests.
import { heap, heapHeight, hill, HX, insideBox, random, type Gate } from './level.ts';
import { ALIVE, DEAD, PARKED, type Input, type World } from './world.ts';
import { FAR_GATES, gates, lairs, open } from './level.ts';

/** Not at home on broken ground, or too slow for the whole field: they come in by the flanks when those are open. */
const FLANK = new Set(['office_worker', 'hoodie_premium', 'nurse', 'farmer', 'hoodie_teen', 'one_arm', 'mutant_arm', 'lanky_stalker', 'builder', 'bloated_giant', 'knuckle_brute', 'ball']);
const CRAWL = new Set(['legless', 'half_crawler', 'one_leg']);
/** New faces per wave. Everyone has been met by the eighth. */
const INTRO: string[][] = [
  ['bride', 'riot_officer', 'chef', 'runner', 'stilt_legs', 'nurse', 'two_heads', 'old_woman'],
  ['scythe_arm', 'office_worker', 'legless', 'hoodie_teen', 'armless', 'one_arm'],
  ['tiny_husk', 'hoodie_premium', 'bloated_giant', 'big_head', 'farmer', 'mutant_arm'],
  ['lanky_stalker', 'builder', 'knuckle_brute', 'ball', 'half_crawler', 'one_leg'],
];
export const MET_ALL = INTRO.length;
/** How many of one kind there may be at once, where that is not simply as many as it takes. */
const FEW: Record<string, number> = { bloated_giant: 2, knuckle_brute: 2, ball: 2, legless: 3, half_crawler: 2, one_leg: 2 };
export interface Wave { n: number; lineup: string[]; fresh: string[]; total: number; cap: number; pace: number; runs: number; /** A company on the plain: where each of them stands. */ places?: Gate[]; /** Those without real bodies yet. */ far?: Far }
/** `seats`: how many the machine can carry at once. `kinds`: how many different ones it has the memory for. */
export function wave(n: number, seats: number, seed: number, kinds = 26): Wave {
  const r = random(seed + 977 * n), mixed = (a: string[]) => a.map((id) => [r(), id] as const).sort((p, q) => p[0] - q[0]).map(([, id]) => id), fresh = INTRO[n - 1] ?? [], known = mixed(INTRO.slice(0, Math.min(n - 1, INTRO.length)).flat());
  const size = Math.min(seats, 8 + 16 * n), cast = [...fresh, ...known].slice(0, Math.min(kinds, size)), lineup = [...cast], count = new Map(cast.map((id) => [id, 1]));
  while (lineup.length < size) { const was = lineup.length; for (const id of mixed(cast)) { const c = count.get(id)!; if (lineup.length < size && c < (FEW[id] ?? 99)) { lineup.push(id); count.set(id, c + 1); } } if (lineup.length === was) break; }
  return { n, lineup, fresh, total: lineup.length + Math.round(lineup.length * Math.min(0.1 * (n - 1), 0.6)), cap: size, pace: Math.min(1 + 0.07 * (n - 1), 1.6), runs: Math.min(0.2 + 0.07 * (n - 1), 0.6) };
}

/** Good walkers of ordinary size. The crawlers and the giants stay with the yard's own. */
export const MARCH = ['bride', 'riot_officer', 'chef', 'runner', 'stilt_legs', 'nurse', 'two_heads', 'old_woman', 'scythe_arm', 'office_worker', 'hoodie_teen', 'armless', 'one_arm', 'big_head', 'farmer', 'mutant_arm', 'builder'];
/** The crowd behind those with real bodies (echo.ts). `waiting`: how many more come in at the back as others fall, where the machine cannot even draw them all. */
export interface Far { lineup: string[]; places: Gate[]; waiting: number; runs: number }
/** Groups standing about on the plain with gaps between them, the first ones nearest. `sizes`: how many in each. One in twenty-five stands off on his own. */
export function packs(sizes: number[], r: () => number, wide: number, from = HX + 3): Gate[][] {
  const set: { x: number; y: number; a: number; b: number }[] = [], used = new Map<number, [number, number][]>(), cell = (x: number, y: number) => Math.floor(x) * 4096 + Math.floor(y) + 2048;
  const clear = (x: number, y: number, d: number) => { for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (const [u, v] of used.get(cell(x + i, y + k)) ?? []) if ((u - x) ** 2 + (v - y) ** 2 < d * d) return false; return true; }, take = (x: number, y: number) => { const c = cell(x, y), l = used.get(c); if (l) l.push([x, y]); else used.set(c, [[x, y]]); };
  return sizes.map((n, k) => {
    const long = 0.8 + 0.5 * r(), R = Math.sqrt((n * 1.25) / Math.PI), a = R * long, b = R / long, gap = 0.9 + 1.5 * r(); let at = { x: 1e9, y: 0, a, b }; // as near the front as there is room for, trying a few places across
    for (let t = 0; t < 34; t++) { const y = (r() * 2 - 1) * Math.max(1, wide / 2 - b); for (let x = from + a + 2 * r(); x < at.x; x += 0.8) if (set.every((o) => ((o.x - x) / (o.a + a + gap)) ** 2 + ((o.y - y) / (o.b + b + gap)) ** 2 > 1)) { at = { x, y, a, b }; break; } } set.push(at);
    const face = Math.PI + (r() - 0.5) * 1.1; return Array.from({ length: n }, () => { const lone = r() < 0.04; let x = 0, y = 0; for (let t = 0, d = 0.98; ; t++) { const q = 2 * Math.PI * r(), w = Math.sqrt(r()) * (lone ? 1.7 : 1 + t * 0.004); x = Math.max(from - 0.6, at.x + a * w * Math.cos(q)); y = at.y + b * w * Math.sin(q); if (clear(x, y, d) || t > 900) break; if (t % 120 === 119) d *= 0.95; } take(x, y); return { x, y, yaw: face + (r() - 0.5) * 0.9, name: 'plain', pack: lone ? -1 : k + 1 }; });
  });
}
/** `count` at once, whatever the wave: those the yard holds, and the rest in companies on the plain, one for each core that can be spared. `real`: how many of them get real bodies; `most`: how many are in sight. */
export function horde(n: number, count: number, seats: number, cores: number, seed: number, real = count, most = count): Wave[] {
  real = Math.min(real, count); if (count > real) most = Math.max(most, real + 60); /* there must be somebody behind them for the rest to follow */ const even = Math.round(real / (cores + 1)), first = { ...wave(Math.max(n, 5), Math.min(real, real > seats ? Math.min(Math.max(seats, Math.min(40, even)), Math.max(40, even)) : seats), seed + n), n, runs: Math.min(0.2 + 0.05 * n, 0.5) }; first.total = first.lineup.length; first.fresh = []; const rest = real - first.lineup.length; if (rest <= 0) return [first];
  const r = random(seed + 31 * n), K = Math.max(1, Math.min(Math.max(cores, 1), Math.ceil(rest / 28))), out: Wave[] = [first], more = Math.max(0, Math.min(count, most) - real), wide = Math.min(Math.max(Math.sqrt(rest + more) * 2.1, 24), 112);
  const sizes = Array.from({ length: K }, (_, k) => Math.floor(rest / K) + Number(k < rest % K)); for (let left = more; left > 0; ) { const q = Math.min(left, r() < 0.3 ? 5 + Math.floor(9 * r()) : 18 + Math.floor(75 * r() * r())); sizes.push(q); left -= q; } // a company is a pack: those who touch share a world
  const where = packs(sizes, r, wide); for (let k = 0; k < K; k++) { const m = sizes[k]; out.push({ n, lineup: Array.from({ length: m }, () => MARCH[Math.floor(r() * MARCH.length)]), fresh: [], total: m, cap: m, pace: 1.15, runs: first.runs, places: where[k] }); }
  if (count > real) { const cast = out.slice(1).flatMap((w) => w.lineup); first.far = { runs: first.runs, waiting: count - real - more, lineup: Array.from({ length: more }, () => cast[Math.floor(r() * cast.length)]), places: where.slice(K).flat() }; }
  return out;
}

export class Director {
  private queue: number[] = []; private next = 0.6; private r: () => number; private w: World; private plan: Wave; private tries = 0; private lost = 0; private seenAlive: number[] = [];
  constructor(w: World, plan: Wave, seed: number, field: number | null = null) {
    this.w = w; this.plan = plan; this.r = random(seed ^ 0x2f6b); if (plan.places) { w.enterAll(plan.places, plan.pace, plan.runs); return; }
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
        const near = FLANK.has(this.plan.lineup[i]), x = near ? 3 + 11 * this.r() : 5 + 12.2 * this.r(), y = (this.r() * 2 - 1) * 10;
        if (Math.hypot(x - p.x, y - p.y) < 11 || insideBox(x, y, 0.7) || high(x, y) > hill(x) + 0.09) continue;
        if (w.enter(i, { x, y, yaw: Math.atan2(p.y - y, p.x - x) + (this.r() - 0.5) * 1.6, name: 'field' }, this.plan.pace * (0.9 + 0.25 * this.r()), this.r() < this.plan.runs)) { this.queue.splice(this.queue.indexOf(i), 1); break; }
      }
    }
  }
  get left() { return this.queue.length + this.w.alive; }
  step(dt: number, input: Input) {
    const { w } = this, p = w.player();
    if (this.plan.places || open) { for (const [i, s] of w.slots.entries()) if (s.state === DEAD && w.time - s.dead > 5.5) w.leave(i); if (this.plan.places) return; }
    if (w.lost > this.lost) { this.lost = w.lost; for (const i of this.seenAlive) if (w.slots[i].state === PARKED && !this.queue.includes(i)) this.queue.push(i); }
    this.seenAlive = w.slots.map((s, i) => (s.state === ALIVE ? i : -1)).filter((i) => i >= 0);
    for (const [i, s] of w.slots.entries()) {
      if (s.state === DEAD && w.time - s.dead > 5.5) w.leave(i); // the page has faded it by now; an unseen body must not block a way in
      if (s.state !== ALIVE) continue;
      const [x, y] = s.sim.pelvisPos(), far = Math.hypot(x - p.x, y - p.y);
      if (open) continue; // in a crush this size standing still is no sign of being stuck
      if (s.stall > 20 && far > 6 && !this.seen([x, y], p, input.yaw)) { w.leave(i); this.queue.unshift(i); } // stuck behind something, out of sight: let it try another gate
      else if (s.stall > 45 && far > 2.5 && !this.seen([x, y], p, input.yaw)) { w.leave(i); this.queue.unshift(i); }
    }
    if ((this.next -= dt) > 0 || !this.queue.length || w.alive >= this.plan.cap) return;
    const k = this.queue.findIndex((i) => w.slots[i].state === PARKED); if (k < 0) return;
    const i = this.queue[k], id = this.plan.lineup[i], crawl = CRAWL.has(id), spots = crawl ? lairs.map((g, j) => ({ g, j: j + gates.length })) : gates.map((g, j) => ({ g, j })).filter((s) => !(open && s.j < FAR_GATES)).filter((s) => open || this.tries > 2 || (s.j >= FAR_GATES) === (FLANK.has(id) || (this.plan.n > 1 && this.queue.length <= this.plan.total - this.plan.lineup.length)));
    const all = spots.map((s) => ({ ...s, far: Math.hypot(s.g.x - p.x, s.g.y - p.y) })).filter((s) => s.far > 5), fit = all.filter((s) => (crawl ? s.far < 14 : s.far > 7)), free = (fit.length ? fit : all).map((s) => ({ ...s, worth: s.far * (crawl ? 1 : 0.35) + 9 * this.r() + (crawl && this.seen([s.g.x, s.g.y], p, input.yaw) ? 30 : 0) })).sort((a, b) => a.worth - b.worth);
    const spot = free[this.tries % Math.max(free.length, 1)]; if (!spot) { this.next = 0.3; return; }
    if (w.enter(i, spot.j, this.plan.pace * (0.9 + 0.25 * this.r()), this.r() < this.plan.runs)) { this.queue.splice(k, 1); this.tries = 0; this.next = this.queue.length > 20 ? 0.18 : 0.35; } else { this.tries++; this.next = 0.15; }
  }
  private seen(at: ArrayLike<number>, p: { x: number; y: number }, yaw: number) { const dx = at[0] - p.x, dy = at[1] - p.y, r = Math.hypot(dx, dy); return r < 1.5 || (dx * Math.cos(yaw) + dy * Math.sin(yaw)) / r > 0.55; }
}

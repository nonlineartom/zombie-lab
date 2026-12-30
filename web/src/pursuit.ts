// All positions here are observations. The only outputs to physics are a desired
// velocity for the player and a bearing, range and speed request for each actor.
import { HX, HY, groundZ, obstacles } from './arena.ts';
import { escapeHeading, escapeBlend } from './spawnTrig.ts';

type Point = { x: number; y: number };
type Moving = Point & { vx: number; vy: number };
export type Pursuer = Moving & {
  id: string; up: boolean; crawler: boolean;
  touching: boolean;  // contact with the player
  supported: boolean; // bearing weight on another zombie
};
type Aim = Point & { speed: number };
type Rect = Point & { w: number; d: number };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const heading = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
const along = (a: Point, angle: number, d: number) => ({ x: a.x + d * Math.cos(angle), y: a.y + d * Math.sin(angle) });
const unit = (v: number) => Math.max(0, Math.min(v, 1));
const radius = (a: Pursuer) => a.id === 'bloated_giant' ? 0.55 : 0.32;

// A visibility graph per body width. Corners are clearance points, unrelated
// to any particular start, goal or chase. Every visible approach competes.
class Routes {
  private blocks: Rect[];
  private margin: number;
  private corners: Point[] = [];
  private distance: number[][];

  private width:number; private height:number;
  constructor(blocks: Rect[], margin: number, size?:number) {
    this.width=size??HX;this.height=size??HY;
    this.blocks = blocks;
    this.margin = margin;
    for (const b of blocks) for (const ix of [-1, 1]) for (const iy of [-1, 1]) {
      const p = { x: b.x + ix * (b.w / 2 + margin + 0.15), y: b.y + iy * (b.d / 2 + margin + 0.15) };
      if (this.clear(p, p)) this.corners.push(p);
    }
    const costs = this.distance = this.corners.map(a => this.corners.map(b => this.clear(a, b) ? dist(a, b) : Infinity));
    for (let k = 0; k < costs.length; k++) for (const row of costs) for (let i = 0; i < row.length; i++)
      row[i] = Math.min(row[i], row[k] + costs[k][i]);
  }

  // Segment vs expanded rectangle, testing the X, Y and segment-normal axes.
  clear(a: Point, b: Point) {
    const m = this.margin, dx = b.x - a.x, dy = b.y - a.y;
    if (Math.abs(b.x) > this.width - m || Math.abs(b.y) > this.height - m) return false;
    for (const r of this.blocks) {
      const w = r.w / 2 + m, h = r.d / 2 + m;
      if (Math.abs(a.x + dx / 2 - r.x) >= w + Math.abs(dx) / 2 || Math.abs(a.y + dy / 2 - r.y) >= h + Math.abs(dy) / 2) continue;
      if (Math.abs((a.x - r.x) * dy - (a.y - r.y) * dx) <= w * Math.abs(dy) + h * Math.abs(dx)) return false;
    }
    return true;
  }

  // Conservative room to slide a body sideways in a crowd, including
  // the district fence. A geometrically open line can still be a pinch.
  room(p:Point) {
    let gap=Math.min(this.width-Math.abs(p.x),this.height-Math.abs(p.y));
    for(const r of this.blocks){
      const d=Math.max(Math.abs(p.x-r.x)-r.w*.5,Math.abs(p.y-r.y)-r.d*.5);
      if(d<gap)gap=d;
    }
    return gap;
  }

  // After a shove the pelvis can be inside the planning margin. Project the
  // query onto clear ground. The actual body has to work its own way out.
  free(p: Point) {
    const m = this.margin + 0.005;
    let x = Math.max(m - this.width, Math.min(this.width - m, p.x)), y = Math.max(m - this.height, Math.min(this.height - m, p.y));
    for (const r of this.blocks) {
      const dx = r.w / 2 + m - Math.abs(x - r.x), dy = r.d / 2 + m - Math.abs(y - r.y);
      if (dx <= 0 || dy <= 0) continue;
      if (dx < dy) x += x < r.x ? -dx : dx;
      else y += y < r.y ? -dy : dy;
    }
    return { x, y };
  }

  guide(a: Point, b: Point, previous: number, pack: Pursuer[]) {
    if (this.clear(a, b)) return b;
    const end = this.corners.map(c => this.clear(c, b) ? dist(c, b) : Infinity);
    let best = Infinity, first = b;
    this.corners.forEach((p, i) => {
      const d = dist(p, a);
      if (d < 0.08 || !this.clear(a, p)) return;
      let tail = Infinity;
      for (let j = 0; j < end.length; j++) tail = Math.min(tail, this.distance[i][j] + end[j]);
      // Prefer the way we were already going unless another entrance
      // opens up or a jam at the corner makes that detour worthwhile.
      let cost = d + tail - 0.46 * Math.cos(heading(a, p) - previous);
      for (const z of pack) cost += 0.38 * unit(1 - dist(z, p));
      if (cost < best) { best = cost; first = p; }
    });
    return first;
  }
}

type Trial = Point & {
  context: number; choice: number; bearing: number; time: number;
  reached: boolean; wasTouching: boolean; blockers: string[];
};
type Mind = {
  angle: number; trial?: Trial; lead: number; tendency: number;
  aim: Aim; support?: Trial;
};

// A read-only view of the worker's moving disks. A remote body contributes
// to route choice only. It never supplies physical contact, escape triggers,
// support, tactical rewards, damage, or a correction to the player's pose.
export interface PilotFlow {
  readonly x:Float32Array; readonly y:Float32Array; readonly radius:Float32Array;
  readonly speed:Float32Array; readonly yaw:Float32Array;
}

const directions=40;
const vectors=Array.from({length:directions},(_,k)=>escapeHeading(k));
const forwardX=Float64Array.from(vectors,h=>h[0]);
const forwardY=Float64Array.from(vectors,h=>h[1]);

class Traffic {
  gap=new Float32Array(directions);
  density=new Float32Array(directions);
  private danger=new Float64Array(directions);
  nearest=Infinity;

  // One broad pass per steering decision. Only local disks are projected
  // onto the existing headings. The near term measures the first occupied
  // point in a walking corridor, the long term counts traffic beyond it.
  scan(p:Moving,f:PilotFlow) {
    const {gap,density}=this,{x,y,radius,yaw,speed}=f;
    gap.fill(5);density.fill(0);this.nearest=Infinity;
    for(let i=0;i<x.length;i++){
      const u=x[i]-p.x,v=y[i]-p.y,d2=u*u+v*v;
      if(d2>36)continue;
      const r=radius[i],advance=Math.min(1.45,speed[i])*(.14+Math.min(.35,.028*d2));
      const dx=u+advance*Math.cos(yaw[i])-.12*p.vx,dy=v+advance*Math.sin(yaw[i])-.12*p.vy;
      this.nearest=Math.min(this.nearest,Math.sqrt(d2)-r);
      // Include half a stride of clearance for arm swing around each disk.
      const lane=r+.45,edge=lane+.52;
      for(let k=0;k<directions;k++){
        const along=dx*forwardX[k]+dy*forwardY[k];
        if(along<=0||along>5.4)continue;
        const side=Math.abs(dx*forwardY[k]-dy*forwardX[k]);
        if(side>=edge)continue;
        density[k]+=(1-side/edge)*(1-along/5.4);
        if(side<lane){
          const room=along-Math.sqrt(lane*lane-side*side);
          if(room<gap[k])gap[k]=Math.max(0,room);
        }
      }
    }
    return this.nearest<Infinity;
  }

  // Nearby real bodies can actually pin or hit the player. Resolve their
  // angular cost separately to avoid counting the disk field as contact.
  approach(p:Moving,threats:Point[]){
    const danger=this.danger;
    danger.fill(0);
    for(const z of threats){
      const dx=z.x-p.x,dy=z.y-p.y,d2=dx*dx+dy*dy;
      if(d2>4.84)continue;
      const d=Math.max(.1,Math.sqrt(d2)),cost=2.8*unit((2.2-d)/1.45);
      for(let k=0;k<directions;k++){
        const ahead=(dx*forwardX[k]+dy*forwardY[k])/d;
        danger[k]+=cost*Math.max(0,ahead+.25);
      }
    }
  }

  cost(k:number,pressure:number){
    const room=this.gap[k];
    const traffic=1.5*Math.log1p(this.density[k])+3*unit(1-room/2.5)+3.5*unit(1-room/.72);
    return traffic*(1-.23*pressure)+this.danger[k];
  }
}

export class Pursuit {
  flow?:PilotFlow;
  hunt?:{angle:Float32Array;observation?(i:number):Moving|undefined};
  private traffic?:Traffic;
  private walkers: Routes;
  private giant: Routes;
  private pilot: Routes;
  private minds: Mind[] = [];
  private seed: number;
  private elapsed = 0;
  private course = NaN;
  private escaping = false;
  private trail: Point[] = [];
  private vx = 0;
  private vy = 0;
  // Within-run contextual bandit. Success by one pursuer informs the others.
  private values = Array.from({ length: 4 }, () => [0, 0, 0]);
  private successes = new Set<string>();
  novelty = 0;
  get discoveries() { return this.successes.size; }

  private flat = false;
  constructor(seed: number, blocks: Rect[] = obstacles,size?:number) {
    this.flat=!!size;
    this.seed = seed;
    this.walkers = new Routes(blocks, 0.37, size);
    this.giant = new Routes(blocks, 0.61, size);
    this.pilot = new Routes(blocks, 0.34, size);
  }

  private random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  // Score escape headings against predicted threats, braking room, inertia
  // and recent ground. The player can be caught before reacting, and only
  // spends the effort to break clear once within arm's reach.
  private flee(dt: number, player: Moving, bodies: Pursuer[]) {
    const p = this.pilot.free(player);
    if (!this.trail.length || dist(player, this.trail.at(-1)!) > 0.5) {
      this.trail.push({ x: player.x, y: player.y });
      if (this.trail.length > 24) this.trail.shift();
    }
    let nearest = Infinity;
    const threats = bodies.map(z => {
      nearest = Math.min(nearest, z.touching ? 0 : dist(z, player) - radius(z));
      return { x: z.x + 0.36 * z.vx, y: z.y + 0.36 * z.vy };
    });
    this.escaping = nearest < (this.escaping ? 1.35 : 0.11);
    const sensors=this.flow?(this.traffic??=new Traffic()):undefined;
    const traffic=this.flow&&sensors?.scan(player,this.flow)?sensors:undefined;
    traffic?.approach(player,threats);
    const pressure=unit((1.28-nearest)/1.11);
    let best = -Infinity, next = this.course,way=0;
    for (let k = 0; k < directions; k++) {
      const angle = k * Math.PI / 20;
      let score = Number.isNaN(this.course) ? this.random() * 0.12 : (this.escaping ? 0.85 : 1.6) * Math.cos(angle - this.course);
      for (const range of [0.65, 1.6, 3.2, 4.7]) {
        const q = { x:p.x+range*forwardX[k], y:p.y+range*forwardY[k] };
        if (!this.pilot.clear(p, q)) {
          score -= range < 1 ? 14 : range < 2 ? 3.5 : 0.9;
          break;
        }
        // Reserve a proxy's stride and radius beside an obstacle. Without
        // that shoulder room the observer can pin a disk against a wall.
        if(traffic&&range<2)score-=(range<1?8:4)*unit((2-this.pilot.room(q))/1.45);
        score += 0.42 + 1.1 * (this.flat?0:groundZ(q.x, q.y)) - 0.006 * (q.x * q.x + q.y * q.y);
        let clearance = Infinity;
        for (const z of threats) clearance = Math.min(clearance, dist(q, z));
        score -= (range < 2 ? 3.5 : 1.5) * unit(1 - clearance / 2.2);
        if (range > 1) for (const t of this.trail) score -= 0.25 * unit(1 - dist(q, t) / 2);
      }
      if(traffic)score-=traffic.cost(k,pressure);
      if (score > best) { best = score; next = angle; way=k; }
    }
    this.course = next;
    const slope = !this.flat && groundZ(p.x, p.y) < groundZ(p.x + forwardX[way] * 0.5, p.y + forwardY[way] * 0.5);
    let speed = this.escaping ? 2.35 : 0.39 + 0.24 * unit((3.5 - nearest) / 2.6) + (slope ? 0.16 : 0);
    if(traffic){
      // Walk briskly into a gap when encircled. Only a real attacker can
      // trigger the existing short sprint. Brake if the opening closes.
      const room=traffic.gap[way];
      if(!this.escaping)speed+=.35*unit((2.75-traffic.nearest)/2);
      speed=Math.min(speed,.2+.62*pressure+1.3*room);
    }
    const blend = escapeBlend(dt, this.escaping);
    this.vx += blend * (speed * forwardX[way] - this.vx);
    this.vy += blend * (speed * forwardY[way] - this.vy);
  }

  private discover(key: string, bonus: number) {
    if (this.successes.has(key)) return 0;
    this.successes.add(key);
    this.novelty += bonus;
    return bonus;
  }

  /** Credit the tactic in use during support, once the contact tracker
   * confirms forward passage. A load without a successful exit pays zero. */
  over(top: number, bottom: number) {
    const t = this.minds[top].support;
    if (!t) return;
    const reward = this.discover('over/' + top + '/' + bottom, 8);
    if (!reward) return;
    const v = this.values[3];
    v[t.choice] += 0.22 * (reward - v[t.choice]);
  }

  // Choices under pressure: slip left, push through, slip right. Credit
  // travel along the original route, never the player moving closer.
  // Record actual successful outcomes, independent of the intended tactic.
  private tactic(m: Mind, z: Pursuer, context: number, bearing: number, player: Point, nearby: Pursuer[]) {
    const t = m.trial;
    if (t && t.time < 1.6) return t.choice;
    if (t) {
      const progress = (z.x - t.x) * Math.cos(t.bearing) + (z.y - t.y) * Math.sin(t.bearing);
      let payoff = unit(progress / (z.crawler ? 0.23 : 0.85)) - 0.45;
      if ((z.up || z.crawler) && progress > (z.crawler ? 0.12 : 0.3)) {
        const sector = Math.round(heading(player, z) * 4 / Math.PI) & 7;
        if (t.reached) payoff += this.discover('caught/' + sector, 3);
        for (const o of nearby) {
          if (!t.blockers.includes(o.id)) continue;
          const dx = z.x - o.x, dy = z.y - o.y;
          const lead = dx * Math.cos(t.bearing) + dy * Math.sin(t.bearing);
          const side = dy * Math.cos(t.bearing) - dx * Math.sin(t.bearing);
          if (lead > 0.15 && Math.abs(side) > 0.25) {
            payoff += this.discover('passed/' + sector + '/' + Math.sign(side), 1);
            break;
          }
        }
      }
      const v = this.values[t.context];
      v[t.choice] += 0.24 * (payoff - v[t.choice]);
    }
    const scores = this.values[context].map((v, k) => Math.exp(1.6 * v + (k - 1) * m.tendency));
    const r = this.random() * (scores[0] + scores[1] + scores[2]);
    const choice = r < scores[0] ? 0 : r < scores[0] + scores[1] ? 1 : 2;
    const blockers = nearby.filter(o => (o.x - z.x) * Math.cos(bearing) + (o.y - z.y) * Math.sin(bearing) > 0.15).map(o => o.id);
    m.trial = { context, choice, bearing, x: z.x, y: z.y, time: 0, reached: false, wasTouching: z.touching, blockers };
    return choice;
  }

  private chase(i: number, dt: number, z: Pursuer, m: Mind, player: Moving, bodies: Pursuer[]) {
    const map = z.id === 'bloated_giant' ? this.giant : this.walkers;
    const a = map.free(z), d = dist(z, player);
    const lead = this.hunt ? 0 : m.lead * unit((d - 0.8) / 2);
    const b = map.free(player), future = { x: b.x + player.vx * lead, y: b.y + player.vy * lead };
    const goal = map.clear(b, future) ? future : b;
    const guide = map.guide(a, goal, m.angle, bodies), detour = guide !== goal;
    // The route graph wins at corners and every candidate stride is
    // still checked for walls. Fade the learned angle in the last metre.
    const target = heading(z, guide) + (this.hunt && !detour ? this.hunt.angle[i] : 0);
    const nearby = bodies.filter(o => o !== z && dist(z, o) < 1.65);
    const crowded = nearby.length > 0;
    const context = Number(crowded) + 2 * Number(nearby.some(o => !o.up || o.crawler) || detour);
    const choice = this.tactic(m, z, context, target, player, nearby);
    // Compare short strides. The cost of colliding falls under pressure
    // and falls further for a low obstacle. No command ever lifts a foot.
    let best = -Infinity, next = target;
    const pressure = unit((2 - d) / 1.4), side = choice - 1;
    for (const offset of [0, 0.31, -0.31, 0.63, -0.63, 1, -1, 1.42, -1.42, 1.9, -1.9]) {
      const angle = target + offset, probe = along(a, angle, 0.72);
      let score = 1.75 * Math.cos(offset) + 0.34 * Math.cos(angle - m.angle);
      if (crowded) score += 0.15 * side * Math.sin(offset) * (1 - pressure);
      if (!map.clear(a, probe)) score -= map.clear(a, along(a, angle, 0.32)) ? 0.82 : 4;
      for (const o of nearby) {
        const other = { x: o.x + o.vx * 0.45, y: o.y + o.vy * 0.45 };
        const avoid = o.up && !o.crawler ? (side === 0 ? 0.8 : 2.1) : (side === 0 ? 0.21 : 2.15);
        score -= avoid * (1 - 0.86 * pressure) * unit(1 - dist(probe, other) / (radius(z) + radius(o) + 0.23));
      }
      if (score > best) { best = score; next = angle; }
    }
    const turn = Math.atan2(Math.sin(next - m.angle), Math.cos(next - m.angle));
    m.angle += turn * (1 - Math.exp(-dt * (d < 1.25 ? 11 : 6)));
    // Keep the perceived player beyond reaching distance at a corner.
    const range = detour ? Math.max(d, 2.8) : dist(z, goal);
    const aim = along(z, m.angle, range);
    // A crowded doorway needs a little braking room or the whole group
    // falls in a single knot. Reduce the urge only for those boxed in ahead.
    const forward = Math.cos(m.angle), left = Math.sin(m.angle);
    let ahead = 0;
    for (const o of nearby) {
      const dx = o.x - z.x, dy = o.y - z.y;
      const u = dx * forward + dy * left, v = dy * forward - dx * left;
      if (u > 0.1 && u < 1.32 && Math.abs(v) < radius(z) + radius(o) + 0.1) ahead++;
    }
    const slow = (side === 0 ? 0.15 : 0.45) * unit(ahead / 1.25) * (1 - pressure);
    m.aim = { ...aim, speed: 1 + 0.15 * unit((d - 1) / 3) - slow };
  }

  private mind(z:Pursuer, player:Moving):Mind {
    return {angle:heading(z,player), aim:{x:player.x,y:player.y,speed:1},
      lead:.1+.82*this.random(),tendency:2*this.random()-1};
  }

  /** A different walker has entered this slot in the capacity study. */
  replace(i:number,z:Pursuer,player:Moving){
    if(!this.minds[i])return;
    this.minds[i]=this.mind(z,this.hunt?.observation?.(i)??player);
    for(const m of this.minds){
      if(m.trial?.blockers.includes(z.id))m.trial=undefined;
      if(m.support?.blockers.includes(z.id))m.support=undefined;
    }
  }

  /** Called at the policy frequency. Steering is reconsidered at 10 Hz. */
  step(dt: number, player: Moving, bodies: Pursuer[]) {
    this.elapsed += dt;
    const fresh = this.minds.length !== bodies.length;
    if (fresh) this.minds = bodies.map((z,i) => this.mind(z,this.hunt?.observation?.(i)??player));
    this.minds.forEach((m, i) => {
      const t = m.trial;
      if (!t) return;
      t.time += dt;
      t.reached ||= bodies[i].touching && !t.wasTouching;
      if (bodies[i].supported) m.support = t;
    });
    if (fresh || this.elapsed >= 0.1 - 1e-8) {
      this.flee(this.elapsed, player, bodies);
      this.minds.forEach((m, i) => this.chase(i, this.elapsed, bodies[i], m, this.hunt?.observation?.(i)??player, bodies));
      this.elapsed = 0;
    }
    return { vx: this.vx, vy: this.vy, aims: this.minds.map(m => m.aim), novelty: this.novelty };
  }
}

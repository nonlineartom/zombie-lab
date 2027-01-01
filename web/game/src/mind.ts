// How the horde moves as packs. Nothing here moves a body: it only says which way each would rather go and how hard, and the walking networks do the
// rest. The choices are the lab's own trained ones (web/src): what each can see, hear and be told by those beside him; the pack network, which lets a
// group hang back and then surge together; the wild crowd's evolved temperaments; and the swarm's flanking.
import { SwarmFlock, type FlockBodies } from '../../src/swarmFlock.ts';
import { SwarmHearing } from '../../src/swarmHearing.ts';
import { SwarmNet } from '../../src/swarmNet.ts';
import { SwarmWaves } from '../../src/swarmWaves.ts';
import { swarmWeights } from '../../src/swarmWeights.ts';
import { WildCrowd } from '../../src/wildCrowd.ts';
import { aim, HX, random } from './level.ts';

const sat = (x: number) => Math.max(0, Math.min(1, x)), signed = (x: number) => Math.max(-1, Math.min(1, x));
/** The lab's ground is a square about its middle; ours lies to the east. */
const MID = 46, HALF = 79, EVERY = 0.05;
export class Mind {
  readonly n: number; /** Two numbers each: how far he turns from the straight way (rad), and how hard he goes at it (1: his own pace). */ readonly want: Float32Array;
  readonly flock: SwarmFlock; readonly waves: SwarmWaves; private wild: WildCrowd; private flank = new SwarmNet(swarmWeights); private b: FlockBodies; private ears = new SwarmHearing(); private contacts: { compression: Float32Array };
  private heard: Parameters<SwarmHearing['update']>[1]; private speed: Float32Array; private down: Float32Array; private px: Float32Array; private py: Float32Array; private seen: Uint8Array; private side: Float32Array; private slip: Float32Array; private lead: Float32Array; private obs = new Float32Array(18); private awake = false; private early: [number, number, number][] = []; private due = 0; private cursor = 0; private rest = 0;
  /** `pack`: which group each starts in, -1 for a stray. Those of one group share a temper. */
  constructor(pack: ArrayLike<number>, seed: number) {
    const n = (this.n = pack.length), f = () => new Float32Array(n), r = random(seed ^ 0x3b1d); this.want = new Float32Array(2 * n); for (let i = 0; i < n; i++) this.want[2 * i + 1] = 1;
    this.flock = new SwarmFlock(n, seed, [], HALF); this.waves = new SwarmWaves(n); this.wild = new WildCrowd(n, 'draw'); this.contacts = { compression: f() };
    this.b = { x: f(), y: f(), vx: f(), vy: f(), yaw: f(), floorHeight: f().fill(1), radius: f().fill(0.3), wild: this.wild }; this.speed = f(); this.down = f().fill(-1); this.px = f(); this.py = f(); this.seen = new Uint8Array(n); this.side = f(); this.slip = f(); this.lead = f();
    this.heard = { count: n, x: this.b.x, y: this.b.y, speed: this.speed, knockdown: this.down } as unknown as Parameters<SwarmHearing['update']>[1];
    const urge = new Map<number, number>(); for (let i = 0; i < n; i++) { const k = pack[i]; if (!urge.has(k)) urge.set(k, r()); this.waves.patch[i] = k < 0 ? 60000 + (i % 5000) : k; this.waves.lone[i] = Number(k < 0); this.waves.drive[i] = sat((k < 0 ? r() : urge.get(k)!) + 0.115 * (r() - 0.5)); this.waves.runner[i] = 0; this.waves.adopt(i); }
    this.wild.reset({ count: n, waves: this.waves, contacts: this.contacts }, seed);
  }
  /** He goes on in another place in the list: the same character. */
  move(a: number, b: number) { const w = this.waves, c = this.wild as unknown as { type: Uint8Array; chirality: Float32Array }; this.flock.adopt(b); w.patch[b] = w.patch[a]; w.lone[b] = w.lone[a]; w.drive[b] = w.drive[a]; w.adopt(b); w.alert[b] = w.alert[a]; w.chase[b] = w.chase[a]; w.pace[b] = w.pace[a]; c.type[b] = c.type[a]; c.chirality[b] = c.chirality[a]; this.wild.adopt(b); this.want[2 * b] = this.want[2 * a]; this.want[2 * b + 1] = this.want[2 * a + 1]; this.side[b] = this.side[a]; this.slip[b] = this.slip[a]; this.seen[b] = 0; }
  /** A shot, a blast, the horn: whoever is within `reach` has a rough idea where, for as long as a report lasts. */
  noise(x: number, y: number, reach: number) {
    if (!this.awake) { this.early.push([x, y, reach]); return; }
    const f = this.flock as unknown as { time: number; trust: Float32Array; stamp: Float64Array }, { b, flock } = this;
    for (let i = 0; i < this.n; i++) { if (b.floorHeight[i] > 0 || flock.seen[i]) continue; const dx = x - MID - b.x[i], dy = y - b.y[i], d = Math.hypot(dx, dy); if (d > reach) continue; const t = 0.85 * (1 - 0.6 * d / reach); if (t < flock.confidence[i]) continue; f.trust[i] = t; f.stamp[i] = f.time; flock.goalX[i] = x - MID; flock.goalY[i] = y; flock.trackX[i] = flock.trackY[i] = 0; }
  }
  /** `at`: x, y and heading of each; `up`: 1 if he is there and on his feet. */
  step(dt: number, me: { x: number; y: number }, at: Float32Array, up: Uint8Array) {
    this.due += dt; if (this.due < EVERY) return; const t = Math.min(this.due, 0.2); this.due = 0; const { b, flock: f, waves: w, wild, n, obs: m } = this;
    for (let i = 0; i < n; i++) {
      const x = Math.max(-77, Math.min(77, at[3 * i] - MID)), y = Math.max(-77, Math.min(77, at[3 * i + 1])); if (!up[i]) { b.floorHeight[i] = 1; this.seen[i] = 0; this.down[i] = 1; this.speed[i] = 0; continue; }
      if (this.seen[i]) { const u = (x - this.px[i]) / t, v = (y - this.py[i]) / t, ok = Math.hypot(u, v) < 4 ? 0.3 : 0; b.vx[i] += ok * (u - b.vx[i]); b.vy[i] += ok * (v - b.vy[i]); } else b.vx[i] = b.vy[i] = 0;
      this.seen[i] = 1; this.px[i] = x; this.py[i] = y; b.x[i] = x; b.y[i] = y; b.yaw[i] = at[3 * i + 2]; b.floorHeight[i] = 0; this.down[i] = -1; this.speed[i] = Math.hypot(b.vx[i], b.vy[i]);
    }
    f.update(t, me.x - MID, me.y, b); this.ears.update(t, this.heard as never, f); if (!this.awake) { this.awake = true; for (const k of this.early.splice(0)) this.noise(...k); }
    let jam = 0; if (me.x <= HX - 2.5) for (let i = 0; i < n; i++) if (up[i] && Math.abs(at[3 * i] - HX - 5) < 11 && Math.abs(at[3 * i + 1]) < 22) jam++; const full = sat((jam - 110) / 120); // the way in is packed
    const share = this.rest + n * Math.min(1, t / 0.2), many = Math.floor(share + 1e-9); this.rest = share - many;
    for (let k = 0; k < many; k++) { // five times a second each, as they trained
      const i = this.cursor; if (++this.cursor === n) this.cursor = 0; if (b.floorHeight[i] > 0) { wild.adopt(i); continue; }
      const X = b.x[i] + MID, Y = b.y[i], to = aim(X, Y, me.x, me.y), conf = f.confidence[i]; w.sound[i] = conf > 0 ? 0 : this.ears.find(b.x[i], Y); let gx = to.x - MID, gy = to.y; if (me.x > HX - 2.5 && conf > 0) { gx = f.goalX[i]; gy = f.goalY[i]; }
      const dx = gx - b.x[i], dy = gy - Y, d = Math.max(0.02, Math.hypot(dx, dy)), x = dx / d, y = dy / d, bias = f.bias[i], s = bias < 0 ? -1 : 1, was = Math.max(0.1, 0.65);
      m[0] = 1; m[1] = signed(d / 12 - 1); m[2] = 2 * conf - 1; m[3] = 2 * f.seen[i] - 1; m[4] = signed((f.trackX[i] * x + f.trackY[i] * y) * 0.38); m[5] = signed((f.trackY[i] * x - f.trackX[i] * y) * 0.38) * s; m[6] = 2 * f.density[i] - 1; m[7] = 2 * f.pressure[i] - 1;
      m[8] = f.alignX[i] * x + f.alignY[i] * y; m[9] = (f.alignY[i] * x - f.alignX[i] * y) * s; m[10] = f.avoidX[i] * x + f.avoidY[i] * y; m[11] = (f.avoidY[i] * x - f.avoidX[i] * y) * s; m[12] = Math.min(1, Math.abs(bias)) * 2 - 1; m[13] = 0; m[14] = signed((b.vx[i] * x + b.vy[i] * y) / was); m[15] = this.side[i] * s; m[16] = this.lead[i] * 2 - 1; m[17] = this.slip[i] * s;
      this.flank.obs.set(m); const a = this.flank.run(), room = sat((d - 2.1) * 0.26), free = 1 - f.pressure[i], belief = sat(conf * 2.4); this.side[i] += 0.36 * (a[0] * s - this.side[i]); this.lead[i] += 0.36 * (0.5 + 0.5 * a[1] - this.lead[i]); this.slip[i] += 0.36 * (a[2] * s - this.slip[i]);
      w.sense(i, f, m, d); const out = me.x > HX - 2.5 ? 1 : sat((X - HX - 3) / 10), slip = (this.slip[i] * 0.92 + this.side[i] * 0.6 * belief) * room * free * out, soc = (0.82 + 0.72 * a[3]) * 0.6;
      let u = x - y * slip + soc * f.socialX[i] + w.bond * f.cohereX[i] + w.alignment * f.alignX[i], v = y + x * slip + soc * f.socialY[i] + w.bond * f.cohereY[i] + w.alignment * f.alignY[i];
      if (conf <= 0) { u += 0.3 * out * f.searchX[i]; v += 0.3 * out * f.searchY[i]; } // no news: his pack wanders a little on its way to the lights
      wild.sense(i, { count: n, waves: w, contacts: this.contacts } as never, f, m, u, v, 1, room * out); u = wild.dx; v = wild.dy; let pace = wild.effort(i, w.pace[i]) * (1 + 0.36 * f.pressure[i] * wild.brace[i]);
      pace = Math.max(pace, 0.3 + 0.5 * w.drive[i], out < 0.3 ? 0.9 : 0); if (full > 0 && X > HX + 15) pace *= 1 - full * (conf > 0.3 ? 0.35 : 0.8) * sat((X - HX - 15) / 8) * (1.15 - 0.4 * w.drive[i]); // no use joining a queue: packs hang back in the dark until it thins or something calls them
      const turn = 0.95 * Math.tanh(Math.atan2(x * v - y * u, x * u + y * v) / 1.1) * Math.max(out, 0.15); // never so far round that he is not coming
       this.want[2 * i] += 0.5 * (turn - this.want[2 * i]); this.want[2 * i + 1] += 0.5 * (Math.min(1.5, pace) - this.want[2 * i + 1]);
    }
  }
}

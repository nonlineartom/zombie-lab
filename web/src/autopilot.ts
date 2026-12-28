// The autopilot player. It decides which KEYS to hold and which way to look, nothing else: the same capped drive force as a
// person's moves it, and only contact moves the zombie. It lets the zombie come, takes a run-up, runs in with its weight
// behind the hit, and backs off. Left to itself it gives up on an attack after MOST_CHARGES tries. An attack asked for by hand goes
// on until the zombie is down: the heavy ones need several, and after PATIENCE charges it admits that this one will not fall.

/** What the player can see. Positions in metres on the floor plan, physics frame. */
export interface Seen {
  player: readonly [number, number];
  zombie: readonly [number, number];
  /** The two bodies touch now, or did within the last 0.3 s. */
  touching: boolean;
  /** Fallen, and not yet standing again. Means nothing for a crawler. */
  down: boolean;
  /** Lives on its belly: nothing to knock over, so one charge is the whole attack. */
  crawler: boolean;
}
/** Which way to look, and whether to hold W and Shift. */
export interface Move { yaw: number; run: boolean }
export type Phase = 'watch' | 'runup' | 'charge' | 'press' | 'back';

const RUN_UP = 3.2; // m from the zombie before running in: full running speed takes about 1.2 m
const PRESS = 2; // s, the longest it keeps shoving after contact; a light zombie is down long before, the builder (145 kg) takes most of it
const TAP = 0.3; // s, the same for one on its belly: that is a 26 kg torso, not a tackle
const BESIDE = 0.16; // m off the middle that it aims for: a shoulder barge turns a heavy zombie, a push in the middle it leans into
const FOLLOW = 0.15; // s it keeps going once the zombie is on its way down
const WATCH = 5; // s of letting the zombie walk up between attacks, counted from when it is on its feet
const STUCK = 14; // s on the floor after which it gets a nudge
const HELD = 1.6; // s of being held by it before the next attack
const MOST_CHARGES = 4;
export const PATIENCE = 10;
const ROOM = 7.5; // m from the middle of the room: beyond this it turns back

export class Autopilot {
  phase: Phase = 'watch';
  /** Runs at the zombie in the present attack, and in all. */
  tries = 0;
  charges = 0;
  private t = 0; // s in this phase
  private held = 0;
  private floored = 0; // s the zombie has been down
  private felled = -1; // s since the zombie went down in this phase, -1 while it stands
  private away: number | null = null; // the way out, chosen once per retreat so it does not dither
  private side = -1; // which shoulder it goes for: kept while it works, changed after a charge that did not
  private wanted = false; // an attack was asked for by hand
  /** The attack asked for by hand: waiting for its moment, under way, done, or given up. */
  order: 'none' | 'waiting' | 'on' | 'done' | 'failed' = 'none';

  /** Attack as soon as the zombie is on its feet. */
  attack() { this.wanted = true; this.order = 'waiting'; this.go('watch'); }
  /** Forget everything: another zombie, or a fresh start. An attack asked for by hand still stands. */
  reset() { this.tries = 0; if (this.order !== 'none') this.order = this.wanted || this.order === 'on' ? 'waiting' : 'none'; this.wanted = this.order === 'waiting'; this.go('watch'); }

  private go(p: Phase) { this.phase = p; this.t = 0; this.held = 0; this.felled = -1; this.away = null; }

  /** `dt`: seconds since the last call. */
  step(dt: number, s: Seen): Move {
    const [px, py] = s.player, [zx, zy] = s.zombie, toZ = Math.atan2(zy - py, zx - px), dist = Math.hypot(zx - px, zy - py);
    const at: Move = { yaw: toZ + Math.atan2(this.side * BESIDE, Math.max(dist, 0.5)), run: true };
    const down = s.down && !s.crawler;
    this.t += dt;
    this.floored = down ? this.floored + dt : 0;
    if (this.order === 'on' && down) this.order = 'done';
    if (this.phase === 'watch') {
      if (down) this.t = this.held = 0; else this.held = s.touching ? this.held + dt : 0;
      const due = down ? this.floored > STUCK : this.wanted || this.t > WATCH || this.held > HELD;
      if (!due) return { yaw: toZ, run: false };
      if (!down && this.wanted) { this.wanted = false; this.order = 'on'; } // a nudge does not count as the attack asked for
      this.tries = 0; this.go('runup');
    }
    if (this.phase === 'runup') {
      if (dist < RUN_UP && this.t < 2.5) return { yaw: this.out(px, py, toZ), run: true };
      this.tries++; this.charges++; this.go('charge');
    }
    if (this.phase === 'charge') {
      if (s.touching && dist < RUN_UP - 0.8) this.go('press'); // not the last touch before the run-up
      else if (this.t > 4) this.go('back');
      else return at;
    }
    if (this.phase === 'press') {
      if (down && this.felled < 0) this.felled = this.t;
      if (this.t < (s.crawler ? TAP : PRESS) && (this.felled < 0 || this.t < this.felled + FOLLOW)) return at;
      this.go('back');
    }
    // back: off and out of its reach, then see what came of it
    if (this.t < 1.1) return { yaw: this.out(px, py, toZ), run: true };
    this.floored = 0;
    if (down || s.crawler || this.tries >= (this.order === 'on' ? PATIENCE : MOST_CHARGES)) {
      if (this.order === 'on') this.order = s.crawler ? 'done' : 'failed';
      this.go('watch'); return { yaw: toZ, run: false };
    }
    this.side = -this.side;
    this.go('runup');
    return { yaw: toZ, run: true };
  }

  /** Away from the zombie, bending toward the middle of the room when a wall is near. */
  private out(px: number, py: number, toZ: number): number {
    if (this.away === null || Math.hypot(px, py) > ROOM) {
      const back = toZ + Math.PI, near = Math.hypot(px, py) > ROOM - 3.5;
      if (!near) this.away = back + 0.4;
      else { // slip past it on the side that leads inward
        const inward = Math.atan2(-py, -px), side = Math.sin(inward - toZ) >= 0 ? 1 : -1;
        this.away = Math.cos(inward - toZ) > 0.5 ? toZ + side * 1.35 : inward;
      }
    }
    return this.away;
  }
}

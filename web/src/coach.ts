// What to tell someone who has never been here, one line at a time, and only while they have not done it yet. It watches what
// happens and says nothing that is not true at that moment. After two knock-downs it keeps quiet, except when the player's own
// body is what keeps the zombie on the floor, when its face is out of the picture, and once for each of those that are unlike
// the rest: the crawler, the builder, the giant. Text only: it never touches the physics, and recordings do not contain it.

export interface Scene {
  /** The two bodies touch now, or did within the last 0.3 s. */
  touching: boolean;
  /** Fallen and not yet standing again. Means nothing for a crawler. */
  down: boolean;
  crawler: boolean;
  /** Metres between the two. */
  distance: number;
  /** Speed of the player, m/s. */
  speed: number;
  /** Knock-downs so far. */
  falls: number;
  /** Mass of the zombie, kg. */
  mass: number;
  /** Its face is out of the picture, over or under it, with the player turned its way. */
  face?: 'above' | 'below' | null;
}

export const HEAVY = 110, HUGE = 300; // kg: takes a run-in with the weight kept behind it; one man can hardly do it at all
const MORE = '<kbd>N</kbd> next zombie · <kbd>V</kbd> record · <kbd>Esc</kbd> menu';

export class Coach {
  /** Everything has been learned. */
  done: boolean;
  private t = 0; // s since it was last put in front of the player
  private met = false; // they have touched
  private held = 0; private under = 0; private floored = 0; private standing = 0; // s of: being held by it, lying against the player, lying, standing
  private since = 99; // s since the last run-in
  private ran = 0; // above 0 while the player is or just was running
  private downs = 0; private falls = -1; // knock-downs so far, and the page's own count when last seen
  private hits = 0; private felled = false; // run-ins at this one, and whether it has been down, since the start
  private farewell = 0;
  private acquainted = 0; // s since they first touched
  private lost = 0; private pointing = false; private side: 'above' | 'below' = 'above'; // s with its face out of the picture, whether it says so now, and where the face is
  private known = new Map<number, { said: number; looked: number }>(); // by weight, which no two share: s that the special line of this one, and the one about its face, have been up
  constructor(done = false) { this.done = done; }
  /** Another zombie, or a fresh start. What has been learned stays. */
  restart() { this.t = this.held = this.under = this.floored = this.standing = this.ran = this.acquainted = this.lost = this.hits = 0; this.since = 99; this.met = this.felled = false; }

  /** One line of HTML, or nothing. `dt`: seconds since the last call. */
  step(dt: number, s: Scene): string {
    const down = s.down && !s.crawler, kg = `${s.mass.toFixed(0)} kg`;
    let me = this.known.get(s.mass); if (!me) this.known.set(s.mass, me = { said: 0, looked: 0 });
    this.t += dt; this.since += dt;
    this.held = s.touching && !down ? this.held + dt : 0;
    this.under = s.touching && down ? this.under + dt : Math.max(0, this.under - 2 * dt);
    this.floored = down ? this.floored + dt : 0; this.standing = down ? 0 : this.standing + dt;
    this.ran = s.speed > 3 ? 0.5 : Math.max(0, this.ran - dt);
    if (this.falls >= 0 && s.falls > this.falls) { this.downs += s.falls - this.falls; this.felled = true; }
    this.falls = s.falls;
    if (s.touching) { this.met = true; if (this.ran > 0) { if (this.since > 1.5) this.hits++; this.since = 0; } }
    if (this.met) this.acquainted += dt;
    this.lost = s.face && !down && s.distance < 1.6 ? Math.min(this.lost + dt, 2) : Math.max(0, this.lost - 2 * dt); // heads bob in and out of the picture
    if (s.face) this.side = s.face;
    if (down) {
      if (this.under > 2) return 'You are in its way. Step back with <kbd>S</kbd> so it can get up';
      if (this.floored > 22) return 'It cannot get up from there. <kbd>R</kbd> starts again, <kbd>N</kbd> brings the next zombie';
      if (this.done || this.floored < 0.8) return '';
      return s.distance < 1.4 ? 'Down. Step back with <kbd>S</kbd> and give it room' : 'Down. Now watch it get up';
    }
    this.pointing = this.lost > (this.pointing ? 0.4 : 1) && this.since > 2 && me.looked < 6;
    if (this.pointing) { me.looked += dt; return this.side === 'above' ? 'It is taller than you. Look up with the mouse' : 'Its face is below the picture. Look down with the mouse'; }
    if (this.done) {
      const text = this.special(s, kg);
      if (text && me.said < 8) { me.said += dt; return text; }
      return (this.farewell -= dt) > 0 ? MORE : '';
    }
    if ((s.crawler || s.mass > HUGE ? this.hits : this.downs) >= 2 && this.standing > 1.5) { this.done = true; this.farewell = 7; me.said = 99; return ''; }
    if (s.crawler) return !this.met || this.acquainted < 9 ? this.special(s, kg) : this.acquainted < 16 ? MORE : '';
    if (this.t < 1 || this.since < 1.2) return ''; // let the first look, and each hit, be seen
    if (this.hits && this.since < 7 && this.standing >= this.since) return this.special(s, kg) || 'Still standing. Back off with <kbd>S</kbd>, run in again and keep <kbd>W</kbd> down as you hit';
    if (this.held > 0.7) return 'It has you. Back off with <kbd>S</kbd>, then run into it: <kbd>Shift</kbd> + <kbd>W</kbd>';
    if (s.mass > HUGE) return `It is coming for you, all ${kg} of it. Try to stop it: <kbd>Shift</kbd> + <kbd>W</kbd>`;
    return this.felled ? 'Here it comes again. Knock it down once more' : 'It is coming for you. Run into its chest: <kbd>Shift</kbd> + <kbd>W</kbd>';
  }

  /** What this one needs that the others do not. */
  private special(s: Scene, kg: string): string {
    if (s.crawler) return this.t < 1 ? '' : 'It drags itself after you on its belly. Step back with <kbd>S</kbd> and watch its arms, or see it from outside with <kbd>C</kbd>';
    const failed = this.hits > 0 && this.since > 1.2 && this.since < 7 && this.standing >= this.since;
    if (s.mass > HUGE) return failed || (this.done && this.t > 1 && !this.met) ? `It weighs ${kg}. One man can hardly knock it over` : '';
    if (s.mass > HEAVY) return failed ? `It weighs ${kg}. Back off, run into one shoulder and keep <kbd>W</kbd> down` : '';
    return '';
  }
}

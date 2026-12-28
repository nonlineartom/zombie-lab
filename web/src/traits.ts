// "This zombie": limb strengths, neck, lean, reach and speed of one individual, for obs v2 controllers.
// Each body starts as its own character (model/characters.json, which reaches the page inside the manifest); numbers in
// the address win over it, and what is changed by hand stays with that zombie while the page is open.
// Every value stays inside the range the controller met in training (bundle.context.trained). The four strengths are
// real motor torque limits (Sim.setContext); lean, reach, vigour and speed are requests the controller was trained to
// follow. Lurch makes the speed request surge and pause, as in training. Nothing here touches the body.
import { LIMBS, type Sim } from './sim.ts';
import type { PolicyBundle } from './policy.ts';

type Limb = (typeof LIMBS)[number];
type Key = Limb | 'neck' | 'lean' | 'reach' | 'vigour' | 'speed' | 'lurch';
type Values = Record<Key, number>;
type Range = [number, number];
/** One entry of model/characters.json: a line about the zombie and any of the values below. */
export type Character = { note?: string } & Partial<Values>;

const DEG = 180 / Math.PI;
/** Training never weakens both legs badly at once: the better one keeps at least this much (sample_traits in train/zfast/zenv.c). */
const BETTER_LEG_MIN = 0.7;

/** label, URL parameter, what it does in plain words, text shown, value -> URL number, URL number -> value */
const FIELDS: Record<Key, { label: string; param: string; about: string; show: (v: number) => string; toUrl: (v: number) => number; fromUrl: (v: number) => number }> = (() => {
  const percent = (label: string, param: string, about = 'How strong this limb is') => ({ label, param, about, show: (v: number) => `${Math.round(v * 100)}%`, toUrl: (v: number) => Math.round(v * 100), fromUrl: (v: number) => v / 100 });
  return {
    l_arm: percent('Left arm', 'la'),
    r_arm: percent('Right arm', 'ra'),
    l_leg: percent('Left leg', 'll'),
    r_leg: percent('Right leg', 'rl'),
    neck: percent('Neck', 'neck', 'How well the neck holds the head: low lets it hang and roll'),
    lean: { label: 'Lean', param: 'lean', about: 'How far it stoops as it walks', show: (v) => `${Math.round(v * DEG)}°`, toUrl: (v) => +(v * DEG).toFixed(1), fromUrl: (v) => v / DEG },
    reach: percent('Reach', 'reach', 'How high and how far it holds its hands out to you'),
    vigour: percent('Vigour', 'vigour', 'Low is slow and heavy, high is quick'),
    speed: { label: 'Speed', param: 'speed', about: 'How fast it is asked to walk', show: (v) => `${v.toFixed(2)} m/s`, toUrl: (v) => +v.toFixed(2), fromUrl: (v) => v },
    lurch: percent('Lurch', 'lurch', 'How much it surges, drags and stops dead instead of walking evenly'),
  };
})();
const KEYS = Object.keys(FIELDS) as Key[];
export const TRAIT_PARAMS = KEYS.map((k) => FIELDS[k].param);

/** Its own: the character. Fresh: every limb at full strength and the controller's own settings. The two injuries are done to the character. */
export const PRESETS = ['Its own', 'Fresh', 'Dead left arm', 'Bad right leg', 'Random'] as const;
export type Preset = (typeof PRESETS)[number];
/** The same on the buttons. */
const ON_BUTTON: Partial<Record<Preset, string>> = { 'Its own': 'Back to itself', Fresh: 'Full strength' };

const clamp = (v: number, [lo, hi]: Range) => Math.min(Math.max(v, lo), hi);
const between = (lo: number, hi: number) => lo + (hi - lo) * Math.random();

export class Traits {
  /** What is applied now, inside the ranges of the current body. */
  values = {} as Values;
  /** null: this body has no such limb, or this controller no such input. */
  ranges = {} as Record<Key, Range | null>;
  /** Set when `values` changed since the last apply(). */
  dirty = true;
  /** One line about this zombie, empty if no one has written its character. */
  note = '';
  private wanted!: Values; // before fitting to a body: a character may ask for more than this controller was trained for
  private own!: Values; // what this body starts as
  private hasOwn = false; // someone wrote a character for it
  private fresh: Values;
  private known = new Map<string, Values>(); // each body met so far as it was left, so going to another zombie and back changes nothing
  private asked: Partial<Values> = {}; // from the address, for the zombie the page opens on
  private ctx: NonNullable<PolicyBundle['context']>;
  private characters: Record<string, Character>;
  private tone: boolean; // it learned to live with a loose spine and dead arms (Sim.tone); from the character, no slider
  private spine = 1;
  private slack = 0;
  private stir = 0; // s with the head low before the twitch comes by itself (Sim.stirAfter)
  private stoop = 0; // share of the lean its spine has set into
  private side = 0;

  constructor(bundle: PolicyBundle, query: URLSearchParams, characters: Record<string, Character> = {}) {
    this.ctx = bundle.context!;
    this.characters = characters;
    this.tone = !!bundle.tone;
    this.stoop = this.tone ? bundle.stoop ?? 0 : 0;
    const { l_arm, r_arm, l_leg, r_leg, lean, reach, vigour = 0.5, lurch = 0, neck = 1 } = this.ctx.defaults;
    this.fresh = { l_arm, r_arm, l_leg, r_leg, neck, lean, reach, vigour, lurch, speed: bundle.speed_cmd };
    for (const k of KEYS) {
      const text = query.get(FIELDS[k].param), v = Number(text);
      if (text !== null && text.trim() !== '' && Number.isFinite(v)) this.asked[k] = FIELDS[k].fromUrl(v);
    }
  }

  /** What this controller can be asked for at all. */
  get keys(): Key[] { return KEYS.filter((k) => (k === 'vigour' ? this.ctx.trained.vigour : k === 'neck' ? this.ctx.trained.neck : k === 'lurch' ? this.ctx.defaults.lurch !== undefined : true)); }

  /** Take on this body: its ranges, its character, or how it was left. Call whenever the physics body changes. */
  fit(sim: Sim, body: string | null) {
    const t = this.ctx.trained, s = sim.speedScale;
    LIMBS.forEach((k, i) => { this.ranges[k] = !sim.hasLimb[i] ? null : t.limbs ? [i < 2 ? t.min_arm : t.min_leg, 1] : [1, 1]; });
    this.ranges.neck = t.neck ?? null;
    this.ranges.lean = t.lean;
    this.ranges.reach = t.reach;
    this.ranges.vigour = t.vigour ?? null;
    this.ranges.lurch = this.ctx.defaults.lurch === undefined ? null : [0, 1];
    this.ranges.speed = [t.speed[0] * s, t.speed[1] * s];
    const name = body ?? '', c = this.characters[name];
    this.note = typeof c?.note === 'string' ? c.note : '';
    const share = (v: unknown, none: number) => (this.tone && typeof v === 'number' && Number.isFinite(v) ? clamp(v, [0, 1]) : none), more = c as { spine?: number; slack?: number; side?: number; stir?: number } | undefined;
    this.stir = this.tone && typeof more?.stir === 'number' && more.stir > 0 ? more.stir : 0;
    this.spine = share(more?.spine, 1); this.slack = share(more?.slack, 0);
    this.side = this.stoop > 0 && typeof more?.side === 'number' && Number.isFinite(more.side) ? clamp(more.side, [-0.3, 0.3]) : 0;
    this.own = { ...this.fresh };
    if (c) for (const k of KEYS) { const v = c[k]; if (typeof v === 'number' && Number.isFinite(v)) this.own[k] = v; } // anything missing or odd: the controller's own setting
    this.hasOwn = !!c;
    this.wanted = this.known.get(name) ?? { ...this.own, ...this.asked };
    this.asked = {};
    this.known.set(name, this.wanted);
    this.settle();
  }

  /** `w` as this body and this controller can have it. `moved`: the control being changed; of two bad legs, the other one gives way. */
  private fitted(w: Values, moved?: Key): Values {
    const v = {} as Values;
    for (const k of KEYS) { const r = this.ranges[k]; v[k] = r ? clamp(w[k], r) : 0; }
    if (this.ranges.l_leg && this.ranges.r_leg && v.l_leg < BETTER_LEG_MIN && v.r_leg < BETTER_LEG_MIN) {
      v[moved === 'l_leg' ? 'r_leg' : moved === 'r_leg' ? 'l_leg' : v.l_leg > v.r_leg ? 'l_leg' : 'r_leg'] = BETTER_LEG_MIN;
    }
    return v;
  }

  private settle(moved?: Key) {
    this.values = this.fitted(this.wanted, moved);
    for (const k of ['l_leg', 'r_leg'] as const) if (this.values[k] > this.wanted[k]) this.wanted[k] = this.values[k]; // a leg that gave way stays so
    this.dirty = true;
  }

  set(values: Partial<Values>) {
    Object.assign(this.wanted, values);
    const keys = Object.keys(values) as Key[];
    this.settle(keys.length === 1 ? keys[0] : undefined);
  }

  adjustable(k: Key) { const r = this.ranges[k]; return !!r && r[1] > r[0]; }

  usable(p: Preset) { return p === 'Its own' ? this.hasOwn : p === 'Dead left arm' ? this.adjustable('l_arm') : p === 'Bad right leg' ? this.adjustable('r_leg') : true; }

  preset(p: Preset) {
    const next = { ...(p === 'Fresh' || p === 'Random' ? this.fresh : this.own) };
    if (p === 'Dead left arm') next.l_arm = 0;
    if (p === 'Bad right leg') next.r_leg = 0.5;
    if (p === 'Random') { // drawn as in training
      const pick = ([lo, hi]: Range) => between(lo, hi), weakLeg = Math.random() < 0.5 ? 'l_leg' : 'r_leg';
      for (const k of LIMBS) {
        const r = this.ranges[k];
        if (r && Math.random() >= 0.45) next[k] = pick(k.endsWith('leg') && k !== weakLeg ? [Math.max(r[0], BETTER_LEG_MIN), r[1]] : r);
      }
      for (const k of ['neck', 'lean', 'reach', 'vigour', 'speed', 'lurch'] as const) { const r = this.ranges[k]; if (r) next[k] = pick(r); }
    }
    this.set(next);
  }

  /** Hand the setup to the physics. Call at the start of a control interval, as in training. */
  apply(sim: Sim) {
    const v = this.values;
    sim.setContext([v.l_arm, v.r_arm, v.l_leg, v.r_leg], v.lean, v.reach, v.vigour, this.ranges.neck ? v.neck : 1, this.spine, this.slack, this.stoop * v.lean, this.side);
    sim.stirAfter = this.stir;
    this.dirty = false;
  }

  /** URL parameters that recreate this setup; null where it is the zombie's own. */
  query(): Record<string, string | null> {
    const own = this.fitted(this.own);
    return Object.fromEntries(KEYS.map((k) => {
      const f = FIELDS[k], same = !this.ranges[k] || Math.abs(this.values[k] - own[k]) < 1e-9;
      return [f.param, same ? null : String(f.toUrl(this.values[k]))];
    }));
  }

  summary(): string {
    const v = this.values, s = (k: Key) => (this.ranges[k] ? FIELDS[k].show(v[k]) : 'none');
    return `arms ${s('l_arm')}/${s('r_arm')}  legs ${s('l_leg')}/${s('r_leg')}${this.ranges.neck ? `  neck ${s('neck')}` : ''}  lean ${s('lean')}  reach ${s('reach')}${this.ranges.vigour ? `  vigour ${s('vigour')}` : ''}  ${s('speed')}${this.ranges.lurch ? `  lurch ${s('lurch')}` : ''}`;
  }
}

/**
 * The pursuit layer's intent: the speed asked of the controller. With lurch it surges, drags and now and then stops for a moment,
 * timed and scaled as speed_request in train/zfast/zenv.c. lurch 1 is that pattern in full, 0 a steady request.
 */
export class SpeedRequest {
  private left = 0;
  private going = true;
  private factor = 1;
  private random: () => number;
  constructor(random: () => number = Math.random) { this.random = random; this.restart(); }
  private draw(lo: number, hi: number) { return lo + (hi - lo) * this.random(); }
  restart() { this.going = true; this.factor = 1; this.left = this.draw(1, 4); }
  /** Call once per control interval of `dt` seconds. */
  next(speed: number, lurch: number, dt: number): number {
    if ((this.left -= dt) <= 0) {
      const u = this.random();
      if (!this.going) { this.going = true; this.factor = this.draw(1, 1.6); this.left = this.draw(0.8, 3); } // off again with a lunge
      else if (u < 0.5 * lurch) { this.going = false; this.left = this.draw(1, 2.8); } // forgets, stands and sways
      else if (u < 0.5 * lurch + 0.3) { this.factor = this.draw(0.35, 0.7); this.left = this.draw(0.7, 2.5); } // drags
      else { this.factor = this.draw(1, 1.6); this.left = this.draw(0.7, 2.5); } // surges
    }
    return this.going ? speed * (1 + lurch * (this.factor - 1)) : 0;
  }
}

/** Builds the panel inside `host` and returns a repaint function. `changed` runs on every move of a slider and every preset. */
export function mountTraits(host: HTMLElement, traits: Traits, changed: () => void): () => void {
  host.innerHTML = `${traits.keys.map((k) => `<div class="row trait"><label for="t-${k}">${FIELDS[k].label}</label><input type="range" id="t-${k}" step="any" /><output for="t-${k}"></output></div>`).join('')}
    <div class="row btns">${PRESETS.map((p) => `<button data-preset="${p}">${ON_BUTTON[p] ?? p}</button>`).join('')}</div>`;
  const rows = traits.keys.map((k) => {
    const input = host.querySelector<HTMLInputElement>(`#t-${k}`)!;
    input.oninput = () => { traits.set({ [k]: Math.round(Number(input.value) * 100) / 100 }); paint(); changed(); };
    return { k, input, out: input.nextElementSibling as HTMLOutputElement };
  });
  const buttons = [...host.querySelectorAll<HTMLButtonElement>('button')];
  for (const b of buttons) b.onclick = () => { traits.preset(b.dataset.preset as Preset); paint(); changed(); };
  function paint() {
    for (const { k, input, out } of rows) {
      const r = traits.ranges[k], v = traits.values[k];
      input.disabled = !traits.adjustable(k);
      const [lo, hi] = r && !input.disabled ? r : [0, Math.max(1, v)];
      input.min = String(lo); input.max = String(hi); // before value, which the browser clamps to them
      if (Math.abs(Number(input.value) - v) > 0.0051 || document.activeElement !== input) input.value = String(v);
      out.textContent = r ? FIELDS[k].show(v) : 'none';
      input.setAttribute('aria-valuetext', out.textContent);
      input.parentElement!.classList.toggle('off', input.disabled);
      input.parentElement!.title = !r ? 'This body has no such limb' : input.disabled ? 'Fixed: it was not trained to live with anything else' : `${FIELDS[k].about}. It was trained from ${FIELDS[k].show(r[0])} to ${FIELDS[k].show(r[1])}`;
    }
    for (const b of buttons) b.disabled = !traits.usable(b.dataset.preset as Preset);
  }
  paint();
  return paint;
}

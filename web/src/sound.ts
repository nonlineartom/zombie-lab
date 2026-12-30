// Sound made on the spot from what the solver measured. No samples, no cues. The one clock of its own is the breath, whose pace,
// depth and loudness follow the measured effort: no effort, no breath.
//   footfall, hand slap   a foot or hand taking load after it was in the air: weight from the push it gives the floor, edge from the
//                         peak, scuff from the energy lost to sliding as it lands, tone from what is on that foot
//   fall, knock           thigh, arm or trunk pressed on the floor faster than it was; a skull that reaches it
//   drag                  power lost to sliding, force times slip speed, for feet, hands and belly apart: power gives the level,
//                         slip speed the pace of the grain, so it stops when the body stops. An open belly drags wet
//   hit                   impulse between player and zombie over about 25 ms, beyond what was already pressing: every new blow of a tussle
//   breath and voice      motor effort: share of the torque limits in use, and mechanical power per kg. Strains when the power
//                         jumps, loses its wind when the trunk lands or the player runs in, shakes with every footfall
// Levels are relative to the body weight, so a 27 kg crawler and a 480 kg giant are both heard; the giant is still lower, longer and
// somewhat louder. Who sounds like what: CAST below.
import { PARTS, type ContactReport, type Sim } from './sim.ts';

export type SoundEvent = 'step' | 'hand' | 'fall' | 'knock' | 'hit' | 'voice';
type Vowel = 'uh' | 'oh' | 'ah' | 'eh' | 'er' | 'mm';
type Kind = 'breath' | 'sigh' | 'groan' | 'moan' | 'hum' | 'growl' | 'hiss' | 'rattle' | 'heave' | 'strain' | 'oof';
const clamp = (v: number, lo = 0, hi = 1) => Math.min(Math.max(v, lo), hi);
const smooth = (v: number) => { const x = clamp(v); return x * x * (3 - 2 * x); };
const mix = (a: number, b: number, x: number) => a + (b - a) * x;
const between = (a: number, b: number) => a + (b - a) * Math.random();

/** One zombie's voice and soles. */
export interface Voice {
  f0: number;     // pitch of a slack groan, Hz
  tract: number;  // resonances of the throat x this: 1 is a man of average height, more is a smaller head
  rough: number;  // every second beat of the vocal folds weaker: growl, 0 to 1
  creak: number;  // how easily the voice falls apart into single pulses, 0 to 1
  air: number;    // breath that slips past the folds, 0 to 1
  wet: number;    // fluid in the chest, and how wet it drags, 0 to 1
  talk: number;   // share of its breaths with a voice in them while it walks
  pace: number;   // breathing rate x this
  soles: [number, number]; // left and right foot: 0 bare, 0.5 rubber, 1 a hard heel
  likes: Partial<Record<Kind, number>>; // what it does with those breaths; anything not named is a rare 0.5
}
/** By body. Anyone not listed gets a voice worked out from the size of the body and its name: see voiceOf. */
export const CAST: Record<string, Voice> = {
  office_worker: { f0: 92, tract: 1.0, rough: 0.3, creak: 0.5, air: 0.5, wet: 0.15, talk: 0.42, pace: 1.0, soles: [0, 1], likes: { groan: 3, hum: 2, sigh: 2, rattle: 1 } },
  nurse: { f0: 172, tract: 1.17, rough: 0.12, creak: 0.35, air: 0.7, wet: 0.1, talk: 0.4, pace: 0.95, soles: [0.45, 0.45], likes: { moan: 4, sigh: 3, hum: 1 } },
  builder: { f0: 64, tract: 0.9, rough: 0.6, creak: 0.3, air: 0.35, wet: 0.2, talk: 0.3, pace: 0.8, soles: [0.8, 0.8], likes: { growl: 3, hum: 3, groan: 1 } },
  farmer: { f0: 108, tract: 0.98, rough: 0.2, creak: 0.95, air: 0.75, wet: 0.35, talk: 0.4, pace: 1.1, soles: [0.5, 0.5], likes: { rattle: 3, groan: 2, sigh: 2 } },
  hoodie_teen: { f0: 136, tract: 1.08, rough: 0.45, creak: 0.25, air: 1.0, wet: 0.2, talk: 0.55, pace: 1.35, soles: [0.4, 0.4], likes: { hiss: 4, growl: 3, moan: 1 } }, // no lips, no nose: it hisses
  hoodie_premium: { f0: 104, tract: 1.03, rough: 0.55, creak: 0.4, air: 0.4, wet: 0.15, talk: 0.45, pace: 1.05, soles: [0.4, 0.4], likes: { groan: 2, growl: 2, moan: 2 } },
  one_arm: { f0: 118, tract: 0.95, rough: 0.75, creak: 0.2, air: 0.6, wet: 0.25, talk: 0.55, pace: 1.2, soles: [0.8, 0.8], likes: { growl: 4, moan: 2, hiss: 1 } },
  mutant_arm: { f0: 78, tract: 0.93, rough: 0.9, creak: 0.35, air: 0.45, wet: 0.55, talk: 0.45, pace: 0.95, soles: [0.8, 0.8], likes: { growl: 3, groan: 3, rattle: 1 } },
  lanky_stalker: { f0: 148, tract: 0.86, rough: 0.05, creak: 0.9, air: 1.0, wet: 0.0, talk: 0.35, pace: 0.7, soles: [0, 0], likes: { hiss: 3, rattle: 4, moan: 1 } }, // a dry, very long throat
  legless: { f0: 122, tract: 1.05, rough: 0.35, creak: 0.55, air: 0.6, wet: 0.9, talk: 0.4, pace: 1.1, soles: [0, 0], likes: { groan: 3, rattle: 2, sigh: 2, moan: 1 } },
  bloated_giant: { f0: 43, tract: 0.74, rough: 0.5, creak: 0.3, air: 0.6, wet: 0.7, talk: 0.45, pace: 0.6, soles: [0.8, 0.8], likes: { groan: 3, growl: 2, hum: 2, sigh: 1 } },
};
const WAYS: Kind[] = ['groan', 'moan', 'growl', 'sigh', 'hum', 'rattle', 'hiss'];
/** The body's own voice: from the list, else pitch and throat by its mass and the rest by chance, always the same for the same name. */
export function voiceOf(name: string, mass: number): Voice {
  const known = CAST[name.replace(/^zombie_/, '')];
  if (known) return known;
  let h = 2166136261; for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const chance = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }, size = 70 / mass;
  return {
    f0: 104 * Math.pow(size, 0.45) * (0.8 + 0.5 * chance()), tract: Math.pow(size, 0.15) * (0.94 + 0.14 * chance()), rough: 0.8 * chance(), creak: chance(), air: 0.3 + 0.6 * chance(), wet: 0.5 * chance(),
    talk: 0.35 + 0.2 * chance(), pace: Math.pow(size, 0.2) * (0.9 + 0.3 * chance()), soles: [0.5, 0.5], likes: Object.fromEntries(WAYS.map((k) => [k, chance() ** 2])),
  };
}

/** First four resonances of the throat for a mouth shape, Hz, and how loud the upper three are beside the first. */
const MOUTH: Record<Vowel, { f: number[]; up: number[] }> = {
  uh: { f: [560, 1130, 2380, 3350], up: [0.75, 0.4, 0.22] }, oh: { f: [450, 820, 2350, 3250], up: [0.8, 0.22, 0.12] }, ah: { f: [730, 1160, 2480, 3450], up: [0.95, 0.55, 0.32] },
  eh: { f: [540, 1720, 2520, 3600], up: [0.7, 0.65, 0.45] }, er: { f: [480, 1240, 1680, 3200], up: [0.7, 0.6, 0.2] }, mm: { f: [270, 980, 2150, 3000], up: [0.2, 0.08, 0.03] },
};
/**
 * What a breath out can be. voice and air: how much of each. pitch: at the start, in the middle and at the end, x its own. from, to: the
 * mouth. long: x the usual length. on, off: share of it spent swelling and dying away. creak: how far it falls apart toward the end.
 */
const KINDS: Record<Kind, { voice: number; air: number; pitch: [number, number, number]; from: Vowel; to: Vowel; long: number; on: number; off: number; creak: number }> = {
  breath: { voice: 0, air: 1, pitch: [1, 1, 1], from: 'uh', to: 'uh', long: 1, on: 0.4, off: 0.55, creak: 0 },
  sigh: { voice: 0.4, air: 1, pitch: [1.18, 0.98, 0.74], from: 'ah', to: 'uh', long: 1.1, on: 0.16, off: 0.7, creak: 0.7 },
  groan: { voice: 1, air: 0.4, pitch: [1.02, 1.08, 0.72], from: 'uh', to: 'oh', long: 1.35, on: 0.22, off: 0.4, creak: 0.8 },
  moan: { voice: 0.9, air: 0.5, pitch: [0.84, 1.26, 0.82], from: 'oh', to: 'ah', long: 1.6, on: 0.35, off: 0.4, creak: 0.35 },
  hum: { voice: 1, air: 0.15, pitch: [0.92, 0.98, 0.84], from: 'mm', to: 'mm', long: 1.15, on: 0.25, off: 0.45, creak: 0.5 },
  growl: { voice: 0.95, air: 0.4, pitch: [0.7, 0.82, 0.64], from: 'er', to: 'eh', long: 1.05, on: 0.12, off: 0.35, creak: 0.5 },
  hiss: { voice: 0.12, air: 1.7, pitch: [1.3, 1.1, 0.9], from: 'eh', to: 'eh', long: 0.9, on: 0.1, off: 0.5, creak: 0 },
  rattle: { voice: 0.6, air: 0.35, pitch: [0.8, 0.72, 0.6], from: 'ah', to: 'uh', long: 1.3, on: 0.2, off: 0.3, creak: 4 }, // nothing but single pulses
  heave: { voice: 1.1, air: 0.7, pitch: [1.0, 1.42, 1.05], from: 'er', to: 'ah', long: 0.8, on: 0.14, off: 0.45, creak: 0.3 },
  strain: { voice: 1, air: 0.3, pitch: [1.16, 1.3, 1.22], from: 'mm', to: 'er', long: 0.75, on: 0.2, off: 0.18, creak: 0.9 },
  oof: { voice: 0.9, air: 1.5, pitch: [1.4, 0.95, 0.62], from: 'oh', to: 'uh', long: 0.42, on: 0.05, off: 0.75, creak: 0.3 },
};
const HARD: Partial<Record<Kind, number>> = { heave: 3, strain: 3, groan: 1, growl: 1 };

type PartKind = 'foot' | 'hand' | 'leg' | 'arm' | 'trunk';
interface Part { index: number; kind: PartKind; air: number; armed: boolean; usual: number; last: number; n: number; peak: number; push: number; rub: number; rest: number }
interface Drag { parts: number[]; power: number; load: number; gain: GainNode; tone: BiquadFilterNode; grain: AudioBufferSourceNode; low: number; high: number; most: number }
interface Breath { kind: Kind; t: number; out: number; gap: number; into: number; rest: number; loud: number; bend: number; shape: number[] }
interface Folds { source: AudioBufferSourceNode; gain: GainNode }

export class Sound {
  events: Record<SoundEvent, number> = { step: 0, hand: 0, fall: 0, knock: 0, hit: 0, voice: 0 };
  /** Called at every sound event with its strength (0 to 1). For a voice, `part` says what it does. */
  heard: ((kind: SoundEvent, strength: number, part: string) => void) | null = null;
  effort = 0; // 0 to 1, smoothed
  private volume: number; private isMuted: boolean;
  private sim!: Sim;
  private parts: Part[] = [];
  private head = { geom: -1, radius: 0, z: NaN, v: 0, rest: 0 };
  private hitWindow = 0; private hitBase = 0; private hitQuiet = 1; private hitRest = 1; private hitWait = -1; private hitPeak = 0;
  private name = ''; private size = 1; private heft = 1;
  private voice: Voice = CAST.office_worker;
  private breath: Breath = { kind: 'breath', t: 0, out: 1, gap: 0.2, into: 0.6, rest: 0.2, loud: 1, bend: 1, shape: [1, 1, 1, 1] };
  private said: Kind[] = []; private talking = 0; // breaths with a voice in a row; below 0: without
  private pull = 0; private usual = 0; private sinceCry = 9; private winded = 0; private jolt = 0; private thud = 0; private near = 9; private low = false; // off its feet; a crawler lives there, so for it this stays false
  private when = 0; // audio time of the physics step being handled

  private ctx: AudioContext | OfflineAudioContext | null = null;
  private offlineTime?:number;
  private get now(){return this.offlineTime??this.ctx?.currentTime??0}
  private noise!: AudioBuffer; private grit!: AudioBuffer; private cloth!: AudioBuffer; private slime!: AudioBuffer; private drift!: AudioBuffer;
  private bus!: GainNode; private monitor!: GainNode; private tap!: MediaStreamAudioDestinationNode;
  private floor!: GainNode; private mouth!: GainNode; private own!: GainNode;
  private floorPan!: PannerNode; private headPan!: PannerNode;
  private drags: Drag[] = [];
  private throat!: { into: GainNode; cracked: GainNode; pitch: GainNode; air: GainNode; wet: GainNode; bubbles: AudioBufferSourceNode; bands: BiquadFilterNode[]; up: GainNode[]; out: GainNode };
  private tone: Folds | null = null; private pulses: Folds | null = null;

  constructor(volume: number, muted: boolean) { this.volume = volume; this.isMuted = muted; }

  get ready() { return this.offlineTime!==undefined || this.ctx?.state === 'running'; }
  /** Schedule the same voices against video time without using a speaker,
   * microphone, media stream or wall clock. */
  static forFilm(ctx:OfflineAudioContext){
    const sound=new Sound(1,false);
    sound.offlineTime=0;
    sound.ctx=ctx;
    sound.build(ctx);
    return sound;
  }
  cue(t:number){
    if(this.offlineTime===undefined||!Number.isFinite(t)||t<this.offlineTime)throw Error('Bad film time');
    this.offlineTime=t;
  }
  get level() { return this.volume; }
  get muted() { return this.isMuted; }
  /** Volume and mute are the listening level only. A recording always gets the sound at full level. */
  setLevel(volume: number, muted = this.isMuted) {
    this.volume = volume; this.isMuted = muted;
    if (this.ctx) this.monitor.gain.setTargetAtTime(muted ? 0 : volume * volume, this.ctx.currentTime, 0.02);
  }

  /** Another zombie, or a fresh start: nothing is mid-air or mid-hit any more. */
  attach(sim: Sim) {
    this.sim = sim;
    this.parts = PARTS.map((p, index) => ({ index, kind: (p === 'trunk' ? p : p.slice(2)) as PartKind, air: 0, armed: false, usual: 0, last: 0, n: 0, peak: 0, push: 0, rub: 0, rest: 0 }));
    this.hitWindow = this.hitBase = 0; this.hitQuiet = this.hitRest = 1; this.hitWait = -1; this.effort = this.pull = this.usual = this.jolt = this.thud = this.winded = 0; this.sinceCry = 9; this.said = []; this.talking = 0;
    for (const d of this.drags) d.power = d.load = 0;
    const m = sim.model, mass = sim.totalMass, letters = m.names as Int8Array, skull = sim.mj.mj_name2id(m, 5, 'head');
    this.head = { geom: skull, radius: skull >= 0 ? (m.geom_size as Float64Array)[3 * skull] : 0, z: NaN, v: 0, rest: 0 };
    let name = ''; for (let i = 0; i < letters.length && letters[i]; i++) name += String.fromCharCode(letters[i]); // a MuJoCo model keeps its own name first
    this.size = clamp(Math.pow(70 / mass, 0.25), 0.5, 1.4); this.heft = clamp(Math.pow(mass / 70, 0.22), 0.75, 1.6);
    if (name !== this.name || !this.tone) { this.name = name; this.voice = voiceOf(name, mass); this.next(); if (this.ctx) this.grow(); }
  }

  /** Browsers only allow this inside a click or key press. */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); return; }
    if (typeof AudioContext === 'undefined') return;
    try { this.build(this.ctx = new AudioContext({ latencyHint: 'interactive' })); } // no sound device, or none allowed: the game and its recordings go on without
    catch (e) { console.warn('No sound:', e); this.ctx?.close().catch(() => {}); this.ctx = this.tone = this.pulses = null; }
  }
  private build(c: AudioContext | OfflineAudioContext) {
    if(this.offlineTime===undefined)c.resume().catch(() => {});
    this.makeGrain();
    const rate = c.sampleRate, gain = (v: number, to?: AudioNode | AudioParam) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to as AudioNode); return n; };
    this.monitor = gain(this.isMuted ? 0 : this.volume * this.volume, c.destination);
    if('createMediaStreamDestination' in c)this.tap = c.createMediaStreamDestination();
    // Loud moments are pressed down first; what is left can never pass the ceiling, however much falls at once. Straight below a third.
    const ceiling = c.createWaveShaper(), curve = new Float32Array(2049), top = 0.6, knee = 0.34;
    for (let i = 0; i < curve.length; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee))); }
    ceiling.curve = curve; ceiling.oversample = '2x'; ceiling.connect(this.monitor); if(this.tap)ceiling.connect(this.tap);
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -20; limit.knee.value = 14; limit.ratio.value = 5; limit.attack.value = 0.003; limit.release.value = 0.2;
    limit.connect(gain(0.5, ceiling)); // the curve covers twice full scale
    this.bus = gain(0.48, limit);
    // A bare hall: short, dull, wider than the source.
    const room = c.createConvolver(), ir = c.createBuffer(2, Math.floor(rate * 1.1), rate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / rate; lp += (Math.random() * 2 - 1 - lp) * (0.5 * Math.exp(-3.2 * t) + 0.04); d[i] = t < 0.011 ? 0 : lp * Math.exp(-5.8 * t); } }
    room.buffer = ir; room.connect(gain(0.55, this.bus));
    const spatial = () => { const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.3; p.rolloffFactor = 0.8; p.connect(this.bus); return p; };
    this.floorPan = spatial(); this.headPan = spatial();
    this.floor = gain(1, this.floorPan); this.floor.connect(gain(0.2, room));
    this.mouth = gain(1, this.headPan); this.mouth.connect(gain(0.14, room));
    this.own = gain(1, this.bus); this.own.connect(gain(0.1, room));

    const loop = (b: AudioBuffer, speed = 1) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = speed; s.start(0, Math.random() * b.duration); return s; };
    const band = (type: BiquadFilterType, f: number, q: number) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const drag = (parts: string[], b: AudioBuffer, type: BiquadFilterType, low: number, high: number, q: number, most: number): Drag => {
      const tone = band(type, low, q), out = gain(0, this.floor), grain = loop(b); grain.connect(tone); tone.connect(out);
      return { parts: PARTS.flatMap((p, i) => (parts.includes(p === 'trunk' ? p : p.slice(2)) ? [i] : [])), power: 0, load: 0, gain: out, tone, grain, low, high, most };
    };
    const trunk = ['leg', 'arm', 'trunk'];
    this.drags = [drag(['foot'], this.grit, 'bandpass', 900, 2100, 0.6, 1), drag(['hand'], this.grit, 'bandpass', 1300, 2600, 0.8, 0.6), drag(trunk, this.cloth, 'bandpass', 420, 1300, 0.5, 1), drag(trunk, this.slime, 'lowpass', 900, 2400, 0.7, 0.75)];

    // Throat: vocal folds (whole beats, and the single pulses they fall apart into), air and fluid, through four resonances and the chest.
    const bands = MOUTH.uh.f.map((f, i) => band('bandpass', f, [5, 8, 11, 12][i])), out = gain(0, this.mouth), up = bands.map((b, i) => { const g = gain(i ? 0 : 1, out); b.connect(g); return g; });
    const into = gain(1), cracked = gain(1, into), pitch = gain(1), air = gain(0), wet = gain(0), chest = band('lowpass', 190, 0.6), hiss = band('highpass', 420, 0.5), bubbles = loop(this.slime, 0.6);
    into.connect(chest); chest.connect(gain(0.1, out)); loop(this.noise, 0.8).connect(hiss); hiss.connect(air); bubbles.connect(wet);
    air.connect(gain(0.04, out)); // some air goes past the resonances
    for (const b of bands) { into.connect(b); air.connect(b); wet.connect(b); }
    const wander = loop(this.drift), flutter = loop(this.drift, 6); wander.connect(gain(0.045, pitch)); flutter.connect(gain(0.018, pitch));
    wander.connect(gain(45, bands[0].frequency)); wander.connect(gain(-80, bands[1].frequency)); flutter.connect(gain(0.16, cracked.gain));
    this.throat = { into, cracked, pitch, air, wet, bubbles, bands, up, out };
    if (this.name) this.grow();
  }

  // ---------- what the sounds are made of, worked out once ----------
  private fill(seconds: number, rate: number, write: (d: Float32Array, n: number) => void, loud = 0.25) {
    const b = this.ctx!.createBuffer(1, Math.floor(seconds * rate), rate), d = b.getChannelData(0); write(d, d.length);
    if (loud) { let mean = 0, sum = 0; for (const x of d) mean += x; mean /= d.length; for (const x of d) sum += (x - mean) ** 2; const k = loud / Math.sqrt(sum / d.length + 1e-12); for (let i = 0; i < d.length; i++) d[i] = (d[i] - mean) * k; }
    return b;
  }
  private makeGrain() {
    const R = 24000, rnd = () => Math.random() * 2 - 1;
    this.noise = this.fill(2, this.ctx!.sampleRate, (d) => { for (let i = 0; i < d.length; i++) d[i] = rnd(); }, 0);
    this.drift = this.fill(8, 8000, (d, n) => { const step = 2400, k = Math.floor(n / step), p = Array.from({ length: k }, rnd); for (let i = 0; i < n; i++) { const a = Math.floor(i / step) % k; d[i] = mix(p[a], p[(a + 1) % k], smooth((i % step) / step)); } }, 0); // a slowly wandering value, -1 to 1
    // Grit under a sole: many small grains, a few big ones. Cloth: noise that catches and lets go with the weave.
    this.grit = this.fill(3, R, (d) => { let g = 0, lp = 0; for (let i = 0; i < d.length; i++) { if (Math.random() < 420 / R) g += 0.2 + 0.9 * Math.random() ** 3; g *= Math.exp(-420 / R); lp += (rnd() - lp) * 0.7; d[i] = lp * (g + 0.06); } });
    this.cloth = this.fill(3, R, (d) => { let g = 0, to = 0, left = 0; for (let i = 0; i < d.length; i++) { if (--left < 0) { left = R * between(0.006, 0.035); to = Math.random() ** 2; } g += (to - g) * 0.006; d[i] = rnd() * (g + 0.06); } });
    // Wet flesh: a dull smear that sticks and slips, and bubbles of all sizes that close, each a beat or three long.
    this.slime = this.fill(4, R, (d, n) => {
      let lp = 0, g = 0, to = 0, left = 0; for (let i = 0; i < n; i++) { if (--left < 0) { left = R * between(0.02, 0.12); to = Math.random() ** 2; } g += (to - g) * 0.002; lp += (rnd() - lp) * 0.16; d[i] = 1.8 * lp * (0.6 * g + 0.22); }
      for (let k = 0; k < 420; k++) { const at = Math.floor(Math.random() * n), f = 230 * Math.pow(6, Math.random()), tau = between(1.2, 3.5) / f, a = 0.9 * Math.random() ** 2, up = between(0.03, 0.14) / tau; for (let i = 0; i < 5 * tau * R; i++) { const t = i / R; d[(at + i) % n] += a * Math.sin(2 * Math.PI * f * t * (1 + up * t)) * Math.exp(-t / tau) * Math.min(t * 900, 1); } }
    });
  }
  /** Vocal folds: a few seconds of single beats, no two of the same length or strength. Air passes while they are open. */
  private beats(f0: number, unsteady: number, rough: number, air: number, open: number) {
    const R = 24000;
    return this.fill(5, R, (d, n) => {
      let wander = 0, growl = 0.5, was = 0;
      for (let at = 0, k = 0; at < n; k++) {
        wander = 0.9 * wander + 0.1 * (Math.random() * 2 - 1); growl = clamp(growl + 0.16 * (Math.random() - 0.5));
        let T = (R / f0) * (1 + unsteady * (0.5 * (Math.random() * 2 - 1) + 1.6 * wander)) * (k % 2 ? 1 + 0.07 * rough * growl : 1); if (n - at < 1.6 * T) T = n - at; // the last beat closes the loop
        const a = (1 - 0.25 * Math.random()) * (k % 2 ? 1 - rough * (0.35 + 0.6 * growl) : 1), up = open * T * 0.8, down = open * T * 0.2;
        for (let i = Math.ceil(at), end = Math.min(at + T, n); i < end; i++) { const p = i - at, flow = p < up ? 0.5 - 0.5 * Math.cos((Math.PI * p) / up) : p < up + down ? Math.cos((0.5 * Math.PI * (p - up)) / down) : 0; const s = a * flow; d[i] = (s - was) * f0 * 0.6 + air * 0.05 * s * (Math.random() * 2 - 1); was = s; }
        at += T;
      }
    });
  }
  /** Gives the throat this zombie's folds. The old ones fade out, so nothing clicks. */
  private grow() {
    const c = this.ctx!, t = this.now, v = this.voice, h = this.throat;
    for (const f of [this.tone, this.pulses]) if (f) { f.gain.gain.cancelScheduledValues(t); f.gain.gain.setTargetAtTime(0, t, 0.015); f.source.stop(t + 0.15); }
    const folds = (b: AudioBuffer, to: AudioNode): Folds => { const source = c.createBufferSource(), gain = c.createGain(); source.buffer = b; source.loop = true; gain.gain.value = 0; source.connect(gain); gain.connect(to); h.pitch.connect(source.playbackRate); source.start(t, Math.random() * b.duration); return { source, gain }; };
    this.tone = folds(this.beats(v.f0, 0.05 + 0.05 * v.creak, v.rough, v.air, 0.62), h.cracked);
    const crack = clamp(v.f0 * 0.3, 16, 44); // beats a second once the voice has fallen apart; each stays 4 ms short
    this.pulses = folds(this.beats(crack, 0.5, 0.5, v.air, 0.0042 * crack), h.into);
  }

  /** The sound track for a recording: before volume and mute. null until unlocked. */
  get stream(): MediaStream | null { return this.ctx ? this.tap?.stream??null : null; }

  // ---------- one-shot sounds ----------
  private burst(to: AudioNode, from: AudioBuffer, type: BiquadFilterType, freq: number, q: number, level: number, length: number, attack = 0.002, delay = 0, fall = 0.5) {
    if (!(level > 0.002)) return;
    const c = this.ctx!, t = this.when + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = from; s.loop = true; s.playbackRate.value = between(0.88, 1.14); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(Math.max(freq * fall, 40), t + length);
    g.gain.value = 0; // not only from t on: a sample let through at full strength before it is a click
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + attack); g.gain.exponentialRampToValueAtTime(1e-4, t + attack + length);
    s.connect(f).connect(g).connect(to); s.start(t, Math.random() * from.duration); s.stop(t + attack + length + 0.01);
  }
  /** The weight behind a blow. Its second partial is what small speakers can still play. */
  private thump(to: AudioNode, freq: number, level: number, length: number, sag = 1) {
    const c = this.ctx!, t = this.when;
    for (const [times, share, long] of [[1, 1, 1], [2.3, 0.4, 0.55]]) {
      const o = c.createOscillator(), g = c.createGain(), end = t + length * long;
      o.frequency.setValueAtTime(freq * times * (1 + 0.25 * sag), t); o.frequency.exponentialRampToValueAtTime(freq * times * (1 - 0.38 * sag), end);
      g.gain.value = 0; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * share, t + 0.004); g.gain.exponentialRampToValueAtTime(1e-4, end);
      o.connect(g).connect(to); o.start(t); o.stop(end + 0.01);
    }
  }
  private report(kind: SoundEvent, strength: number, part: string) { this.events[kind]++; this.heard?.(kind, clamp(strength), part); }

  /** A part of the body has landed. push: what it gave the floor beyond what it was already resting on, as a speed (N s per kg of body). */
  private land(p: Part) {
    const s = this.size * between(0.92, 1.09), h = this.heft * between(0.88, 1.12), edge = clamp((p.peak - 1) / 5), to = this.floor, skid = clamp(Math.sqrt(p.rub / 0.06), 0, 1.4);
    if (p.kind === 'foot' || p.kind === 'hand') {
      const foot = p.kind === 'foot', a = foot ? clamp(0.52 * Math.pow(p.push / 0.42, 0.85), 0.05, 1) : clamp(0.5 * Math.pow(p.push / 0.17, 0.7), 0.04, 0.9);
      this.report(foot ? 'step' : 'hand', a, PARTS[p.index]); if (foot) this.jolt = Math.max(this.jolt, a);
      if (!this.ready) return;
      if (foot) {
        const hard = this.voice.soles[p.index], bare = clamp(1 - 2 * hard);
        this.thump(to, 78 * s, 0.75 * a * h * this.heft, (0.09 + 0.07 * a) / s);
        this.burst(to, this.noise, 'lowpass', (300 + 520 * edge) * s, 0.6, 1.7 * a * h, (0.05 + 0.05 * a) / s);
        this.burst(to, this.noise, 'bandpass', (1900 + 1500 * hard) * between(0.85, 1.15), 0.9, a * hard * (0.35 + 1.1 * edge), 0.016 + 0.014 * (1 - hard)); // the heel
        this.burst(to, this.noise, 'bandpass', 820 * s, 0.55, 1.5 * a * bare * (0.5 + edge), 0.04); // bare flesh slaps
        this.burst(to, this.grit, 'bandpass', (1300 + 1300 * hard) * between(0.85, 1.15), 0.6, 1.5 * skid * (0.35 + a), 0.05 + 0.09 * skid, 0.014, 0.006, 0.7); // the scuff
      } else {
        this.thump(to, 150 * s, 0.4 * a, 0.05);
        this.burst(to, this.noise, 'bandpass', 760 * s, 0.6, 1.9 * a, 0.045);
        this.burst(to, this.noise, 'highpass', 2400, 0.5, 0.22 * a * (0.4 + edge) * (1 - 0.7 * this.voice.wet), 0.018, 0.003);
        this.burst(to, this.slime, 'lowpass', 1500, 0.7, 1.6 * a * this.voice.wet, 0.12, 0.008, 0.012, 0.6);
        this.burst(to, this.grit, 'bandpass', 1700, 0.7, 0.8 * skid * (0.12 + a) * (1 - 0.6 * this.voice.wet), 0.05 + 0.08 * skid, 0.016, 0.006, 0.7);
      }
      return;
    }
    const trunk = p.kind === 'trunk', a = clamp((trunk ? 0.5 : 0.42) * Math.pow(p.push / 0.6, 0.75));
    if (a < 0.17) return;
    this.report(a > 0.35 ? 'fall' : 'knock', a, PARTS[p.index]); this.jolt = Math.max(this.jolt, a); this.thud = Math.max(this.thud, a);
    if (a > 0.4) this.cry('oof', a); // it lands on its own wind
    if (!this.ready) return;
    this.thump(to, (trunk ? 47 : p.kind === 'leg' ? 72 : 98) * s, 1.15 * a * h, (0.13 + 0.16 * a) / s);
    this.burst(to, this.noise, 'lowpass', (trunk ? 260 : 380) * s, 0.5, 2.7 * a * h, (0.09 + 0.13 * a) / s);
    this.burst(to, this.noise, 'bandpass', 640 * s, 0.5, 1.8 * a, 0.055); // flesh
    this.burst(to, this.cloth, 'bandpass', 1150, 0.4, 1.1 * a * (1 - 0.6 * this.voice.wet), 0.2, 0.02, 0.015); // clothes settle after it
    this.burst(to, this.slime, 'lowpass', 1400, 0.7, 2.2 * a * this.voice.wet, 0.22, 0.01, 0.01, 0.6);
    if (p.kind === 'leg') this.bone(0.5 * a, 430 * s);
  }
  /** Bone on concrete: a short, dry knock. */
  private bone(level: number, freq: number) {
    this.thump(this.floor, freq, 0.9 * level, 0.05, 0.12); // one clean knock, heard on small speakers too
    this.burst(this.floor, this.noise, 'bandpass', freq * 2.7, 3, 6 * level, 0.025, 0.001, 0, 0.95);
  }

  /** Frames have stopped coming (tab in the background): fade out whatever is held. The next frame() brings it back. */
  hush() {
    if (!this.ctx) return;
    for (const g of [this.throat.out, ...this.drags.map((s) => s.gain)]) g.gain.setTargetAtTime(0, this.now, 0.05);
  }

  // ---------- driven by the simulation ----------
  /** Once per physics step, after Sim.scanContacts. `ago`: how long before the newest step of this frame it happened, s. */
  step(dt: number, c: ContactReport, ago = 0) {
    const mass = this.sim.totalMass, weight = mass * 9.81;
    if (this.ctx) this.when = Math.max(this.ctx.currentTime, this.ctx.currentTime + 0.02 - ago); // spreads the steps of one frame out again
    for (const p of this.parts) {
      const load = c.load[p.index] / weight, foot = p.kind === 'foot', limb = foot || p.kind === 'hand';
      p.rest -= dt;
      if (p.n === 0 && (limb ? p.armed && load > (foot ? 0.12 : 0.06) : p.rest <= 0 && load - p.usual > 0.4)) { p.armed = false; p.n = 1; p.peak = p.push = p.rub = p.last = 0; if (limb) p.usual = 0; }
      if (p.n > 0) { // gather the blow until the load has passed its peak, 15 to 40 ms, then sound with all of it
        p.peak = Math.max(p.peak, load); p.push += Math.max(load - p.usual, 0) * 9.81 * dt; p.rub += (c.rub[p.index] / mass) * dt;
        if (p.n >= 8 || (p.n >= 3 && load < p.last)) { p.n = 0; p.rest = 0.16; this.land(p); } else p.n++;
      } else if (!limb) p.usual += (load - p.usual) * (dt / 0.09);
      p.last = load;
      if (load < 0.02) { p.air += dt; if (p.air >= 0.05) p.armed = true; } else p.air = 0; // heel and toe chatter is shorter than this
    }
    // The skull: a heavy head on a loose neck, at the moment it reaches the floor.
    const head = this.head;
    if (head.geom >= 0) {
      const z = (this.sim.data.geom_xpos as Float64Array)[3 * head.geom + 2] - head.radius, v = Number.isNaN(head.z) ? 0 : (z - head.z) / dt, fell = Math.min(v, head.v); head.rest -= dt;
      if (z < 0.004 && fell < -0.7 && head.rest <= 0) { const a = clamp(-fell / 4.5, 0.15, 1); head.rest = 0.2; this.thud = Math.max(this.thud, a); this.report('knock', a, 'head'); if (this.ready) { this.bone(a, 520 * this.size); this.thump(this.floor, 125 * this.size, 0.4 * a, 0.06); } }
      head.z = z; head.v = v;
    }
    // Hits on the player: impulse, not peak force, which is a spike one step long.
    const n = Math.hypot(c.pair[0], c.pair[1], c.pair[2]) * dt;
    this.hitWindow = this.hitWindow * Math.exp(-dt / 0.025) + n; this.hitRest += dt;
    if (this.hitWait >= 0) { this.hitPeak = Math.max(this.hitPeak, this.hitWindow); if (--this.hitWait < 0) { this.hit(this.hitPeak - this.hitBase); this.hitRest = 0; this.hitBase = this.hitWindow; } }
    else { // hitBase: the pressing that goes on anyway. Down at once, up over a tenth of a second. The first touch after a pause counts sooner than one more blow in a tussle
      this.hitBase += (this.hitWindow - this.hitBase) * (this.hitWindow < this.hitBase ? 1 : dt / 0.1);
      if (this.hitRest > 0.2 && this.hitWindow - this.hitBase > (this.hitQuiet > 0.12 ? 5 : Math.max(12, 1.2 * this.hitBase))) { this.hitWait = 4; this.hitPeak = this.hitWindow; }
    }
    this.hitQuiet = this.hitWindow > 3 ? Math.max(Math.min(this.hitQuiet, 0.17) - dt, 0) : this.hitQuiet + dt; // a touch has 50 ms to become a blow
    for (const d of this.drags) { let w = 0, f = 0; for (const i of d.parts) { w += c.rub[i]; f += c.load[i]; } d.power += (Math.min(w / mass, 40) - d.power) * (dt / 0.018); d.load += (f / mass - d.load) * (dt / 0.018); }
  }
  private hit(impulse: number) { // N s. Felt in the player's own chest as much as heard
    const a = clamp(Math.pow(impulse / 130, 0.8), 0.05, 1), shove = impulse / this.sim.totalMass; // how loud it is, and what it does to the zombie, m/s
    this.report('hit', a, 'player'); this.jolt = Math.max(this.jolt, a); this.thud = Math.max(this.thud, a); if (shove > 0.6) this.cry('oof', Math.max(a, clamp(shove))); // the giant hardly notices
    if (!this.ready) return;
    this.thump(this.own, 66, 0.5 * a, 0.17);
    this.burst(this.own, this.noise, 'lowpass', 400, 0.6, 1.2 * a, 0.12);
    this.burst(this.floor, this.noise, 'bandpass', 700 * this.size, 0.5, 1.6 * a, 0.08);
    this.burst(this.floor, this.cloth, 'bandpass', 1400, 0.4, 0.9 * a, 0.16, 0.012, 0.01);
  }

  // ---------- breath and voice ----------
  /** The next breath: how long, how deep, and whether there is a voice in it. Never the same thing twice running, no more than three voices in a row unless it is getting up. */
  private next(cry?: Kind, strength = 1) {
    const e = this.effort, v = this.voice, hard = cry === 'heave' || e > (this.low ? 0.33 : 0.52);
    if (cry === 'heave' && this.said.includes('heave')) cry = this.said.includes('strain') ? 'growl' : 'strain';
    let kind: Kind = cry ?? 'breath';
    if (!cry && e > 0.08 && (this.low || this.talking < 3) && Math.random() < (hard ? (this.low ? 0.95 : 0.7) : v.talk * (this.near < 1.8 ? 1.4 : 1) * (this.talking < -1 ? 1.8 : 1))) {
      const list = (hard ? (Object.entries(HARD) as [Kind, number][]) : WAYS.map((k) => [k, v.likes[k] ?? 0.5] as const)).filter(([k]) => k !== this.said[0]).map(([k, w]) => [k, k === this.said[1] ? 0.2 * w : w] as const); // the one before last is unlikely, not barred: three favourites would go round in a ring
      let r = Math.random() * list.reduce((s, [, w]) => s + w, 0); for (const [k, w] of list) if ((r -= w) <= 0) { kind = k; break; }
    }
    if (kind === 'breath') this.talking = Math.min(this.talking, 0) - 1; else { this.talking = Math.max(this.talking, 0) + 1; this.said = [kind, ...this.said].slice(0, 2); }
    const k = KINDS[kind], T = between(0.78, 1.3) / ((0.25 + 0.42 * e) * v.pace); // breathes faster when it works harder
    this.breath = { kind, t: 0, out: Math.min(0.46 * T * k.long * between(0.85, 1.2), 3.4), gap: 0.06 * T, into: 0.3 * T, rest: 0.14 * T, loud: between(0.62, 1.05) * (cry ? 0.6 + 0.5 * strength : 1), bend: between(0.9, 1.13), shape: [0, 0, 0, 0].map(() => between(0.93, 1.07)) };
    if (kind !== 'breath') { this.sinceCry = 0; this.report('voice', clamp((0.3 + e) * this.breath.loud), kind); } // a voice is let finish, unless it is knocked out of him
  }
  /** Something forces the breath out of it now. The run-in and the landing after it both can; one that goes on rocking on the floor has little left to lose. */
  private cry(kind: Kind, strength: number) {
    if (this.effort <= 0.03 || this.sinceCry <= (kind !== 'oof' ? 0.6 : this.said[0] !== 'oof' ? 0.15 : 1.4) || (kind === 'oof' && this.winded > 1.2)) return;
    if (kind === 'oof') this.winded++;
    this.next(kind, strength);
  }

  /**
   * Once per rendered frame. `alive`: time is passing. `working`: a controller drives the motors. floorAt and headAt: where the
   * zombie's body and mouth are, in the listener's frame (right, up, back), m.
   */
  frame(dt: number, alive: boolean, working: boolean, floorAt: { x: number; y: number; z: number }, headAt: { x: number; y: number; z: number }) {
    const b = this.breath;
    if (alive) {
      const e = this.sim.effort(), want = working ? clamp(0.55 * (1 - Math.exp(-e.power / 12)) + 0.45 * clamp((e.hold - 0.1) / 0.3)) : 0; // lying still about 0, walking 0.3, getting up 0.6
      this.effort += (want - this.effort) * (1 - Math.exp(-dt / (want > this.effort ? 0.14 : 0.6)));
      this.pull += (e.power - this.pull) * (1 - Math.exp(-dt / 0.06)); this.usual += (e.power - this.usual) * (1 - Math.exp(-dt / 1.2)); this.sinceCry += dt; this.jolt *= Math.exp(-dt / 0.1); this.thud *= Math.exp(-dt / 0.12); this.winded *= Math.exp(-dt / 10);
      this.near = Math.hypot(headAt.x, headAt.y, headAt.z); this.low = !this.sim.crawler && !this.sim.posture().up; b.t += dt;
      if (b.t >= b.out + b.gap + b.into + b.rest) this.next();
      else if (working && this.sinceCry > 0.9 / this.voice.pace && this.pull > 5 && this.pull > (this.low ? 1.15 * this.usual : 1.5 * this.usual + 1) && (this.sim.crawler || this.low)) { if (Math.random() < (this.sim.crawler ? 0.3 : 0.75)) this.cry('heave', clamp(this.pull / 14)); else this.sinceCry = 0; } // a heave of the whole body: off the floor, or one pull of the crawler in three
    }
    this.renderVoice(alive, floorAt, headAt);
  }

  /** Optional horde monitor. The same throat as solo play, driven by
   * one of the pack's actual calls. No copy of the simulation is needed. */
  rally(id: string, dt: number, start: number, at: { x: number; y: number; z: number }) {
    if (!this.ready || this.isMuted) return;
    if (start > 0) {
      if (id !== this.name || !this.tone) {
        this.name = id; this.voice = voiceOf(id, 70); this.grow();
      }
      this.effort = clamp(start);
      this.next(start > .76 ? 'heave' : 'growl', start);
    }
    this.breath.t += dt;
    this.renderVoice(true, at, at);
  }

  /** One sound for each observed contact event, including a successful
   * defense. No new speaker, and no access to simulation controls. */
  packContact(kind:'hand'|'grip'|'mouth'|'parry'|'shove',damage:number){
    if(!this.ready||this.isMuted)return;
    this.when=this.now;
    const hard=kind==='parry',wet=kind==='mouth',hold=kind==='grip';
    const strength=.23+.69*clamp(damage/12);
    this.thump(this.own,hard?120:hold?83:64,hold?.12:strength*.61,hold?.09:.16);
    this.burst(this.own,wet?this.slime:hold?this.cloth:this.noise,
      'bandpass',hard?1160:hold?900:wet?1380:470,.57,strength*1.2,wet?.18:.105);
    if(!hold)this.burst(this.own,this.cloth,'bandpass',1640,.38,.55,.13,.01,.015);
  }

  private renderVoice(alive: boolean, floorAt: { x: number; y: number; z: number }, headAt: { x: number; y: number; z: number }) {
    if (!this.ready || !this.tone || !this.pulses) return;
    const t = this.now, set = (p: AudioParam, v: number, slow = 0.03) => p.setTargetAtTime(Number.isFinite(v) ? v : 0, t, slow);
    for (const [pan, at] of [[this.floorPan, floorAt], [this.headPan, headAt]] as const) { set(pan.positionX, at.x, 0.015); set(pan.positionY, at.y, 0.015); set(pan.positionZ, at.z, 0.015); }
    this.drags.forEach((d, i) => {
      // soles pushed along the floor have a lower ceiling than a body, and every drag gives way to a blow, or the hiss would drown it
      const slip = d.power / (0.9 * Math.max(d.load, 0.4)), loud = alive ? Math.min(0.75 * Math.pow(Math.max(d.power - 0.04, 0), 0.75), i ? 1.1 : 0.6) * (1 - 0.75 * this.thud) : 0, wet = i === 2 ? 1 - 0.65 * this.voice.wet : i === 3 ? this.voice.wet : 1; // m/s; from W per kg
      set(d.gain.gain, d.most * loud * wet * this.heft, 0.014); set(d.grain.playbackRate, clamp(0.4 + 1.7 * Math.sqrt(slip), 0.4, 2.2) * this.size, 0.025); set(d.tone.frequency, mix(d.low, d.high, clamp(Math.sqrt(slip / 0.7))) * this.size, 0.025);
    });

    const v = this.voice, h = this.throat, now = this.breath, k = KINDS[now.kind], e = alive ? this.effort : 0, x = now.t / now.out, u = (now.t - now.out - now.gap) / now.into;
    const out = x < 1 ? smooth(x / k.on) * smooth((1 - x) / k.off) : 0, into = u > 0 && u < 1 ? Math.sin(Math.PI * u) ** 1.5 : 0, strength = (0.22 + 1.05 * e) * now.loud;
    const bend = x < 0.45 ? mix(k.pitch[0], k.pitch[1], smooth(x / 0.45)) : mix(k.pitch[1], k.pitch[2], smooth((x - 0.45) / 0.55)), pitch = clamp(now.bend * bend * (0.9 + 0.45 * e) * (1 + 0.1 * this.jolt), 0.4, 2.4);
    const apart = clamp(k.creak * (0.25 + v.creak) * (k.creak > 1 ? 1 : smooth((x - 0.4) / 0.6))), voiced = k.voice * out * strength * (1 - 0.35 * this.jolt * (now.kind === 'oof' ? 0 : 1));
    set(h.out.gain, 1.4 * Math.min(1, e * 7), 0.06);                          // no effort, no breath
    set(this.tone.gain.gain, voiced * (1 - apart), 0.018); set(this.pulses.gain.gain, 1.5 * voiced * apart, 0.018);
    set(this.tone.source.playbackRate, pitch, 0.03); set(this.pulses.source.playbackRate, clamp(pitch, 0.5, 1.7), 0.03); // throat.pitch wanders on top
    set(h.air.gain, (0.3 + 0.7 * v.air) * (0.34 * out * k.air * strength + 0.3 * into * (0.2 + e) * now.loud), 0.03);
    set(h.wet.gain, v.wet * (0.55 * out * strength + 0.7 * into * (0.2 + e) * now.loud), 0.04); set(h.bubbles.playbackRate, 0.45 + 0.5 * e, 0.1);
    const a = MOUTH[into ? 'er' : k.from], z = MOUTH[into ? 'er' : k.to], open = into ? 0 : smooth(x), bright = 0.7 + 0.8 * e;
    h.bands.forEach((f, i) => { set(f.frequency, mix(a.f[i], z.f[i], open) * v.tract * now.shape[i] * (into ? 1.1 : 1), 0.05); if (i) set(h.up[i].gain, mix(a.up[i - 1], z.up[i - 1], open) * (i > 1 ? bright : 1), 0.05); });
  }
}

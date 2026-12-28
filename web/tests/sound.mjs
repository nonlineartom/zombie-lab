// The sound engine against the real solver, without ears: it listens to what the engine asks of the audio graph, not to the result.
//   node tests/sound.mjs
// Every event has its cause in the contacts, the drag follows the sliding, the voice follows the effort and does not repeat itself, every zombie
// has its own throat, nothing that reaches the audio graph is out of range, and a frame costs well under a millisecond.
import loadMujoco from '@mujoco/mujoco';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { Policy } from '../src/policy.ts';
import { PARTS, Sim } from '../src/sim.ts';
import { CAST, Sound, voiceOf } from '../src/sound.ts';
import { SpeedRequest, Traits } from '../src/traits.ts';

const mj = await loadMujoco(), root = new URL('../../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
const spec = JSON.parse(read('spec/controller_spec.json')), people = JSON.parse(read('model/characters.json')), P = spec.player;
let seed = 7; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
let failed = 0; const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); failed += !ok; };

// ---------- an audio graph that only takes notes ----------
let clock = 0, bad = []; const made = { sources: 0, open: 0 };
const number = (what, v, lo = -Infinity, hi = Infinity) => { if (!Number.isFinite(v) || v < lo || v > hi) bad.push(`${what} = ${v}`); };
class Param {
  constructor(v = 0) { this.v = v; } get value() { return this.v; } set value(v) { number('value', v); this.v = v; }
  setTargetAtTime(v, t, c) { number('target', v); number('time', t, 0); number('time constant', c, 1e-4); this.v = v; } setValueAtTime(v, t) { number('value', v); number('time', t, 0); if (v === 0 && this.v) bad.push('a sound that opens at full strength for a sample: a click'); this.v = v; }
  linearRampToValueAtTime(v, t) { number('ramp', v); number('time', t, 0); } exponentialRampToValueAtTime(v, t) { number('exponential ramp', v, 1e-9); number('time', t, 0); } cancelScheduledValues() {}
}
class Node_ { constructor(kind) { this.kind = kind; for (const k of ['gain', 'frequency', 'Q', 'playbackRate', 'detune', 'positionX', 'positionY', 'positionZ', 'threshold', 'knee', 'ratio', 'attack', 'release']) this[k] = new Param(); } connect(to) { return to; } disconnect() {} start(t = 0) { number('start', t, 0); made.sources++; } stop(t) { number('stop', t, clock); } }
globalThis.AudioContext = class {
  sampleRate = 48000; state = 'running'; destination = new Node_('out'); get currentTime() { return clock; } resume() { return Promise.resolve(); }
  createBuffer(n, len, rate) { const d = Array.from({ length: n }, () => new Float32Array(len)); return { duration: len / rate, sampleRate: rate, getChannelData: (i) => d[i], data: d }; } createMediaStreamDestination() { return Object.assign(new Node_('tap'), { stream: {} }); }
};
class Gain extends Node_ { constructor() { super('Gain'); this.gain.v = 1; } } // as a real one does
for (const k of ['WaveShaper', 'DynamicsCompressor', 'Convolver', 'Panner', 'BufferSource', 'BiquadFilter', 'Oscillator']) AudioContext.prototype[`create${k}`] = () => new Node_(k);
AudioContext.prototype.createGain = () => new Gain();

/** The controller the page gives this body (gait.mjs and acceptance.mjs choose the same way). */
function bundleFor(body) {
  const at = (id) => new URL(`bundles/${id}/policy.json`, root), all = readdirSync(new URL('bundles/', root)).filter((id) => existsSync(at(id)) && !existsSync(new URL(`bundles/${id}/HIDDEN`, root)));
  const drives = (id) => { const b = JSON.parse(readFileSync(at(id), 'utf8')); return b.obs_version === 2 && b.bodies?.includes(body) ? b : null; };
  return drives('current') ?? all.map(drives).filter(Boolean).sort((a, b) => (a.meta.exported < b.meta.exported ? 1 : -1))[0];
}
const corr = (a, b) => { const m = (x) => x.reduce((s, v) => s + v, 0) / x.length, p = m(a), q = m(b); let u = 0, v = 0, w = 0; a.forEach((x, i) => { u += (x - p) * (b[i] - q); v += (x - p) ** 2; w += (b[i] - q) ** 2; }); return u / Math.sqrt(v * w + 1e-12); };

/** Plays a scene at 60 pictures a second. push: the player runs in after 2.5 s and presses on until it is down, then clears off. */
function play(body, seconds, { push = false, dist = 4, limp = false } = {}) {
  const bundle = bundleFor(body), policy = new Policy(bundle), sim = new Sim(mj, read(`model/bodies/${body}.xml`), spec, policy.simOptions), traits = new Traits(bundle, new URLSearchParams(), people);
  traits.fit(sim, body); traits.apply(sim); sim.reset(dist, 0);
  const sound = new Sound(0.8, false), request = new SpeedRequest(), zero = new Float32Array(sim.nAct), log = [], events = [], cost = [];
  sound.attach(sim); sound.unlock(); sound.attach(sim); let t = 0, i = 0, acc = 0, fell = -1; const G = sim.totalMass * 9.81;
  sound.heard = (kind, strength, part) => events.push({ t, kind, strength, part });
  const recent = [], skull = mj.mj_name2id(sim.model, 5, 'head'), skulls = []; let gap = 1; // how far the skull is off the floor, m, and every time it came down on it
  for (let k = 0; k < seconds * 60; k++) {
    clock += 1 / 60; acc += 1 / 60; let ms = 0, slide = 0, n60 = 0;
    while (acc >= sim.dt) {
      acc -= sim.dt; if (i++ % sim.substeps === 0) sim.setAction(limp ? zero : sim.stir(policy.act(sim.observe(request.next(traits.values.speed, traits.values.lurch, spec.control_dt)))));
      const [px, py] = sim.playerXY(), [zx, zy] = sim.pelvisPos(), d = Math.hypot(px - zx, py - zy) || 1, dir = push && t > 2.5 && fell < 0 ? 1 : push && fell >= 0 && d < 3 ? -1 : 0;
      sim.step(((zx - px) / d) * dir * P.run_speed, ((zy - py) / d) * dir * P.run_speed, P.run_force_cap); t += sim.dt;
      const c = sim.scanContacts(); if (fell < 0 && !sim.crawler && sim.posture().low) fell = t;
      for (let j = 4; j < PARTS.length; j++) slide += c.rub[j] / sim.totalMass; n60++;
      const g = sim.data.geom_xpos[3 * skull + 2] - sim.model.geom_size[3 * skull]; if (g < 0.004 && gap >= 0.004 && (g - gap) / sim.dt < -1) skulls.push(t); gap = g;
      recent.push({ t, load: Array.from(c.load, (x) => x / G), pair: Math.hypot(...c.pair) }); if (recent.length > 12) recent.shift();
      const n = events.length, a = performance.now(); sound.step(sim.dt, c, acc); ms += performance.now() - a; for (const e of events.slice(n)) { e.why = recent.slice(); e.skull = gap; }
    }
    const a = performance.now(); sound.frame(1 / 60, true, !limp, { x: 0, y: -1, z: -2 }, { x: 0, y: 0, z: -2 }); ms += performance.now() - a; cost.push(ms);
    log.push({ t, effort: sound.effort, slide: slide / Math.max(n60, 1), drag: sound.drags.map((d) => d.gain.gain.v), voice: sound.tone.gain.gain.v + sound.pulses.gain.gain.v, out: sound.throat.out.gain.v, up: sim.posture().up, down: fell > 0 && t > fell });
  }
  cost.sort((a, b) => a - b); const r = { sound, sim, events, log, fell, skulls, ms: cost.reduce((a, b) => a + b, 0) / cost.length, worst: cost[Math.floor(cost.length * 0.99)] };
  return r;
}

// ---------- a voice of its own ----------
const bodies = readdirSync(new URL('model/bodies/', root)).filter((f) => f.endsWith('.xml')).map((f) => f.slice(0, -4)), voices = [];
for (const body of bodies) { const sim = new Sim(mj, read(`model/bodies/${body}.xml`), spec, { obsVersion: 2 }), s = new Sound(1, false); s.attach(sim); voices.push([body, s.voice, sim.totalMass]); sim.dispose(); }
const known = voices.filter(([b]) => CAST[b]), pitches = known.map(([, v]) => v.f0);
check(known.length >= 10 && known.every(([b, v]) => v === CAST[b]), `the body's own name finds its voice: ${known.map(([b, v]) => `${b} ${v.f0} Hz`).join(', ')}`);
check(new Set(pitches).size === pitches.length, 'no two of them share a pitch');
const heavy = voices.reduce((a, b) => (b[2] > a[2] ? b : a)); check(pitches.every((f) => f >= heavy[1].f0), `the heaviest, ${heavy[0]}, is the lowest`);
const a = voiceOf('zombie_nobody', 70), b = voiceOf('zombie_nobody', 70), c = voiceOf('zombie_somebody', 70), giant = voiceOf('zombie_nobody', 400);
check(JSON.stringify(a) === JSON.stringify(b) && a.f0 !== c.f0 && giant.f0 < a.f0 && Object.values(a).flat().every((v) => typeof v === 'object' || Number.isFinite(v)), `a body nobody cast gets one by size and name: ${a.f0.toFixed(0)} Hz, another ${c.f0.toFixed(0)} Hz, at 400 kg ${giant.f0.toFixed(0)} Hz`);

// ---------- walking, falling, getting up ----------
const voiced = (r) => r.events.filter((e) => e.kind === 'voice');
let heads = 0; // skulls that came down in this section: one of the two zombies has to land on his head, or the check below proves nothing
for (const body of ['office_worker', 'nurse', 'farmer']) {
  const r = play(body, 26, { push: true }), of = (k) => r.events.filter((e) => e.kind === k), steps = of('step');
  const caused = steps.filter((e) => e.why.some((s) => s.load[PARTS.indexOf(e.part)] > 0.12) && e.why.some((s) => s.load[PARTS.indexOf(e.part)] < 0.02 || s.t > e.t - 0.02));
  check(steps.length > 15 && caused.length === steps.length, `${body}: ${steps.length} footfalls, every one a foot taking load within the last 60 ms`);
  const q = steps.map((e) => e.strength).sort((x, y) => x - y); check(q.at(-1) > 1.6 * q[Math.floor(q.length * 0.1)], `${body}: they are not all alike: strength ${q[Math.floor(q.length * 0.1)].toFixed(2)} to ${q.at(-1).toFixed(2)}`);
  check(r.fell > 0 && of('hit').length > 0 && of('hit')[0].t < r.fell && of('hit')[0].why.some((s) => s.pair > 500), `${body}: run into (heard as a hit), down at ${r.fell.toFixed(1)} s`);
  const land = [...of('fall'), ...of('knock')].filter((e) => Math.abs(e.t - r.fell) < 1.2); check(land.some((e) => e.kind === 'fall') || land.length >= 4, `${body}: the body lands part by part: ${land.map((e) => `${e.part} ${e.strength.toFixed(2)}`).join(', ')}`);
  const knocks = of('knock').filter((e) => e.part === 'head'), first = r.skulls.filter((x, i, l) => !i || x - l[i - 1] > 0.25); // one knock for a skull that bounces
  heads += first.length; check(first.every((x) => knocks.some((e) => Math.abs(e.t - x) < 0.02)) && knocks.every((e) => e.skull < 0.01), `${body}: the skull comes down ${first.length} times and is heard each time, never off the floor (${knocks.length} knocks)`);
  const walk = r.log.filter((l) => l.t > 1 && l.t < 2.4), rise = r.log.filter((l) => l.down && !l.up && l.t < r.fell + 6), mean = (x, k) => x.reduce((s, l) => s + l[k], 0) / x.length;
  check(mean(rise, 'effort') > 1.2 * mean(walk, 'effort'), `${body}: getting up is harder than walking, effort ${mean(rise, 'effort').toFixed(2)} against ${mean(walk, 'effort').toFixed(2)}`);
  const v = voiced(r), low = v.filter((e) => e.t > 2.5 && e.t < r.fell + 6).map((e) => e.part); check(low.some((k) => ['oof', 'heave', 'strain'].includes(k)), `${body}: and it can be heard: ${v.map((e) => `${e.part} ${e.t.toFixed(1)}`).join(', ')}`);
  check(v.every((e, i) => !i || e.part !== v[i - 1].part || e.part === 'oof'), `${body}: never the same voice twice running`);
  check(r.ms < 0.5 && r.worst < 1.5, `${body}: ${r.ms.toFixed(3)} ms a frame on average, ${r.worst.toFixed(2)} ms at the 99th percentile (graph not included)`); r.sim.dispose();
}
check(heads > 0, `a skull did come down in these falls (${heads} times), so the knock was tested`);

// ---------- the crawler ----------
{
  const r = play('legless', 24, { dist: 6 }), log = r.log.filter((l) => l.t > 2), smooth = (x) => x.map((_, i) => { const w = x.slice(Math.max(i - 5, 0), i + 1); return w.reduce((s, v) => s + v, 0) / w.length; });
  const cc = corr(smooth(log.map((l) => Math.sqrt(l.slide))), log.map((l) => l.drag[3])), q = log.map((l) => l.drag[3]).sort((x, y) => x - y);
  check(cc > 0.7 && q[Math.floor(q.length * 0.9)] > 3 * q[Math.floor(q.length * 0.2)], `legless: the wet drag follows the sliding of its belly, r = ${cc.toFixed(2)}, and dies between pulls (${q[Math.floor(q.length * 0.2)].toFixed(3)} against ${q[Math.floor(q.length * 0.9)].toFixed(3)})`);
  check(r.events.filter((e) => e.kind === 'hand').length > 20 && !r.events.some((e) => e.kind === 'step'), `legless: ${r.events.filter((e) => e.kind === 'hand').length} hands on the floor and no footstep`); r.sim.dispose();
}

// ---------- blow after blow ----------
{
  const sim = new Sim(mj, read('model/bodies/nurse.xml'), spec, { obsVersion: 2 }), s = new Sound(1, false); let hits = []; s.attach(sim); s.unlock(); s.heard = (kind, strength, part) => { if (kind === 'hit' || part === 'oof') hits.push([kind === 'hit' ? 'hit' : part, strength]); };
  /** force(t) in N between player and zombie, for some seconds. */
  const press = (seconds, force) => { hits = []; const c = { pair: [0, 0, 0], pairContacts: 1, load: new Float64Array(PARTS.length), rub: new Float64Array(PARTS.length) }; for (let i = 0; i < seconds * 200; i++) { c.pair[0] = force(i / 200); s.step(0.005, c, 0); s.effort = 0.4; if (i % 3 === 0) { clock += 0.015; s.frame(0.015, true, true, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: -1 }); s.effort = 0.4; } } return hits.filter(([k]) => k === 'hit'); };
  const blow = (t, at, N = 2500, long = 0.03) => (t >= at && t < at + long ? N : 0);
  let h = press(1.5, (t) => blow(t, 0.3) + blow(t, 0.6)); check(h.length === 2 && h.every(([, a]) => a > 0.3), `two blows 0.3 s apart are two sounds (${h.map(([, a]) => a.toFixed(2)).join(', ')})`);
  h = press(2, (t) => 400 + blow(t, 1)); check(h.length === 2 && h[1][1] > 0.3, `a blow while it leans on the player already is heard (${h.map(([, a]) => a.toFixed(2)).join(', ')})`);
  h = press(1.5, (t) => (t < 0.3 ? 0 : Math.min((t - 0.3) * 30000, 900))); check(h.length === 1, `one that builds up over 30 ms is heard, once (${h.length})`);
  h = press(4, (t) => (t < 0.3 ? 0 : 500 + 150 * Math.sin(40 * t))); check(h.length === 1, `leaning on is not a row of blows (${h.length})`);
  hits = []; press(12, (t) => blow(t % 1.5, 0.2, 4000)); const gasps = hits.filter(([k]) => k === 'oof').length; check(hits.length - gasps === 8 && gasps >= 2 && gasps <= 4, `eight blows in twelve seconds knock the wind out of it ${gasps} times, not eight`); sim.dispose();
}

// ---------- no sound allowed, or none there ----------
{
  const real = globalThis.AudioContext, sim = new Sim(mj, read('model/bodies/nurse.xml'), spec, { obsVersion: 2 }), warn = console.warn, trouble = []; console.warn = () => {}; process.on('unhandledRejection', (e) => trouble.push(e.message));
  const cases = { 'no such thing': undefined, 'no device': class { constructor() { throw new Error('no device'); } }, 'breaks half way': class extends real { createConvolver() { throw new Error('no convolver'); } close() { return Promise.resolve(); } }, 'never allowed': class extends real { state = 'suspended'; resume() { return Promise.reject(new Error('not allowed')); } } };
  for (const [name, C] of Object.entries(cases)) {
    globalThis.AudioContext = C; let error = ''; try { const s = new Sound(1, false); s.attach(sim); for (let i = 0; i < 2; i++) { s.unlock(); s.setLevel(0.5, !i); s.step(0.005, sim.scanContacts(), 0); s.frame(0.016, true, true, { x: 0, y: 0, z: -1 }, { x: 0, y: 0, z: -1 }); s.hush(); s.attach(sim); } if (s.ready) error = 'says it is ready'; } catch (e) { error = e.message; }
    await new Promise((ok) => setTimeout(ok, 5)); check(!error && !trouble.length, `${name}: the game goes on in silence ${error}${trouble}`);
  }
  globalThis.AudioContext = real; console.warn = warn; sim.dispose();
}

// ---------- a body with no one in it ----------
{
  const r = play('farmer', 8, { limp: true }), end = r.log.slice(-60);
  const loudest = Math.max(...end.map((l) => l.out)), moving = Math.max(...end.flatMap((l) => l.drag)); check(!voiced(r).length && loudest < 1e-3 && moving < 0.05, `no controller, no effort, no breath: a dead body lies silent (voices ${voiced(r).length}, throat ${loudest.toFixed(4)}, drag ${moving.toFixed(3)})`);
  r.sound.hush(); r.sound.setLevel(0.5, true); r.sound.setLevel(0.5, false); r.sim.dispose();
}
const other = new Sim(mj, read('model/bodies/bloated_giant.xml'), spec, { obsVersion: 2 }), swap = new Sound(1, false); swap.unlock(); swap.attach(other); const next = new Sim(mj, read('model/bodies/nurse.xml'), spec, { obsVersion: 2 }), t1 = performance.now(); swap.attach(next); const took = performance.now() - t1;
check(swap.voice === CAST.nurse && took < 60, `another zombie takes over: new vocal folds in ${took.toFixed(0)} ms`); other.dispose(); next.dispose();
check(!bad.length, `nothing out of range reached the audio graph${bad.length ? `: ${[...new Set(bad)].slice(0, 6).join('; ')}` : ''} (${made.sources} sources started)`);
console.log('This checks causes and numbers. Whether it sounds right takes a person with ears.');
process.exit(failed ? 1 : 0);

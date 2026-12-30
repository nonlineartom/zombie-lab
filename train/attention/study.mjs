// Headless district experiment only. Run from repository root with Node 26.
// The imported crowd, its learned steering and contact solver stay unchanged.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {CrowdFlow} from '../../web/src/crowdFlow.ts';
import {liveHunt} from '../../web/src/huntPolicy.ts';

export const N = 48;
export const seeds = [173, 241, 862];

export function loadScorer(folder, seed) {
  const data = JSON.parse(readFileSync(join(folder, 'score-' + seed + '.json'), 'utf8'));
  assert.equal(data.seed, seed);
  const {weights} = data;
  const shape = [22, 32, 16, 1];
  assert.equal(weights.length, 3);
  for (const [i, [w, b]] of weights.entries()) {
    assert.equal(b.length, shape[i + 1]);
    assert.equal(w.length, b.length);
    assert(b.every(Number.isFinite) && w.every(row => row.length === shape[i] && row.every(Number.isFinite)));
  }
  const buffers = shape.slice(1).map(n => new Float64Array(n));
  function run(x) {
    for (let l = 0; l < weights.length; l++) {
      const [w, b] = weights[l], y = buffers[l];
      for (let i = 0; i < w.length; i++) {
        let v = b[i];
        for (let j = 0; j < w[i].length; j++) v += x[j] * w[i][j];
        y[i] = l === 2 ? 1 / (1 + Math.exp(-v)) : Math.tanh(v);
      }
      x = y;
    }
    assert(Number.isFinite(x[0]));
    return x[0];
  }
  for (let i = 0; i < data.x.length; i++) assert(Math.abs(run(data.x[i]) - data.score[i]) < 1e-5);
  return run;
}

const stream = s => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
const noise = rng => rng() + rng() + rng() - 1.5;
const shuffled = [5, 9, 1, 8, 0, 3, 7, 2, 6, 4, 10];
const none = Array(15).fill(0);
export const conditions = ['silent', 'fixed', 'shuffled', 'moving', 'latestOnly', 'noTraffic'];

// The candidate generator supplies observations. A score alone chooses which
// one to route towards. The noise and urgency streams are identical in all arms.
export function trial(seed, mode, score, tx, lateral = 0, record = false, social = undefined) {
  assert(conditions.includes(mode));
  const rng = stream(seed * 139487 + 400), sign = seed % 2 ? 1 : -1;
  const f = new CrowdFlow(N, seed, [], true, true, true, true, 50, 'fever',
    liveHunt({mix: 'wild'}, undefined, undefined, 'district'));
  const swarm = f.swarm, flock = swarm.flock;
  const ex = 1 + 2 * rng(), ey = sign * (6.1 + 1.7 * rng()), length = 8 + 2 * rng();
  const path = Array.from({length: 11}, (_, i) => {
    const k = mode === 'fixed' ? 10 : mode === 'shuffled' ? shuffled[i] : i;
    return [ex + length * (1 - k / 10), ey];
  });
  const urgency = [], history = [];
  for (let j = 0; j < N; j++) {
    f.adopt(j, (j % 8 - 3.5) * 1.36 + .10 * noise(rng),
      (Math.floor(j / 8) - 2.5) * 1.36 + .10 * noise(rng), 0, 0, (rng() - .5) * .6, rng());
    urgency.push(rng());
    history.push(path.map(([x, y]) => [x + noise(rng) * .42, y + noise(rng) * .42]));
  }

  function occupancy(i, x, y) {
    if (mode === 'noTraffic') return 0;
    const ax = f.x[i], ay = f.y[i], u = x - ax, v = y - ay, r = Math.max(.1, Math.hypot(u, v));
    let m = 0;
    for (let j = 0; j < N; j++) {
      if (i === j) continue;
      const dx = f.x[j] - ax, dy = f.y[j] - ay;
      const along = (dx * u + dy * v) / r, side = Math.abs(dx * v - dy * u) / r;
      if (along > 0 && along < Math.min(r, 3.5) && side < .95) m += 1 - .5 * side;
    }
    return Math.min(1, .28 * m);
  }

  let tick = 0;
  const chosenInSight = new Uint8Array(N), lost = new Uint8Array(N);
  const streak = new Uint8Array(N), sustained = new Uint8Array(N), last = new Int32Array(N).fill(-10);
  const flips = new Uint8Array(N), previous = new Int8Array(N).fill(-1);
  const original = swarm.choose.bind(swarm);
  // Instance-local experimental adapter, installed only in this process.
  // This targets the private method in Swarm at the exact tested revision.
  swarm.choose = (i, a, speed) => {
    const k = Math.floor((tick - 40) / 8);
    // Only the teacher preparing offline examples may score a sound that this
    // walker cannot hear. The social policy runs even during complete silence.
    const indirect = social && !social.receives[i];
    const follow = teacher => social.step(i, f, flock, teacher, () => original(i, a, speed));
    if (mode === 'silent' || k < 0 || k > 10 || (indirect && !social.collect)) {
      return indirect ? follow(null) : original(i, a, speed);
    }
    const h = history[i], [bx, by] = h[k], ax = flock.goalX[i], ay = flock.goalY[i];
    const seen = flock.seen[i];
    if (!seen) lost[i] = 1;
    const distance = (x, y) => Math.hypot(f.x[i] - x, f.y[i] - y);
    const common = (x, y) => [
      Math.min(1, distance(x, y) / 20), occupancy(i, x, y),
      Math.max(.55, Math.min(speed, 1.5)) / 1.5, urgency[i],
    ];
    const deltas = [], known = [];
    for (let j = k - 4; j <= k; j++) {
      known.push(+(j > 0));
      for (let m = 0; m < 2; m++) {
        deltas.push(j < 1 ? 0 : Math.max(-1, Math.min(1, (h[j][m] - h[j - 1][m]) * .5)));
      }
    }
    const span = mode === 'latestOnly' ? none : known.concat(deltas);
    const vision = score([seen, 0, 0, ...common(ax, ay), ...none]);
    // Synthetic inspection makes an empty cue identifiable within 1.4 m.
    const sound = score([0, +(distance(bx, by) < 1.4), 1, ...common(bx, by), ...span]);
    if (indirect) return follow(sound > vision ? [bx, by] : null);
    const choice = +(sound > vision);
    if (previous[i] >= 0 && choice !== previous[i]) flips[i]++;
    previous[i] = choice;
    // Six consecutive 5 Hz choices span a full second, with sight at each one.
    streak[i] = choice && seen ? (last[i] + 4 === tick ? 1 + streak[i] : 1) : 0;
    last[i] = tick;
    if (streak[i] >= 6) sustained[i] = 1;
    if (!choice) return original(i, a, speed);
    if (seen) chosenInSight[i] = 1;

    // A new hearing supplies a position, not a target velocity. Never publish
    // it as a visual sighting, or overwrite the observer's original memory.
    const vx = flock.trackX[i], vy = flock.trackY[i], confidence = flock.confidence[i];
    flock.goalX[i] = bx;
    flock.goalY[i] = by;
    flock.trackX[i] = flock.trackY[i] = 0;
    flock.confidence[i] = 1;
    try {
      return original(i, a, speed);
    } finally {
      flock.goalX[i] = ax;
      flock.goalY[i] = ay;
      flock.trackX[i] = vx;
      flock.trackY[i] = vy;
      flock.confidence[i] = confidence;
    }
  };

  // Half the runs are reflected. The moving target starts to cross at 2 s.
  const frames = [];
  const targetY = t => sign * lateral * Math.max(0, (t - 40) * .05);
  const snapshot = () => Array.from(f.x, (x, i) => {
    const y = f.y[i];
    assert(Number.isFinite(x + y));
    return {
      x, y: y * sign, seen: flock.seen[i],
      target: Math.hypot(x - tx, y - targetY(tick)), cue: Math.hypot(x - ex, y - ey),
    };
  });
  let start, mid;
  for (tick = 0; tick < 220; tick++) {
    if (record && tick % 4 === 0) frames.push(snapshot());
    if (tick === 40) start = snapshot();
    if (tick === 128) mid = snapshot();
    social?.prepare(f, tick);
    f.step(.05, tx, targetY(tick + 1));
  }
  const end = snapshot();
  if (record) frames.push(end);
  return {start, mid, end, chosenInSight, lost, sustained, flips, path: path.map(([x, y]) => [x, y * sign]), frames};
}

export function compare(mute, run) {
  assert.deepEqual(run.start, mute.start);
  const diverted = [], seeing = [], uninterrupted = [];
  let late = 0;
  for (let i = 0; i < N; i++) {
    late += run.end[i].target - mute.end[i].target;
    const p = run.mid[i], ref = mute.mid[i];
    if (ref.cue - p.cue < 1 || p.target - ref.target < .5) continue;
    diverted.push(i);
    if (run.chosenInSight[i]) {
      seeing.push(i);
      if (!run.lost[i]) uninterrupted.push(i);
    }
  }
  const count = a => a.reduce((total, x) => total + x, 0);
  return {
    diverted, seeing, uninterrupted, extraDistanceAt11s: late / N,
    anyVisible: count(run.chosenInSight), sustained: count(run.sustained), flips: count(run.flips),
  };
}

export function scenes() {
  const base = ['fixed', 'shuffled', 'moving'];
  return [
    {name: 'near', offset: 25700, tx: 8, lateral: 0, modes: base},
    {name: 'middle', offset: 25700, tx: 10.5, lateral: 0, modes: base},
    {name: 'far', offset: 25700, tx: 13, lateral: 0, modes: [...base, 'latestOnly', 'noTraffic']},
    {name: 'across', offset: 51600, tx: 13, lateral: 1.1, modes: base},
    {name: 'away', offset: 51600, tx: 13, lateral: -1.1, modes: base},
  ];
}

function main() {
  const {values: {weights, out, runs}} = parseArgs({options: {
    weights: {type: 'string', default: 'evidence/hunt/attention'},
    out: {type: 'string'}, runs: {type: 'string', default: '80'},
  }});
  assert(out, 'Specify a fresh output folder with --out');
  const n = Number(runs);
  assert(Number.isSafeInteger(n) && n > 0 && n <= 80);
  mkdirSync(out);
  for (const seed of seeds) {
    const score = loadScorer(weights, seed);
    for (const scene of scenes()) {
      const {tx, lateral, name, modes, offset} = scene;
      const values = [];
      for (let j = 0; j < n; j++) {
        const mute = trial(j + offset, 'silent', score, tx, lateral);
        assert(mute.start.every(p => p.seen));
        const row = modes.map(mode => {
          const run = trial(j + offset, mode, score, tx, lateral);
          const stats = compare(mute, run);
          return [stats.diverted.length, stats.seeing.length, stats.uninterrupted.length,
            +stats.extraDistanceAt11s.toFixed(5), stats.anyVisible, stats.sustained, stats.flips];
        });
        values.push(row);
      }
      const header = {seed, ...scene, n, size: N, metrics: [
        'diverted', 'chosenWhileVisible', 'sawAtEveryDecision', 'extraDistanceAt11s',
        'anyVisibleChoice', 'oneSecondVisibleChoice', 'totalSwitches',
      ]};
      writeFileSync(join(out, name + '-' + seed + '.json'), JSON.stringify({...header, values}) + '\n');
      console.log(name, seed, n);
    }
  }
}

if (import.meta.main) main();

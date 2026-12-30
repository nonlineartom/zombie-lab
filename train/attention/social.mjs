// Pair silence and noise within every model. All counts refer to the same
// individuals. Off, pose and plan differ only in the extra local observer.
import assert from 'node:assert/strict';
import {writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {trial, loadScorer, compare, N, seeds} from './study.mjs';
import {mask, socialProbe} from './peers.mjs';
import {observer} from './read.mjs';

const {values: {folder, out, runs, only, feedback}} = parseArgs({options: {
  folder: {type: 'string', default: 'evidence/hunt/attention'},
  feedback: {type: 'boolean', default: false},
  out: {type: 'string'}, runs: {type: 'string', default: '96'}, only: {type: 'string'},
}});
const n = Number(runs);
assert(out && Number.isSafeInteger(n) && n > 0 && n <= 96);
const scorers = seeds.map(s => loadScorer(folder, s));
const firstSeed = feedback ? 95300 : 82000;
const conditions = feedback ? [
  {name: 'off', predictor: null},
  {name: 'plan', predictor: observer(join(folder, 'plan.json'))},
  {name: 'refit', predictor: observer(join(folder, 'refit.json'))},
  {name: 'cautious', predictor: observer(join(folder, 'cautious.json'))},
] : [
  {name: 'off', predictor: null},
  {name: 'pose', predictor: observer(join(folder, 'pose.json'))},
  {name: 'plan', predictor: observer(join(folder, 'plan.json'))},
];
const cases = [
  {name: 'quarter', count: 12},
  {name: 'sparse', count: 6},
  {name: 'half', count: 24},
  {name: 'still', count: 12, mode: 'fixed'},
  {name: 'jumble', count: 12, mode: 'shuffled'},
  {name: 'near', count: 12, tx: 8},
  {name: 'cluster', count: 12, cluster: true},
  {name: 'cross', count: 12, lateral: 1.1},
  {name: 'opposite', count: 12, lateral: -1.1},
];
assert(!only || cases.some(s => s.name === only));
const sum = (a, fn) => a.reduce((s, x, i) => s + Number(fn(x, i)), 0);

function receiverMask(seed, count, cluster) {
  if (!cluster) return mask(seed, N, count);
  // Two contiguous partial rows on the sound side. Same IDs even in silence.
  const selected = new Uint8Array(N);
  for (let j = 0; j < count; j++) selected[seed % 2 ? N - 1 - j : j] = 1;
  return selected;
}

function runCase({count, mode = 'moving', tx = 13, lateral = 0, cluster = false}, j) {
  const seed = firstSeed + j, received = receiverMask(seed, count, cluster);
  const score = scorers[j % scorers.length];
  let reference;
  return conditions.map(({name, predictor}) => {
    const run = sound => trial(seed, sound, score, tx, lateral, false,
      socialProbe(received, predictor, undefined, name !== 'pose' && name !== 'off'));
    const silent = run('silent'), active = run(mode);
    if (!reference) reference = silent;
    const stats = compare(silent, active);
    const direct = sum(stats.diverted, i => received[i]);
    const indirect = stats.diverted.length - direct;
    const drift = sum(silent.mid, (p, i) => p.target - reference.mid[i].target) / N;
    const abs = sum(silent.mid, (p, i) => Math.hypot(p.x - reference.mid[i].x, p.y - reference.mid[i].y)) / N;
    const slipped = sum(silent.mid, (p, i) => p.target - reference.mid[i].target >= .5);
    const extra = sum(active.mid, (p, i) => p.target - silent.mid[i].target) / N;
    const see = sum(stats.diverted, i => !received[i] && active.mid[i].seen);
    return [direct, indirect, +drift.toFixed(5), +abs.toFixed(5), slipped, +extra.toFixed(5),
      +stats.extraDistanceAt11s.toFixed(5), see];
  });
}

// With no receivers a sound must have no effect, even on the histories used
// by the peer network. Verify every position and sight flag, not just counts.
for (const {name, predictor} of conditions) {
  for (const seed of [83412, 83413]) {
    const run = mode => trial(seed, mode, scorers[0], 13, 0, true,
      socialProbe(new Uint8Array(N), predictor, undefined, name !== 'pose' && name !== 'off'));
    assert.deepEqual(run('moving').frames, run('silent').frames);
  }
}

mkdirSync(out);
for (const s of cases) {
  if (only && s.name !== only) continue;
  if (!only && feedback && !['quarter', 'still', 'jumble', 'opposite', 'cross'].includes(s.name)) continue;
  const rows = Array.from({length: n}, (_, j) => runCase(s, j));
  const columns = ['direct', 'indirect', 'silentTargetCost', 'silentDeviation',
    'silentHalfMetreLoss', 'extraTargetDistance', 'extraTargetDistanceLate', 'indirectStillSeeing'];
  const arms = conditions.map(c => c.name);
  const means = arms.map((_, a) => columns.map((_, k) => +(sum(rows, x => x[a][k]) / n).toFixed(5)));
  const result = {scene: s, firstSeed, n, arms, columns, means, rows};
  console.log(s.name, means.map(row => row.slice(0, 3)));
  writeFileSync(join(out, s.name + '.json'), JSON.stringify(result) + '\n', {flag: 'wx'});
}

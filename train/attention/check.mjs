// Exact 48-body controls, repeated with the shipped district policies.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compare, loadScorer, scenes, seeds, trial} from './study.mjs';

const folder = 'evidence/hunt/attention';
const seed = 862, j = 44;
for (const s of seeds) {
  const run = loadScorer(folder, s);
  const near = [1, 0, 0, .10, .20, .62, .8, ...Array(15).fill(0)];
  const far = near.slice();
  far[3] = .85;
  assert(run(near) > run(far));
}
const score = loadScorer(folder, seed);
const flat = () => .5;
for (const scene of scenes()) {
  const {name, modes, offset, tx, lateral} = scene;
  const reference = JSON.parse(readFileSync(folder + '/paired/' + name + '-' + seed + '.json'));
  const silent = trial(offset + j, 'silent', score, tx, lateral, true);
  const equal = trial(offset + j, 'moving', flat, tx, lateral, true);
  // An always-tied score must exactly recover all physical tracks. Swarm
  // must still have the old goal after the adapter returns.
  assert.deepEqual(silent.frames, equal.frames);
  for (const [i, mode] of modes.entries()) {
    const run = trial(offset + j, mode, score, tx, lateral, true);
    assert.deepEqual(run.frames.slice(0, 11), silent.frames.slice(0, 11));
    assert.equal(run.frames.length, 56);
    const stats = compare(silent, run);
    assert.deepEqual(reference.values[j][i], [
      stats.diverted.length, stats.seeing.length, stats.uninterrupted.length,
      +stats.extraDistanceAt11s.toFixed(5), stats.anyVisible, stats.sustained, stats.flips,
    ]);
  }
  console.log(name, 'matched', modes.length, 'paired conditions');
}

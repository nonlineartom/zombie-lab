// Capture measured positions in centimetres, never a generated interpolation.
// Each frame is 48 (x,y) int16 pairs in little-endian order. Frames are 0.2 s apart.
// Reflections put the sound on the same side in every view.
import assert from 'node:assert/strict';
import {writeFileSync, readFileSync} from 'node:fs';
import {N, compare, loadScorer, trial, scenes, seeds} from './study.mjs';
import {mask, socialProbe} from './peers.mjs';
import {observer} from './read.mjs';

const base = 'evidence/hunt/attention';
const [file] = process.argv.slice(2);
assert(file, 'Specify a fresh JSON file');

function trace(run, ids, sight, sound) {
  const coords = Buffer.alloc(run.frames.length * N * 4);
  let p = 0;
  for (const frame of run.frames) {
    for (const body of frame) {
      coords.writeInt16LE(Math.round(body.x * 100), p);
      coords.writeInt16LE(Math.round(body.y * 100), p + 2);
      p += 4;
    }
  }
  const cue = sound ? run.path.map(pair => pair.map(x => +x.toFixed(3))) : [];
  return {ids, sight, points: coords.toString('base64'), cue};
}

const all = {}, primary = loadScorer(base, 862);
for (const {name, tx, lateral, offset} of scenes()) {
  if (lateral) continue;
  const reference = JSON.parse(readFileSync(base + '/paired/' + name + '-862.json'));
  const seed = offset + 44;
  const mute = trial(seed, 'silent', primary, tx, 0, true);
  const entry = all[tx] = {silent: trace(mute, [], [], false)};
  for (const mode of ['fixed', 'shuffled', 'moving']) {
    const f = trial(seed, mode, primary, tx, 0, true);
    const stats = compare(mute, f);
    const row = reference.values[44][reference.modes.indexOf(mode)];
    assert.equal(row[0], stats.diverted.length);
    assert.equal(row[2], stats.uninterrupted.length);
    entry[mode] = trace(f, stats.diverted, stats.uninterrupted, true);
  }
}

const reference = JSON.parse(readFileSync(base + '/social/quarter.json'));
const j = 69, seed = 82000 + j, score = loadScorer(base, seeds[j % 3]);
const receives = mask(seed, N, 12);
const social = {listeners: Array.from(receives, (flag, i) => flag ? i : -1).filter(i => i >= 0)};
for (const [index, arm] of reference.arms.entries()) {
  const predict = arm === 'off' ? null : observer(base + '/' + arm + '.json');
  const run = mode => trial(seed, mode, score, 13, 0, true,
    socialProbe(receives, predict, undefined, arm === 'plan'));
  const silent = run('silent'), active = run('moving');
  const stats = compare(silent, active);
  const heard = stats.diverted.filter(i => receives[i]);
  const indirect = stats.diverted.filter(i => !receives[i]);
  assert.equal(reference.rows[j][index][0], heard.length);
  assert.equal(reference.rows[j][index][1], indirect.length);
  social[arm] = {
    silent: trace(silent, [], [], false),
    moving: trace(active, indirect, [], true),
    heard,
  };
}
writeFileSync(file, JSON.stringify({all, social}), {flag: 'wx'});

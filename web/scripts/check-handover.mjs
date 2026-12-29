// Read-only acceptance check for the December Phase 2 delivery. Run after
// npm run build. Keep historical expectations separate from gameplay tests.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crowdCast, roster } from '../src/roster.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const raw = path => readFileSync(root + path);
const json = path => JSON.parse(raw(path));
const lines = path => raw(path).toString().trim().split('\n').map(row => JSON.parse(row));
const digest = path => createHash('sha256').update(raw(path)).digest('hex');
const same = (a, b) => assert.equal(digest(a), digest(b), a + ' differs from ' + b);
const lab = 'web/public/lab/';
assert.ok(existsSync(root + 'web/dist/lab/manifest.json'), 'Run npm run build in web/ first');
const manifest = json(lab + 'manifest.json');
const mujoco = json('web/package.json').dependencies['@mujoco/mujoco'];
const cast = roster(manifest).filter(a => a.id !== 'v1');
// The first cast of eleven, and the second of fifteen (29 December) with its eleven terrain controllers.
assert.equal(manifest.policies.length, 23);
assert.equal(manifest.rigs.length, 26);
assert.equal(cast.length, 26);
assert.equal(crowdCast(manifest).length, 11);
assert.equal(cast[5].id, 'hoodie_teen');
assert.equal(manifest.current, 'family_preview');
assert.deepEqual(manifest.characters, json('model/characters.json'));
same('bundles/current/policy.json', 'bundles/' + manifest.current + '/policy.json');
same(lab + 'policy.json', 'bundles/current/policy.json');
same(lab + 'lab.xml', 'model/lab.xml');
same(lab + 'controller_spec.json', 'spec/controller_spec.json');
const live = new Set();
for (const actor of cast) {
  const name = actor.id;
  assert.ok(manifest.rigs.includes(name) && actor.policy, name);
  const src = json('model/bodies/' + name + '.json').source;
  same(lab + 'zombies/' + name + '.glb', 'train/' + src);
  same(lab + 'bodies/' + name + '.xml', 'model/bodies/' + name + '.xml');
  live.add(actor.policy);
}
assert.equal(live.size, 17);
assert.equal([...live].filter(id => id.startsWith('cast2_')).length, 11);
for (const {id} of manifest.policies) {
  same(lab + 'policies/' + id + '.json', 'bundles/' + id + '/policy.json');
}
for (const id of [...live, 'earlier_set', 'hands_first']) {
  const base = 'bundles/' + id + '/';
  const p = json(base + 'policy.json');
  assert.equal(p.policy_id, id);
  assert.equal(p.meta.mujoco, mujoco);
  same(base + 'checkpoint.pt', 'train/' + p.meta.checkpoint);
  for (const rig of p.bodies) {
    assert.equal(digest('model/bodies/' + rig + '.xml'), p.meta.model_sha256[rig], id + ' / ' + rig);
  }
  console.log(id, p.meta.checkpoint, p.meta.train_steps, 'steps');
}
for (const f of readdirSync(root + 'web/public/', {recursive:true, withFileTypes:true})) {
  if (!f.isFile() || f.name.startsWith('.')) continue;
  const name = relative(root + 'web/public', join(f.parentPath, f.name));
  same('web/public/' + name, 'web/dist/' + name);
}
console.log('11 fitted rigs, 8 saved checkpoints and built public assets match.');

// Some exporters write by default. Only use their comparison modes here.
const checks = [
  'scripts/export-specialists.mjs --check',
  'scripts/export-teen.mjs --check',
  'scripts/export-active.mjs --check',
  'scripts/export-active.mjs --balance --check',
  'scripts/export-surge.mjs',
  'scripts/export-traffic.mjs',
  'training/palms-transfer-fixtures.mjs --check',
  'training/swarm-export.mjs --check',
  'training/swarm-export.mjs --model=pack-a --check',
  'training/wild-export.mjs --check',
  'training/variant-export.mjs --check',
  'tests/swarm-archive.mjs --summary',
  'training/siege-report.mjs --check',
  'training/surge-report.mjs --check',
  'training/surge-platform.mjs --check',
];
for (const cmd of checks) {
  console.log('Checking', cmd);
  execFileSync(process.execPath, cmd.split(' '), {
    cwd: root + 'web', stdio: ['ignore', 'ignore', 'inherit'],
  });
}
const panel = json('web/public/pack-trials.json');
assert.deepEqual([panel.n, panel.starts, panel.height, panel.reach, panel.deck], [2016, 24, 2.9, 0, 0]);
for (const [file, count] of [['siege/shipped', 66], ['handover/ramps', 44]]) {
  const history = lines('evidence/' + file + '.jsonl');
  assert.equal(history.length, count);
  for (const [i, row] of history.entries()) {
    const loadFrames = row.ramp ? (['balance', 'live'].includes(row.ramp) ? 551 : 0) : 751;
    assert.deepEqual([row.i, row.loadFrames, row.firstLoadDifference, row.firstDifference],
      [i, loadFrames, -1, -1], file + ' row ' + i);
    assert.ok(row.compared > 0);
    if (i % 2) {
      const first = history[i - 1];
      assert.equal(row.repeat, true);
      assert.deepEqual([row.seed, row.compared], [first.seed, first.compared]);
    }
  }
}
const [steer] = lines('evidence/handover/steer.jsonl');
assert.deepEqual([steer.seed, steer.start, steer.on.passed, steer.off.passed, steer.on.down],
  [31274193, 776253369, 5, 0, false]);
const pair = lines('evidence/handover/pair.jsonl');
assert.deepEqual(pair.map(r => [r.mode, r.start, r.stack.peak, r.touch]).sort(),
  [['cell59', 811499929, 3, null], ['stampede', 811499929, 5, null]]);
const trials = ['standard', 'replant'].map(s => lines('evidence/siege/trail-' + s + '.jsonl'));
const cases = rows => rows.map(r => [r.seed, r.mode, r.start].join('/')).sort();
assert.deepEqual(cases(trials[0]), cases(trials[1]));
for (const [i, rows] of trials.entries()) {
  assert.equal(rows.length, 336);
  assert.equal(new Set(cases(rows)).size, 336);
  assert.equal(rows.filter(r => r.stack.teenBases.length > 0).length, [28, 30][i]);
  assert.ok(rows.every(r => r.n === 11 && r.touch === null && r.deckTime === 0));
}
console.log('Stored evidence matches. Run npm run test:phase2 and live-ramps for fresh simulations.');

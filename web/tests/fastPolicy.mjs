// Independent parity and CPU throughput for every live controller.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadCast } from '../src/hordeWorld.ts';
import { createFastPolicy } from '../src/fastPolicy.ts';

const { cast } = await loadCast(f => readFile(new URL('../public/lab/' + f, import.meta.url), 'utf8'));
let seed = 117;
const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const tests = cast.map(({ policy, id }) => {
  const fast = createFastPolicy(policy), b = policy.bundle;
  assert.notEqual(fast, policy, 'SIMD unavailable or first parity check failed');
  assert.equal(fast, createFastPolicy(policy));
  const inputs = Array.from({ length: 128 }, (_, i) =>
    Float32Array.from(b.obs_mean, (mean, j) => mean + b.obs_std[j] * (rand() - 0.5) * (i % 2 ? 4 : 50)));
  const vectors = b.test_vectors.map(t => Float32Array.from(t.obs));
  for (const obs of [...vectors, ...inputs]) assert.deepEqual(fast.act(obs), policy.act(obs));
  console.log(id, b.policy_id, inputs.length + vectors.length, 'bit-identical outputs');
  return { fast, policy, inputs };
});
function timed(key) {
  let sum = 0;
  const samples = [];
  for (let k = 0; k < 650; k++) {
    const t0 = performance.now();
    for (const set of tests) sum += set[key].act(set.inputs[k % set.inputs.length])[k % 14];
    if (k >= 150) samples.push(performance.now() - t0);
  }
  samples.sort((a,b) => a - b);
  const mean = samples.reduce((s,n) => s+n, 0) / samples.length;
  console.log(key, 'ms for 11 in roster order, mean', mean.toFixed(3), 'p50', samples[249].toFixed(3), 'p95', samples[474].toFixed(3));
  return { mean, sum };
}
const base = timed('policy'), simd = timed('fast');
assert.equal(base.sum, simd.sum);
console.log('mean MLP speedup', (base.mean / simd.mean).toFixed(2) + 'x');

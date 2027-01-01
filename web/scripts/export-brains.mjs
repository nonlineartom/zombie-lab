// Export all shipped main 5 Hz / contact / neck-reflex brains AND the 3 portable
// research/crowd-attention brains (AttentionModel, RecallNet, RenewalNet;
// excluding offline TrailAdvisor) into engine_export/brains/ with >=16 reference
// parity vectors per runnable network and SHA-256 digests.
// Usage (from web/): node scripts/export-brains.mjs [../engine_export]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { SwarmNet } from '../src/swarmNet.ts';
import { swarmWeights } from '../src/swarmWeights.ts';
import { packWeights } from '../src/packWeights.ts';
import { HuntNet } from '../src/huntNet.ts';
import { huntWeights } from '../src/huntWeights.ts';
import { rallyWeights } from '../src/rallyWeights.ts';
import { pulseWeights } from '../src/pulseWeights.ts';
import { wildWeights } from '../src/wildWeights.ts';
import { variants } from '../src/variantWeights.ts';
import { feverWeights } from '../src/feverWeights.ts';
import { strideWeights } from '../src/strideWeights.ts';
import { ApproachNet } from '../src/approach.ts';
import { approachWeights } from '../src/approachWeights.ts';
import { SearchNet } from '../src/search.ts';
import { searchWeights } from '../src/searchWeights.ts';
import { EscapeNet } from '../src/escapeNet.ts';
import { trailWeights } from '../src/trailWeights.ts';
import { TrafficNet } from '../src/trafficNet.ts';
import { trafficModel } from '../src/trafficWeights.ts';
import { WindowNet } from '../src/windowNet.ts';
import { rushPolicy, surgeWeights } from '../src/surgeWeights.ts';
import { ambushWeights } from '../src/ambushWeights.ts';
import { formationModel } from '../src/formationWeights.ts';
import { FormationNet } from '../src/formationNet.ts';
import { attentionWeights as neckWeights } from '../src/attention.ts';
import { AttackNet } from '../src/attackNet.ts';
import { attackWeights } from '../src/attackWeights.ts';
import { StrikeNet } from '../src/strike.ts';
import { strikeWeights, holdWeights, biteWeights } from '../src/strikeWeights.ts';
import { lungeWeights } from '../src/lungeWeights.ts';
import { styleWeights } from '../src/styleWeights.ts';

const exportRoot = resolve(process.argv[2] ?? '../engine_export');
const brainsDir = resolve(exportRoot, 'brains');
await mkdir(brainsDir, { recursive: true });

// Deterministic PRNG for parity inputs
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0x100000000) * 2 - 1;
  };
}
const vec = (n, rng, scale = 0.6) => Array.from({ length: n }, () => Number((rng() * scale).toFixed(5)));
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const makeLinear = (w2d, b1d, silu) => {
  const m = w2d.length, n = w2d[0].length;
  const w = new Float32Array(w2d.flat()), b = Float32Array.from(b1d), y = new Float32Array(m);
  return (x, off = 0) => {
    for (let i = 0, k = 0; i < m; i++) {
      let v = b[i];
      for (let j = 0; j < n; j++) v += x[off + j] * w[k++];
      y[i] = silu ? v * sigmoid(v) : v;
    }
    return y;
  };
};
function countParams(x) {
  if (typeof x === 'number') return 1;
  if (Array.isArray(x)) return x.reduce((a, v) => a + countParams(v), 0);
  if (x && typeof x === 'object') return Object.values(x).reduce((a, v) => a + countParams(v), 0);
  return 0;
}

const index = [];
async function saveBrain(name, spec) {
  const raw = JSON.stringify(spec);
  await writeFile(resolve(brainsDir, `${name}.json`), raw);
  index.push({
    name,
    file: `${name}.json`,
    branch: spec.branch,
    cadence: spec.cadence,
    tier: spec.tier,
    params: spec.params,
    fp32Bytes: spec.params * 4,
    parityVectors: spec.parity_vectors.length,
    sha256: sha256(raw),
  });
  console.log(`${name.padEnd(24)} ${String(spec.params).padStart(6)} params  ${String(spec.parity_vectors.length).padStart(2)} vecs  ${spec.cadence}`);
}

const N_VEC = 16;

// 1) SwarmNet pack / waves
for (const [name, w, seed] of [
  ['swarm_pack', swarmWeights, 101],
  ['swarm_waves', packWeights, 102],
  ['fever_gate', feverWeights, 103],
]) {
  const net = new SwarmNet(w);
  const rng = makeRng(seed);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(18, rng);
    net.obs.set(inp);
    const out = Array.from(net.run());
    parity_vectors.push({ input: inp, output: out });
  }
  await saveBrain(name, { name, branch: 'main', arch: 'SwarmNet(18->189)', cadence: '5Hz', tier: 'all', params: w.length, weights: [...w], parity_vectors });
}

// 2) HuntNet (16-cell leaky RNN, zero-initialized state reset per vector)
{
  const net = new HuntNet(1, huntWeights);
  const rng = makeRng(104);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    net.clear(0);
    const inp = vec(23, rng);
    net.obs.set(inp);
    const out = Array.from(net.run(0));
    parity_vectors.push({ input: inp, output: out, note: 'single step from zero hidden state' });
  }
  await saveBrain('hunt_net', { name: 'hunt_net', branch: 'main', arch: 'HuntNet(23,h=16,leakyRNN)', cadence: '5Hz', tier: 'all', params: huntWeights.length, weights: [...huntWeights], parity_vectors });
}

// 3) Rally (2x16 linear + sigmoid)
{
  const rng = makeRng(105);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(16, rng);
    let a = 0, b = 0;
    for (let j = 0; j < 16; j++) { a += rallyWeights[j] * inp[j]; b += rallyWeights[16 + j] * inp[j]; }
    parity_vectors.push({ input: inp, output: [sigmoid(a), sigmoid(b)] });
  }
  await saveBrain('rally', { name: 'rally', branch: 'main', arch: 'Linear(16->2)+sigmoid', cadence: '5Hz', tier: 'all', params: rallyWeights.length, weights: [...rallyWeights], parity_vectors });
}

// 4) PackPulse (focusSize = 5x20)
{
  const rng = makeRng(106);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(20, rng);
    const out = [];
    for (let o = 0; o < 5; o++) {
      let s = 0;
      for (let j = 0; j < 20; j++) s += pulseWeights[o * 20 + j] * inp[j];
      out.push(o < 2 ? Math.tanh(s) : sigmoid(s));
    }
    parity_vectors.push({ input: inp, output: out });
  }
  await saveBrain('pack_pulse', { name: 'pack_pulse', branch: 'main', arch: 'Linear(20->5,tanh2+sig3)', cadence: '5Hz', tier: 'all', params: pulseWeights.length, weights: [...pulseWeights], parity_vectors });
}

// 5) WildCrowd experts (4)
{
  const rng = makeRng(107);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const expertIdx = i % wildWeights.length;
    const net = new SwarmNet(wildWeights[expertIdx]);
    const inp = vec(18, rng);
    net.obs.set(inp);
    parity_vectors.push({ expert: expertIdx, input: inp, output: Array.from(net.run()) });
  }
  await saveBrain('wild_crowd_experts', { name: 'wild_crowd_experts', branch: 'main', arch: `SwarmNet[x${wildWeights.length}]`, cadence: '5Hz', tier: 'optional', params: wildWeights.reduce((a, w) => a + w.length, 0), weights: wildWeights.map(w => [...w]), parity_vectors });
}
// 5b) WildCrowd variants (19)
{
  const rng = makeRng(108);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const expertIdx = i % variants.length;
    const v = variants[expertIdx];
    const net = new SwarmNet(v.w);
    const inp = vec(18, rng);
    net.obs.set(inp);
    parity_vectors.push({ expert: expertIdx, key: v.key, input: inp, output: Array.from(net.run()) });
  }
  await saveBrain('wild_crowd_variants', { name: 'wild_crowd_variants', branch: 'main', arch: `SwarmNet[x${variants.length}]`, cadence: '5Hz', tier: 'optional', params: variants.reduce((a, v) => a + v.w.length, 0), weights: variants.map(v => ({ key: v.key, group: v.group, links: v.links, w: [...v.w] })), parity_vectors });
}

// 6) Stride (2x18) & SurgeGate (2x18)
for (const [name, w, act, seed] of [
  ['stride_gate', strideWeights, Math.tanh, 109],
  ['surge_gate', surgeWeights, sigmoid, 110],
]) {
  const rng = makeRng(seed);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(18, rng);
    let a = 0, b = 0;
    for (let j = 0; j < 18; j++) { a += w[j] * inp[j]; b += w[18 + j] * inp[j]; }
    parity_vectors.push({ input: inp, output: [act(a), act(b)] });
  }
  await saveBrain(name, { name, branch: 'main', arch: `Linear(18->2)+${act === Math.tanh ? 'tanh' : 'sigmoid'}`, cadence: '5Hz', tier: 'T0', params: w.length, weights: [...w], parity_vectors });
}

// 7) ApproachNet (48->40->24->5)
{
  const net = new ApproachNet(approachWeights);
  const rng = makeRng(111);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(48, rng);
    parity_vectors.push({ input: inp, output: Array.from(net.predict(Float32Array.from(inp))) });
  }
  await saveBrain('approach_net', { name: 'approach_net', branch: 'main', arch: 'MLP(48->40->24->5)', cadence: '5Hz', tier: 'T0', params: approachWeights.length, weights: [...approachWeights], parity_vectors });
}

// 8) SearchNet (93->64->48->83)
{
  const net = new SearchNet(searchWeights);
  const rng = makeRng(112);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(93, rng);
    net.predict(Float32Array.from(inp));
    parity_vectors.push({ input: inp, output: { along: net.along, side: net.side } });
  }
  await saveBrain('search_net', { name: 'search_net', branch: 'main', arch: 'MLP(93->64->48->83)', cadence: '5Hz', tier: 'T0', params: searchWeights.length, weights: [...searchWeights], parity_vectors });
}

// 9) EscapeNet / Trail (84->64->44->21)
{
  const net = new EscapeNet(trailWeights);
  const rng = makeRng(113);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(84, rng);
    const out = net.bearing(Float32Array.from(inp), 3.5);
    parity_vectors.push({ input: inp, dist: 3.5, output: out });
  }
  await saveBrain('escape_net', { name: 'escape_net', branch: 'main', arch: 'MLP(84->64->44->21)', cadence: '5Hz', tier: 'T0', params: trailWeights.length, weights: [...trailWeights], parity_vectors });
}

// 10) TrafficNet (4-peer DeepSet)
{
  const net = new TrafficNet(trafficModel.weights);
  const rng = makeRng(114);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(84, rng);
    for (let p = 0; p < 4; p++) inp[44 + 10 * p] = i % 2 === 0 ? 1 : 0;
    parity_vectors.push({ input: inp, output: Array.from(net.predict(Float32Array.from(inp))) });
  }
  await saveBrain('traffic_net', { name: 'traffic_net', branch: 'main', arch: 'DeepSet(4 peers)+MLP', cadence: '1.25Hz', tier: 'T0', params: trafficModel.weights.length, model: trafficModel, parity_vectors });
}

// 11) WindowNet (rushPolicy; NOTE: hardcodes 26-ID one-hot)
{
  const net = new WindowNet(rushPolicy.model);
  const rng = makeRng(115);
  const roster = rushPolicy.model.roster;
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const body = roster[i % roster.length];
    const inp = vec(58, rng);
    parity_vectors.push({ body, input: inp, output: Array.from(net.predict(body, Float32Array.from(inp))) });
  }
  await saveBrain('window_net', { name: 'window_net', branch: 'main', arch: 'MLP(58+26 onehot->64->40->21)', cadence: '0.5Hz', tier: 'T0', warning: 'Hardcodes 26-body one-hot roster; retire/retrain if roster changes', params: rushPolicy.model.weights.length, policy: rushPolicy, parity_vectors });
}

// 12) Ambush & FormationNet (4-body ambush)
{
  const rng = makeRng(116);
  const fNet = new FormationNet(formationModel);
  const parity_form = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(112, rng);
    parity_form.push({ input: inp, output: Array.from(fNet.predict(Float32Array.from(inp))) });
  }
  await saveBrain('formation_net', { name: 'formation_net', branch: 'main', arch: 'FormationNet(independent=true)', cadence: '1x/episode', tier: 'ambush', params: formationModel.weights.length, model: formationModel, parity_vectors: parity_form });

  const parity_amb = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(20, rng);
    const out = [0, 1, 2].map(o => Math.tanh(inp.reduce((s, x, j) => s + ambushWeights[o * 20 + j] * x, 0)));
    parity_amb.push({ input: inp, output: out });
  }
  await saveBrain('ambush_weights', { name: 'ambush_weights', branch: 'main', arch: 'Ambush(3x20+2x12)', cadence: '5Hz', tier: 'ambush', params: ambushWeights.length, weights: [...ambushWeights], parity_vectors: parity_amb });
}

// 13) Neck attention reflex (50 Hz, inline)
{
  const rng = makeRng(117);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(neckWeights.length, rng, 0.5);
    parity_vectors.push({ input: inp, output: [inp.reduce((s, x, j) => s + neckWeights[j] * x, 0)] });
  }
  await saveBrain('neck_attention', { name: 'neck_attention', branch: 'main', arch: 'NeckReflex(42)', cadence: '50Hz', tier: 'T0', params: neckWeights.length, weights: [...neckWeights], parity_vectors });
}

// 14) Contact nets: AttackNet (+hold/bite experts), StrikeNet, Lunge, AttackStyles
for (const [name, w, seed] of [
  ['attack_net', attackWeights, 118],
  ['attack_hold', holdWeights, 119],
  ['attack_bite', biteWeights, 120],
]) {
  const net = new AttackNet(1, w);
  const rng = makeRng(seed);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const base = vec(9, rng);
    const out = Array.from(net.run(0, i & 1, i & 3, Float32Array.from(base), 0.4, 0.1, 1.1, 0.05, false, 0.5));
    parity_vectors.push({ hand: i & 1, role: i & 3, base, output: out });
  }
  await saveBrain(name, { name, branch: 'main', arch: 'AttackNet(19->8->9,RNN)', cadence: 'contact', tier: 'T0', params: w.length, weights: [...w], parity_vectors });
}

{
  const net = new StrikeNet(strikeWeights);
  const rng = makeRng(121);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const inp = vec(36, rng);
    net.x.set(inp);
    parity_vectors.push({ input: inp, output: Array.from(net.predict(Float32Array.from(inp))), choice0: net.choose(0) });
  }
  await saveBrain('strike_net', { name: 'strike_net', branch: 'main', arch: 'MLP(36->64->48->32)', cadence: '1x/approach', tier: 'T0', params: strikeWeights.length, weights: [...strikeWeights], parity_vectors });
}

await saveBrain('lunge_weights', {
  name: 'lunge_weights', branch: 'main', arch: 'Lunge[5 crawler/armless rigs x 300]', cadence: 'contact', tier: 'T0',
  params: Object.values(lungeWeights).reduce((a, w) => a + w.length, 0),
  weights: Object.fromEntries(Object.entries(lungeWeights).map(([k, v]) => [k, [...v]])),
  parity_vectors: Object.keys(lungeWeights).map((k) => ({ rig: k, sum: lungeWeights[k].reduce((a, b) => a + b, 0) })),
});
await saveBrain('style_weights', {
  name: 'style_weights', branch: 'main', arch: 'AttackStyles[4 roles x 300]', cadence: 'contact', tier: 'T0',
  params: Object.values(styleWeights).reduce((a, v) => a + (v && v.weights ? v.weights.length : 0), 0),
  weights: Object.fromEntries(Object.entries(styleWeights).map(([k, v]) => [k, { ...v, weights: [...v.weights] }])),
  parity_vectors: Object.entries(styleWeights).map(([k, v]) => ({ role: k, len: v.weights.length, sum: v.weights.reduce((a, b) => a + b, 0) })),
});

// 15) Portable research/crowd-attention brains (read directly via git show; exclude TrailAdvisor!)
const gitJson = (path) => JSON.parse(execFileSync('git', ['show', `origin/research/crowd-attention:${path}`], { cwd: resolve('..'), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));

// 15a) AttentionModel (profiles-661.json)
{
  const prof = gitJson('evidence/hunt/attention/profiles/profiles-661.json');
  const ih = makeLinear(prof.memory['gru.weight_ih_l0'], prof.memory['gru.bias_ih_l0'], false);
  const hh = makeLinear(prof.memory['gru.weight_hh_l0'], prof.memory['gru.bias_hh_l0'], false);
  const read = makeLinear(prof.memory['read.weight'], prof.memory['read.bias'], false);
  const p1 = makeLinear(prof.policy['0.weight'], prof.policy['0.bias'], true);
  const p2 = makeLinear(prof.policy['2.weight'], prof.policy['2.bias'], true);
  const p3 = makeLinear(prof.policy['4.weight'], prof.policy['4.bias'], false);
  const rng = makeRng(201);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const sensor = vec(6, rng, 0.8);
    const tail = vec(12, rng, 0.8);
    const h = new Float32Array(12);
    const x = ih(Float32Array.from(sensor)), y = hh(h);
    for (let k = 0; k < 12; k++) {
      const r = sigmoid(x[k] + y[k]), z = sigmoid(x[12 + k] + y[12 + k]);
      const c = Math.tanh(x[24 + k] + r * y[24 + k]);
      h[k] = c + z * (h[k] - c);
    }
    const st = Array.from(read(h), sigmoid);
    const polIn = Float32Array.from([...st, ...tail]);
    const out = Array.from(p3(p2(p1(polIn))));
    parity_vectors.push({ sensor, context12: tail, hidden_after: Array.from(h), state5: st, output10: out });
  }
  const params = countParams(prof.memory) + countParams(prof.policy);
  await saveBrain('crowd_attention', {
    name: 'crowd_attention', branch: 'research/crowd-attention', source: 'evidence/hunt/attention/profiles/profiles-661.json',
    arch: 'GRU(6->12)+Read(12->5)+MLP(17->40->24->10,SiLU)', cadence: '5Hz (event-gated)', tier: 'all',
    params, model: prof, parity_vectors,
  });
}

// 15b) RecallNet (recall-317.json)
{
  const rec = gitJson('evidence/hunt/attention/habituation/recall-317.json');
  const w = rec.weights;
  const rp1 = makeLinear(w['pair.0.weight'], w['pair.0.bias'], true);
  const rp2 = makeLinear(w['pair.2.weight'], w['pair.2.bias'], true);
  const rv1 = makeLinear(w['value.0.weight'], w['value.0.bias'], true);
  const rv2 = makeLinear(w['value.2.weight'], w['value.2.bias'], true);
  const rv3 = makeLinear(w['value.4.weight'], w['value.4.bias'], false);
  const rg1 = makeLinear(w['gate.0.weight'], w['gate.0.bias'], true);
  const rg2 = makeLinear(w['gate.2.weight'], w['gate.2.bias'], false);
  const rng = makeRng(202);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const pair = vec(8, rng, 0.8);
    const ctx = vec(4, rng, 0.8);
    const emb = rp2(rp1(Float32Array.from(pair)));
    const rawOut = rv3(rv2(rv1(emb)));
    const gateOut = rg2(rg1(Float32Array.from(ctx.slice(1))));
    parity_vectors.push({ pair8: pair, context4: ctx, emb12: Array.from(emb), value3: Array.from(rawOut), gate2: Array.from(gateOut) });
  }
  const params = countParams(w);
  await saveBrain('recall_net', {
    name: 'recall_net', branch: 'research/crowd-attention', source: 'evidence/hunt/attention/habituation/recall-317.json',
    arch: 'DeepSet(pair 8->24->12,val 12->32->20->3,gate 3->12->2,SiLU)', cadence: '5Hz / new bout', tier: 'T1+T2',
    params, model: rec, parity_vectors,
  });
}

// 15c) RenewalNet (renewal-317.json)
{
  const ren = gitJson('evidence/hunt/attention/habituation/renewal-317.json');
  const w = ren.weights;
  const p1 = makeLinear(w['pair.0.weight'], w['pair.0.bias'], true);
  const p2 = makeLinear(w['pair.2.weight'], w['pair.2.bias'], true);
  const r1 = makeLinear(w['renew.0.weight'], w['renew.0.bias'], true);
  const r2 = makeLinear(w['renew.2.weight'], w['renew.2.bias'], true);
  const r3 = makeLinear(w['renew.4.weight'], w['renew.4.bias'], false);
  const v1 = makeLinear(w['value.0.weight'], w['value.0.bias'], true);
  const v2 = makeLinear(w['value.2.weight'], w['value.2.bias'], false);
  const rng = makeRng(203);
  const parity_vectors = [];
  for (let i = 0; i < N_VEC; i++) {
    const pair = vec(6, rng, 0.8);
    const ctx = vec(5, rng, 0.8);
    const emb = p2(p1(Float32Array.from(pair)));
    const renewal = Array.from(r3(r2(r1(emb))));
    const val = Array.from(v2(v1(Float32Array.from(ctx))));
    parity_vectors.push({ pair6: pair, context5: ctx, emb10: Array.from(emb), renewal1: renewal, value3: val });
  }
  const params = countParams(w);
  await saveBrain('renewal_net', {
    name: 'renewal_net', branch: 'research/crowd-attention', source: 'evidence/hunt/attention/habituation/renewal-317.json',
    arch: 'DeepSet(pair 6->20->10,renew 10->24->12->1,val 5->20->3,SiLU)', cadence: '5Hz / new bout', tier: 'T1+T2 (opt)',
    params, model: ren, parity_vectors,
  });
}

// 16) Include roster-agnostic WindowNetV2 (trained by train/horde/train_window_v2.py) if present
try {
  const { readFile: rf } = await import('node:fs/promises');
  const w2raw = await rf(resolve(brainsDir, 'window_net_v2.json'));
  const w2 = JSON.parse(w2raw.toString('utf8'));
  index.push({
    name: w2.name, file: 'window_net_v2.json', branch: w2.branch, arch: w2.arch,
    cadence: w2.cadence, tier: w2.tier, params: w2.params, fp32Bytes: w2.params * 4,
    parityVectors: w2.parity_vectors.length,
    sha256: createHash('sha256').update(w2raw).digest('hex'),
  });
} catch { /* optional if not yet trained */ }

await writeFile(resolve(brainsDir, 'index.json'), JSON.stringify({
  version: 1,
  excluded: ['TrailAdvisor (offline lab planning aid)'],
  totalBrains: index.length,
  totalParams: index.reduce((a, x) => a + x.params, 0),
  totalFp32Bytes: index.reduce((a, x) => a + x.fp32Bytes, 0),
  brains: index,
}, null, 2));
console.log(`Exported ${index.length} brains, ${index.reduce((a, x) => a + x.params, 0)} params (${(index.reduce((a, x) => a + x.fp32Bytes, 0) / 1024).toFixed(2)} KB FP32)`);

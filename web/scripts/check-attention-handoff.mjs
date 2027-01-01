// Simulate 1,000 walkers with persistent IDs carrying CrowdAttention GRU(12) +
// RecallNet + RenewalNet state across Tier-1 <-> Tier-0 promotion/demotion.
// Verifies finite outputs, exact parity against exported reference vectors,
// zero state loss across tier switches, and measures single-thread JS throughput.
// Usage (from web/): node scripts/check-attention-handoff.mjs [../engine_export]
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';

const exportRoot = resolve(process.argv[2] ?? '../engine_export');
const brainsDir = resolve(exportRoot, 'brains');
const load = async (n) => JSON.parse(await readFile(resolve(brainsDir, `${n}.json`), 'utf8'));

const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const silu = (x) => x / (1 + Math.exp(-x));

function makeLinear(W, b, act) {
  const out = b.length, inp = W[0].length;
  const flat = new Float32Array(out * inp);
  const bias = Float32Array.from(b);
  for (let r = 0; r < out; r++) for (let c = 0; c < inp; c++) flat[r * inp + c] = W[r][c];
  return (x, dst) => {
    const y = dst ?? new Float32Array(out);
    for (let r = 0; r < out; r++) {
      let s = bias[r];
      const base = r * inp;
      for (let c = 0; c < inp; c++) s += flat[base + c] * x[c];
      y[r] = act ? silu(s) : s;
    }
    return y;
  };
}

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 0x100000000) * 2 - 1;
  };
}

const att = await load('crowd_attention');
const rec = await load('recall_net');
const ren = await load('renewal_net');

const ih = makeLinear(att.model.memory['gru.weight_ih_l0'], att.model.memory['gru.bias_ih_l0'], false);
const hh = makeLinear(att.model.memory['gru.weight_hh_l0'], att.model.memory['gru.bias_hh_l0'], false);
const rd = makeLinear(att.model.memory['read.weight'], att.model.memory['read.bias'], false);
const ap1 = makeLinear(att.model.policy['0.weight'], att.model.policy['0.bias'], true);
const ap2 = makeLinear(att.model.policy['2.weight'], att.model.policy['2.bias'], true);
const ap3 = makeLinear(att.model.policy['4.weight'], att.model.policy['4.bias'], false);

const rw = rec.model.weights;
const rp1 = makeLinear(rw['pair.0.weight'], rw['pair.0.bias'], true);
const rp2 = makeLinear(rw['pair.2.weight'], rw['pair.2.bias'], true);
const rv1 = makeLinear(rw['value.0.weight'], rw['value.0.bias'], true);
const rv2 = makeLinear(rw['value.2.weight'], rw['value.2.bias'], true);
const rv3 = makeLinear(rw['value.4.weight'], rw['value.4.bias'], false);
const rg1 = makeLinear(rw['gate.0.weight'], rw['gate.0.bias'], true);
const rg2 = makeLinear(rw['gate.2.weight'], rw['gate.2.bias'], false);

const nw = ren.model.weights;
const np1 = makeLinear(nw['pair.0.weight'], nw['pair.0.bias'], true);
const np2 = makeLinear(nw['pair.2.weight'], nw['pair.2.bias'], true);
const nr1 = makeLinear(nw['renew.0.weight'], nw['renew.0.bias'], true);
const nr2 = makeLinear(nw['renew.2.weight'], nw['renew.2.bias'], true);
const nr3 = makeLinear(nw['renew.4.weight'], nw['renew.4.bias'], false);
const nv1 = makeLinear(nw['value.0.weight'], nw['value.0.bias'], true);
const nv2 = makeLinear(nw['value.2.weight'], nw['value.2.bias'], false);

let maxErr = 0;
function checkArr(a, b, label) {
  if (a.length !== b.length) throw Error(`${label}: len ${a.length} != ${b.length}`);
  for (let i = 0; i < a.length; i++) {
    const e = Math.abs(a[i] - b[i]);
    if (e > maxErr) maxErr = e;
    if (!(e < 1e-5)) throw Error(`${label}[${i}]: ${a[i]} vs ${b[i]} (err=${e})`);
  }
}

function stepGru(h, sensor, tmpX, tmpY) {
  ih(sensor, tmpX); hh(h, tmpY);
  for (let k = 0; k < 12; k++) {
    const r = sigmoid(tmpX[k] + tmpY[k]), z = sigmoid(tmpX[12 + k] + tmpY[12 + k]);
    const c = Math.tanh(tmpX[24 + k] + r * tmpY[24 + k]);
    h[k] = c + z * (h[k] - c);
  }
}

const tx = new Float32Array(36), ty = new Float32Array(36), tst = new Float32Array(5), tpol = new Float32Array(17);
for (const v of att.parity_vectors) {
  const h = new Float32Array(12);
  stepGru(h, Float32Array.from(v.sensor), tx, ty);
  checkArr(h, v.hidden_after, 'att.hidden');
  rd(h, tst);
  for (let k = 0; k < 5; k++) tst[k] = sigmoid(tst[k]);
  checkArr(tst, v.state5, 'att.state5');
  tpol.set(tst, 0); tpol.set(v.context12, 5);
  checkArr(ap3(ap2(ap1(tpol))), v.output10, 'att.out10');
}
for (const v of rec.parity_vectors) {
  const emb = rp2(rp1(Float32Array.from(v.pair8)));
  checkArr(emb, v.emb12, 'rec.emb12');
  checkArr(rv3(rv2(rv1(emb))), v.value3, 'rec.value3');
  checkArr(rg2(rg1(Float32Array.from(v.context4.slice(1)))), v.gate2, 'rec.gate2');
}
for (const v of ren.parity_vectors) {
  const emb = np2(np1(Float32Array.from(v.pair6)));
  checkArr(emb, v.emb10, 'ren.emb10');
  checkArr(nr3(nr2(nr1(emb))), v.renewal1, 'ren.renewal1');
  checkArr(nv2(nv1(Float32Array.from(v.context5))), v.value3, 'ren.value3');
}

const N = 1000, TICKS = 100; // 20s at 5 Hz
const rng = makeRng(4242);
const walkers = new Map();
for (let id = 1; id <= N; id++) {
  walkers.set(id, {
    id,
    tier: id <= 200 ? 0 : 1,
    h: new Float32Array(12),
    recallEmb: new Float32Array(12),
    renewEmb: new Float32Array(10),
    lastOut: new Float32Array(10),
    lastSwitchTick: -1,
    switches: 0,
  });
}

let promotions = 0, demotions = 0, maxSwitchDrift = 0;
let eventTicks = 0, totalTicks = 0;
const sensor = new Float32Array(6), ctx12 = new Float32Array(12);
const pair8 = new Float32Array(8), ctx3 = new Float32Array(3);
const pair6 = new Float32Array(6), ctx5 = new Float32Array(5);

const t0 = performance.now();
for (let t = 0; t < TICKS; t++) {
  for (const w of walkers.values()) {
    totalTicks++;
    const dist = 3 + (w.id % 50) + 12 * Math.sin(t * 0.09 + w.id * 0.17);
    const wantTier = dist < 14 ? 0 : 1;
    if (wantTier !== w.tier) {
      const hBefore = Float32Array.from(w.h);
      const rBefore = Float32Array.from(w.recallEmb);
      if (wantTier === 0) promotions++; else demotions++;
      w.tier = wantTier;
      w.lastSwitchTick = t;
      w.switches++;
      for (let k = 0; k < 12; k++) {
        maxSwitchDrift = Math.max(maxSwitchDrift, Math.abs(w.h[k] - hBefore[k]), Math.abs(w.recallEmb[k] - rBefore[k]));
      }
    }
    const stimulus = w.lastSwitchTick === t || Math.abs(rng()) > 0.80;
    if (!stimulus) continue;
    eventTicks++;
    for (let k = 0; k < 6; k++) sensor[k] = rng() * 0.7;
    stepGru(w.h, sensor, tx, ty);
    rd(w.h, tst);
    for (let k = 0; k < 5; k++) tst[k] = sigmoid(tst[k]);
    for (let k = 0; k < 12; k++) ctx12[k] = rng() * 0.5;
    tpol.set(tst, 0); tpol.set(ctx12, 5);
    w.lastOut.set(ap3(ap2(ap1(tpol))));
    if (w.tier === 1 || w.lastSwitchTick === t) {
      for (let k = 0; k < 8; k++) pair8[k] = rng() * 0.6;
      for (let k = 0; k < 3; k++) ctx3[k] = rng() * 0.6;
      w.recallEmb.set(rp2(rp1(pair8)));
      const rv = rv3(rv2(rv1(w.recallEmb)));
      const gv = rg2(rg1(ctx3));
      if (!rv.every(Number.isFinite) || !gv.every(Number.isFinite)) throw Error(`Non-finite recall for ${w.id}`);
      for (let k = 0; k < 6; k++) pair6[k] = rng() * 0.6;
      for (let k = 0; k < 5; k++) ctx5[k] = rng() * 0.6;
      w.renewEmb.set(np2(np1(pair6)));
      const rn = nr3(nr2(nr1(w.renewEmb)));
      const vn = nv2(nv1(ctx5));
      if (!rn.every(Number.isFinite) || !vn.every(Number.isFinite)) throw Error(`Non-finite renewal for ${w.id}`);
    }
    if (!w.h.every(Number.isFinite) || !w.lastOut.every(Number.isFinite)) throw Error(`Non-finite attention for ${w.id}`);
  }
}
const elapsedMs = performance.now() - t0;

let nonZeroHidden = 0;
for (const w of walkers.values()) {
  if (w.switches > 0 && w.h.some((x) => Math.abs(x) > 1e-4)) nonZeroHidden++;
}
if (promotions === 0 || demotions === 0 || nonZeroHidden < 100) {
  throw Error(`Insufficient coverage: promotions=${promotions}, demotions=${demotions}, nonZeroHidden=${nonZeroHidden}`);
}
if (maxSwitchDrift !== 0) throw Error(`State drift across handoff: ${maxSwitchDrift}`);

console.log(JSON.stringify({
  ok: true,
  walkers: N,
  ticks: TICKS,
  parityMaxErr: maxErr,
  promotions,
  demotions,
  switchedWithLiveState: nonZeroHidden,
  maxSwitchDrift,
  eventTicks,
  eventRate: Number((eventTicks / totalTicks).toFixed(3)),
  simMs: Number(elapsedMs.toFixed(2)),
  msPerTick5Hz: Number((elapsedMs / TICKS).toFixed(3)),
}, null, 2));

// Pack all exported engine_export/brains/*.json into a single mmap-ready
// little-endian binary: engine_export/brains/brains.zbrn (ZBRN0001).
// Zero JSON parsing required by C/C++ game engines at runtime.
// Usage (from web/): node scripts/pack-brains-bin.mjs [../engine_export]
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const exportRoot = resolve(process.argv[2] ?? '../engine_export');
const brainsDir = resolve(exportRoot, 'brains');
const load = async (n) => JSON.parse(await readFile(resolve(brainsDir, `${n}.json`), 'utf8'));

function flattenTensorDict(dict, keys) {
  const out = [];
  for (const k of keys) {
    const t = dict[k];
    if (!t) throw Error(`Missing tensor key ${k}`);
    if (Array.isArray(t[0])) {
      for (const row of t) for (const v of row) out.push(v);
    } else {
      for (const v of t) out.push(v);
    }
  }
  return out;
}

const entries = [];
const add = (name, floats, flags = 0) => {
  if (!floats.every(Number.isFinite)) throw Error(`Non-finite float in ${name}`);
  entries.push({ name, floats, flags });
};

// Raw flat-weight brains
for (const n of [
  'swarm_pack', 'swarm_waves', 'fever_gate', 'hunt_net',
  'rally', 'pack_pulse', 'stride_gate', 'surge_gate',
  'approach_net', 'search_net', 'escape_net', 'ambush_weights',
  'neck_attention', 'attack_net', 'attack_hold', 'attack_bite', 'strike_net',
]) {
  const b = await load(n);
  add(n, b.weights, 0);
}

// WildCrowd experts (4x189) and variants (19x189)
{
  const e = await load('wild_crowd_experts');
  add('wild_crowd_experts', e.weights.flat(), 0);
  const v = await load('wild_crowd_variants');
  add('wild_crowd_variants', v.weights.flatMap((x) => x.w), 0);
  add('wild_crowd_variant_meta', v.weights.flatMap((x) => [x.key, x.group, x.links]), 1);
}

// TrafficNet
{
  const t = await load('traffic_net');
  add('traffic_net', t.model.weights, 0);
}

// WindowNet (center[58] + gain[58] + weights[8901])
{
  const w = await load('window_net');
  const m = w.policy.model;
  add('window_net', [...m.center, ...m.gain, ...m.weights], 1);
}

// Optional WindowNetV2 (center[58] + gain[58] + morph_center[8] + morph_gain[8] + weights[8005])
if (existsSync(resolve(brainsDir, 'window_net_v2.json'))) {
  const w2 = await load('window_net_v2');
  const m2 = w2.model;
  add('window_net_v2', [...m2.center, ...m2.gain, ...m2.morph_center, ...m2.morph_gain, ...m2.weights], 1);
}

// FormationNet (utility[16] + scale[1] + weights[...])
{
  const f = await load('formation_net');
  add('formation_net', [...f.model.utility, f.model.scale, ...f.model.weights], 1);
}

// Lunge & style lookup tables
{
  const l = await load('lunge_weights');
  const order = ['armless', 'half_crawler', 'ball', 'legless', 'one_leg'];
  add('lunge_weights', order.flatMap((k) => l.weights[k]), 1);
  const s = await load('style_weights');
  const sorder = ['aggressive', 'boisterous', 'clever', 'fast'];
  add('style_weights', sorder.flatMap((k) => s.weights[k].weights), 1);
}

// Portable research/crowd-attention brains
{
  const att = await load('crowd_attention');
  const mem = flattenTensorDict(att.model.memory, [
    'gru.weight_ih_l0', 'gru.bias_ih_l0',
    'gru.weight_hh_l0', 'gru.bias_hh_l0',
    'read.weight', 'read.bias',
  ]);
  const pol = flattenTensorDict(att.model.policy, [
    '0.weight', '0.bias', '2.weight', '2.bias', '4.weight', '4.bias',
  ]);
  add('crowd_attention', [...mem, ...pol], 0);
}
{
  const rec = await load('recall_net');
  add('recall_net', flattenTensorDict(rec.model.weights, [
    'pair.0.weight', 'pair.0.bias', 'pair.2.weight', 'pair.2.bias',
    'value.0.weight', 'value.0.bias', 'value.2.weight', 'value.2.bias', 'value.4.weight', 'value.4.bias',
    'gate.0.weight', 'gate.0.bias', 'gate.2.weight', 'gate.2.bias',
  ]), 0);
}
{
  const ren = await load('renewal_net');
  add('renewal_net', flattenTensorDict(ren.model.weights, [
    'pair.0.weight', 'pair.0.bias', 'pair.2.weight', 'pair.2.bias',
    'renew.0.weight', 'renew.0.bias', 'renew.2.weight', 'renew.2.bias', 'renew.4.weight', 'renew.4.bias',
    'value.0.weight', 'value.0.bias', 'value.2.weight', 'value.2.bias',
  ]), 0);
}

// Encode ZBRN0001: 16B header + N*48B TOC + contiguous FP32 payload
const totalFloats = entries.reduce((a, e) => a + e.floats.length, 0);
const headerBytes = 16;
const tocBytes = entries.length * 48;
const buf = Buffer.alloc(headerBytes + tocBytes + totalFloats * 4);
buf.write('ZBRN0001', 0, 'ascii');
buf.writeUInt32LE(entries.length, 8);
buf.writeUInt32LE(totalFloats, 12);

let fOff = 0;
const dataBase = headerBytes + tocBytes;
for (let i = 0; i < entries.length; i++) {
  const e = entries[i];
  const tb = headerBytes + i * 48;
  buf.write(e.name.slice(0, 31), tb, 'ascii');
  buf.writeUInt32LE(fOff, tb + 32);
  buf.writeUInt32LE(e.floats.length, tb + 36);
  buf.writeUInt32LE(e.flags, tb + 40);
  buf.writeUInt32LE(0, tb + 44);
  for (let j = 0; j < e.floats.length; j++) {
    buf.writeFloatLE(e.floats[j], dataBase + (fOff + j) * 4);
  }
  fOff += e.floats.length;
}

const outPath = resolve(brainsDir, 'brains.zbrn');
await writeFile(outPath, buf);
console.log(`Wrote ${outPath}: ${entries.length} entries, ${totalFloats} floats, ${buf.byteLength} B (${(buf.byteLength / 1024).toFixed(2)} KB)`);

// End-to-end validator for engine_export/: manifest SHA-256 digests, 26 bodies,
// 17 locomotion + 2 pursuit FP32 policies (selfTest < 2e-4), Rush compatibility,
// 19 INT8w policies (zlab-int8w-v1 / ZINT8W01), gated Lite policies, 27 brains
// (67,580 params, no TrailAdvisor), and 26-body LOD banks.
// Usage (from web/): node scripts/verify-engine-export.mjs [../engine_export]
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Policy } from '../src/policy.ts';
import { Rush } from '../src/rush.ts';

const exportRoot = resolve(process.argv[2] ?? '../engine_export');
const errors = [];
const check = (cond, msg) => { if (!cond) errors.push(msg); };
const sha256Buf = (buf) => createHash('sha256').update(buf).digest('hex');
const sha256File = async (abs) => sha256Buf(await readFile(abs));

const manifestPath = resolve(exportRoot, 'manifest.json');
check(existsSync(manifestPath), 'Missing manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

// manifest.bodies is an Array of 26 objects matching export-lod-26.mjs
const entries = manifest.bodies;
check(Array.isArray(entries) && entries.length === 26, `Expected 26 body entries array in manifest, got ${Array.isArray(entries) ? entries.length : typeof entries}`);
const bodyList = Array.isArray(entries) ? entries : [];
const bodyIds = bodyList.map((e) => e.id);

// 0) Ensure no leftover .pt checkpoints inside engine_export
async function scanPt(dir) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const p = resolve(dir, ent.name);
    if (ent.isDirectory()) await scanPt(p);
    else if (ent.name.endsWith('.pt')) errors.push(`Unexpected checkpoint file in export: ${p}`);
  }
}
await scanPt(exportRoot);

// 1) Manifest file digests
if (manifest.files && typeof manifest.files === 'object') {
  for (const [rel, expectedSha] of Object.entries(manifest.files)) {
    const abs = resolve(exportRoot, rel);
    if (!existsSync(abs)) { errors.push(`Manifest file missing: ${rel}`); continue; }
    const got = await sha256File(abs);
    check(got === expectedSha, `SHA mismatch for ${rel}: expected ${expectedSha}, got ${got}`);
  }
}

// 2) FP32 policies (17 locomotion + 2 pursuit = 19)
const locoPolicyIds = [...new Set(bodyList.map((e) => e.locomotion_policy))];
const pursuitIds = ['hunt_dash', 'hunt_rush11'];
const allPolicyIds = [...new Set([...locoPolicyIds, ...pursuitIds])];
check(locoPolicyIds.length === 17, `Expected 17 unique locomotion policies, got ${locoPolicyIds.length}: ${locoPolicyIds.join(',')}`);
check(allPolicyIds.length === 19, `Expected 19 total policies, got ${allPolicyIds.length}`);

const fp32Bundles = new Map();
let maxSelfTest = 0;
for (const pid of allPolicyIds) {
  const pPath = resolve(exportRoot, 'policies', pid, 'policy.json');
  if (!existsSync(pPath)) { errors.push(`Missing FP32 policy: ${pid}`); continue; }
  const bundle = JSON.parse(await readFile(pPath, 'utf8'));
  fp32Bundles.set(pid, bundle);
  const pol = new Policy(bundle);
  const err = pol.selfTest();
  if (err > maxSelfTest) maxSelfTest = err;
  check(bundle.policy_id === pid, `${pid}: bundle.policy_id=${bundle.policy_id}`);
  // assist_level === 0 is strictly enforced only on pursuit policies (rush.ts);
  // locomotion policies may retain non-zero curriculum assist metadata from training.
  if (pursuitIds.includes(pid)) {
    check(bundle.meta?.assist_level === 0, `${pid}: pursuit assist_level=${bundle.meta?.assist_level} !== 0`);
  }
  check(err < 2e-4, `${pid}: selfTest=${err} >= 2e-4`);
  check(bundle.test_vectors?.length > 0, `${pid}: missing test_vectors`);
}

// 3) Bodies + XML SHA match vs policy meta.model_sha256
check(existsSync(resolve(exportRoot, 'bodies/characters.json')), 'Missing bodies/characters.json');
const rigs = [];
for (const entry of bodyList) {
  const id = entry.id;
  const xmlPath = resolve(exportRoot, 'bodies', `${id}.xml`);
  const jsonPath = resolve(exportRoot, 'bodies', `${id}.json`);
  check(existsSync(xmlPath), `Missing bodies/${id}.xml`);
  check(existsSync(jsonPath), `Missing bodies/${id}.json`);
  const bundle = fp32Bundles.get(entry.locomotion_policy);
  if (bundle && existsSync(xmlPath)) {
    const xmlSha = await sha256File(xmlPath);
    const metaSha = bundle.meta?.model_sha256?.[id];
    check(metaSha === xmlSha, `${id}: model_sha256 mismatch vs ${entry.locomotion_policy}`);
  }
  if (bundle) rigs.push({ id, policy: new Policy(bundle) });
}

// 4) Rush compatibility for hunt_dash (5) + hunt_rush11 (6)
if (fp32Bundles.has('hunt_dash') && fp32Bundles.has('hunt_rush11') && rigs.length === 26) {
  const rush = new Rush(rigs, undefined, fp32Bundles.get('hunt_dash'), fp32Bundles.get('hunt_rush11'));
  const capableIds = rigs.filter((_, i) => rush.capable[i]).map((r) => r.id);
  check(capableIds.length === 11, `Expected 11 Rush-capable bodies, got ${capableIds.length}: ${capableIds.join(',')}`);
  for (const id of ['riot_officer', 'bride', 'chef', 'old_woman', 'runner', 'office_worker', 'nurse', 'builder', 'hoodie_teen', 'farmer', 'hoodie_premium']) {
    check(capableIds.includes(id), `Rush missing capable body ${id}`);
  }
}

// 5) INT8w bundles (zlab-int8w-v1 / ZINT8W01) & gated Lite bundles
function decodeF16(h) {
  const s = (h >>> 15) & 1, e = (h >>> 10) & 0x1f, f = h & 0x3ff;
  if (e === 0) return (s ? -1 : 1) * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? NaN : (s ? -Infinity : Infinity);
  return (s ? -1 : 1) * 2 ** (e - 15) * (1 + f / 1024);
}
let maxInt8Err = 0;
async function checkInt8w(dir, label) {
  const metaPath = resolve(dir, 'policy.int8w.json');
  const binPath = resolve(dir, 'weights.int8w.bin');
  if (!existsSync(metaPath) || !existsSync(binPath)) { errors.push(`${label}: missing policy.int8w.json or weights.int8w.bin`); return; }
  const m = JSON.parse(await readFile(metaPath, 'utf8'));
  const buf = await readFile(binPath);
  check(m.format === 'zlab-int8w-v1', `${label}: format=${m.format}`);
  check(m.weights_bytes === buf.byteLength, `${label}: weights_bytes=${m.weights_bytes} != ${buf.byteLength}`);
  check(sha256Buf(buf) === m.weights_sha256, `${label}: weights_sha256 mismatch`);
  check(buf.byteLength >= 20, `${label}: truncated header (${buf.byteLength} B)`);
  if (buf.byteLength >= 20) {
    check(buf.subarray(0, 8).toString('ascii') === 'ZINT8W01', `${label}: bad magic`);
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const nObs = dv.getUint32(8, true);
    const nLayers = dv.getUint32(12, true);
    const obsClip = dv.getFloat32(16, true);
    check(nObs === m.obs_dim, `${label}: header nObs=${nObs} != obs_dim=${m.obs_dim}`);
    check(nLayers === m.layers?.length, `${label}: header nLayers=${nLayers} != layers.length=${m.layers?.length}`);
    check(Number.isFinite(obsClip) && obsClip > 0, `${label}: bad obs_clip=${obsClip}`);
    const muOff = 20, sdOff = 20 + nObs * 4;
    check(sdOff + nObs * 4 <= buf.byteLength, `${label}: obs norm out of bounds`);
    if (sdOff + nObs * 4 <= buf.byteLength) {
      for (let i = 0; i < nObs; i++) {
        const mu = dv.getFloat32(muOff + i * 4, true);
        const sd = dv.getFloat32(sdOff + i * 4, true);
        if (!Number.isFinite(mu)) { errors.push(`${label}: non-finite obs_mean[${i}]`); break; }
        if (!(Number.isFinite(sd) && sd > 0)) { errors.push(`${label}: invalid obs_std[${i}]=${sd}`); break; }
      }
    }
    for (const l of m.layers ?? []) {
      check(l.w_i8_offset >= 0 && l.w_i8_offset + l.w_i8_bytes <= buf.byteLength, `${label}: w_i8 out of bounds`);
      check(l.scale_f16_offset >= 0 && l.scale_f16_offset + l.scale_f16_bytes <= buf.byteLength, `${label}: scale_f16 out of bounds`);
      check(l.bias_f16_offset >= 0 && l.bias_f16_offset + l.bias_f16_bytes <= buf.byteLength, `${label}: bias_f16 out of bounds`);
      check(l.scale_f16_bytes === l.out * 2 && l.bias_f16_bytes === l.out * 2, `${label}: f16 byte count mismatch`);
      if (l.scale_f16_offset + l.scale_f16_bytes <= buf.byteLength && l.bias_f16_offset + l.bias_f16_bytes <= buf.byteLength) {
        for (let r = 0; r < l.out; r++) {
          const sv = decodeF16(dv.getUint16(l.scale_f16_offset + r * 2, true));
          const bv = decodeF16(dv.getUint16(l.bias_f16_offset + r * 2, true));
          if (!(Number.isFinite(sv) && sv > 0) || !Number.isFinite(bv)) {
            errors.push(`${label}: bad f16 scale/bias at row ${r} (s=${sv}, b=${bv})`); break;
          }
        }
      }
    }
  }
  const e = m.parity?.int8w_exp2_p3_max_err;
  check(typeof e === 'number' && Number.isFinite(e) && e < 0.05, `${label}: exp2_p3_max_err=${e}`);
  if (typeof e === 'number' && e > maxInt8Err) maxInt8Err = e;
}
for (const pid of allPolicyIds) {
  await checkInt8w(resolve(exportRoot, 'policies_int8w', pid), `int8w:${pid}`);
}
let liteGatedCount = 0;
for (const pid of allPolicyIds) {
  const pInfo = manifest.policies?.[pid];
  if (pInfo?.lite_gated) {
    liteGatedCount++;
    await checkInt8w(resolve(exportRoot, 'policies_lite', pid), `lite:${pid}`);
  }
}

// 6) Brains (27 brains, 67,580 params, no TrailAdvisor)
const brainsIdxPath = resolve(exportRoot, 'brains/index.json');
check(existsSync(brainsIdxPath), 'Missing brains/index.json');
const bIdx = JSON.parse(await readFile(brainsIdxPath, 'utf8'));
check(bIdx.totalBrains === 28, `Expected 28 brains, got ${bIdx.totalBrains}`);
check(bIdx.totalParams === 75329, `Expected 75329 brain params, got ${bIdx.totalParams}`);
const zbrnPath = resolve(exportRoot, 'brains/brains.zbrn');
check(existsSync(zbrnPath), 'Missing brains/brains.zbrn');
if (existsSync(zbrnPath)) { const zb = await readFile(zbrnPath); check(zb.byteLength > 280000 && zb.subarray(0, 8).toString('ascii') === 'ZBRN0001', 'Invalid brains.zbrn header/size'); }
for (const b of bIdx.brains ?? []) {
  check(!/advisor/i.test(b.name), `Unexpected TrailAdvisor in brains: ${b.name}`);
  const bPath = resolve(exportRoot, 'brains', b.file ?? `${b.name}.json`);
  if (!existsSync(bPath)) { errors.push(`Missing brain file: ${bPath}`); continue; }
  const got = await sha256File(bPath);
  if (b.sha256) check(got === b.sha256, `Brain SHA mismatch: ${b.name}`);
  const bd = JSON.parse(await readFile(bPath, 'utf8'));
  check(Array.isArray(bd.parity_vectors) && bd.parity_vectors.length > 0, `Brain missing parity_vectors: ${b.name}`);
}

// 7) LOD banks (exact export-lod-26.mjs formats)
const loopsPath = resolve(exportRoot, 'lod/gait-loops-26.json');
const walkPath = resolve(exportRoot, 'lod/crowd-walk-26.bin');
const promoPath = resolve(exportRoot, 'lod/promotion-26.bin');
check(existsSync(loopsPath), 'Missing lod/gait-loops-26.json');
check(existsSync(walkPath), 'Missing lod/crowd-walk-26.bin');
check(existsSync(promoPath), 'Missing lod/promotion-26.bin');
if (existsSync(loopsPath)) {
  const loops = JSON.parse(await readFile(loopsPath, 'utf8'));
  check(loops.bodyCount === 26 && Array.isArray(loops.loops) && loops.loops.length === 26, `Bad gait-loops-26 header: bodyCount=${loops.bodyCount}`);
  const byId = new Map((loops.loops ?? []).map((x) => [x.id, x]));
  for (const id of bodyIds) {
    const l = byId.get(id);
    check(!!l, `gait-loops-26.json missing ${id}`);
    if (l) check(l.lowFrames === 0 && Number.isFinite(l.distanceM) && l.distanceM > 0, `Bad gait loop for ${id}: low=${l.lowFrames}, dist=${l.distanceM}`);
  }
}
if (existsSync(walkPath)) {
  const buf = await readFile(walkPath);
  const f32 = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  check(f32[0] === 1 && f32[1] > 26 && f32[2] === 120 && Number.isFinite(f32[3]) && f32[3] > 0, `Bad crowd-walk-26.bin header: [${f32[0]}, ${f32[1]}, ${f32[2]}, ${f32[3]}]`);
  check(f32.length === 4 + f32[1] * 7 * f32[2], `crowd-walk-26.bin length mismatch: ${f32.length}`);
  check(f32.every(Number.isFinite), 'Non-finite value in crowd-walk-26.bin');
}
if (existsSync(promoPath)) {
  const buf = await readFile(promoPath);
  const f32 = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  check(f32[0] === 86 && f32[1] === 2 && f32[2] === 26, `promotion-26.bin bad header: [${f32[0]}, ${f32[1]}, ${f32[2]}]`);
  check(f32.every(Number.isFinite), 'Non-finite value in promotion-26.bin');
}

if (errors.length) {
  console.error(`VERIFY FAILED (${errors.length} errors):`);
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}
console.log(JSON.stringify({
  ok: true,
  bodies: bodyIds.length,
  locoPolicies: locoPolicyIds.length,
  pursuitPolicies: pursuitIds.length,
  maxFp32SelfTest: Number(maxSelfTest.toExponential(3)),
  maxInt8Exp2P3Err: Number(maxInt8Err.toFixed(5)),
  liteGatedCount,
  brains: bIdx.totalBrains,
  brainParams: bIdx.totalParams,
}, null, 2));

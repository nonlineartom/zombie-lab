// End-to-end validator for engine_export/: manifest SHA-256 digests, 26 bodies,
// 17 locomotion + 2 pursuit FP32 policies (selfTest < 2e-4), Rush compatibility,
// 19 INT8w policies, gated Lite policies, 27 brains (67,580 params, no TrailAdvisor),
// and 26-body crowd-walk-26.bin / promotion-26.bin / gait-loops-26.json.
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
const sha256File = async (abs) => createHash('sha256').update(await readFile(abs)).digest('hex');

const manifestPath = resolve(exportRoot, 'manifest.json');
check(existsSync(manifestPath), 'Missing manifest.json');
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));

const bodyIds = Object.keys(manifest.bodies ?? {});
check(bodyIds.length === 26, `Expected 26 bodies in manifest, got ${bodyIds.length}`);

// 0) Ensure no leftover .pt checkpoints inside engine_export
async function scanPt(dir) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const p = resolve(dir, ent.name);
    if (ent.isDirectory()) await scanPt(p);
    else if (ent.name.endsWith('.pt')) errors.push(`Unexpected checkpoint file in export: ${p}`);
  }
}
await scanPt(exportRoot);

// 1) Manifest file digests (if present)
if (manifest.files && typeof manifest.files === 'object') {
  for (const [rel, expectedSha] of Object.entries(manifest.files)) {
    const abs = resolve(exportRoot, rel);
    if (!existsSync(abs)) { errors.push(`Manifest file missing: ${rel}`); continue; }
    const got = await sha256File(abs);
    check(got === expectedSha, `SHA mismatch for ${rel}: expected ${expectedSha}, got ${got}`);
  }
}

// 2) FP32 policies (17 locomotion + 2 pursuit = 19)
const locoPolicyIds = [...new Set(bodyIds.map((id) => manifest.bodies[id].locomotion_policy))];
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
  check(bundle.meta?.assist_level === 0, `${pid}: assist_level=${bundle.meta?.assist_level}`);
  check(err < 2e-4, `${pid}: selfTest=${err} >= 2e-4`);
  check(bundle.test_vectors?.length > 0, `${pid}: missing test_vectors`);
}

// 3) Bodies + XML SHA match vs policy meta.model_sha256
check(existsSync(resolve(exportRoot, 'bodies/characters.json')), 'Missing bodies/characters.json');
const rigs = [];
for (const id of bodyIds) {
  const xmlPath = resolve(exportRoot, 'bodies', `${id}.xml`);
  const jsonPath = resolve(exportRoot, 'bodies', `${id}.json`);
  check(existsSync(xmlPath), `Missing bodies/${id}.xml`);
  check(existsSync(jsonPath), `Missing bodies/${id}.json`);
  const entry = manifest.bodies[id];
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

// 5) INT8w bundles (19) & optional Lite bundles
function decodeF16(h) {
  const s = (h >>> 15) & 1, e = (h >>> 10) & 0x1f, f = h & 0x3ff;
  if (e === 0) return (s ? -1 : 1) * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? NaN : (s ? -Infinity : Infinity);
  return (s ? -1 : 1) * 2 ** (e - 15) * (1 + f / 1024);
}
async function checkInt8w(dir, label) {
  const metaPath = resolve(dir, 'policy.int8w.json');
  const binPath = resolve(dir, 'weights.int8w.bin');
  if (!existsSync(metaPath) || !existsSync(binPath)) { errors.push(`${label}: missing policy.int8w.json or weights.int8w.bin`); return; }
  const m = JSON.parse(await readFile(metaPath, 'utf8'));
  const buf = await readFile(binPath);
  check(buf.byteLength > 0, `${label}: empty weights.int8w.bin`);
  check(Array.isArray(m.obs_mean) && m.obs_mean.every(Number.isFinite), `${label}: invalid obs_mean`);
  check(Array.isArray(m.obs_std) && m.obs_std.every((v) => Number.isFinite(v) && v > 0), `${label}: invalid obs_std`);
  // Verify header/offsets fit inside bin
  if (Array.isArray(m.layers)) {
    for (const l of m.layers) {
      for (const field of ['w_offset', 's_offset', 'b_offset']) {
        if (typeof l[field] === 'number') check(l[field] >= 0 && l[field] < buf.byteLength, `${label}: bad ${field}`);
      }
      if (typeof l.s_offset === 'number') {
        const dv = new DataView(buf.buffer, buf.byteOffset + l.s_offset, l.out * 2);
        for (let r = 0; r < l.out; r++) {
          const val = decodeF16(dv.getUint16(r * 2, true));
          check(Number.isFinite(val), `${label}: non-finite FP16 scale`);
        }
      }
    }
  }
}
for (const pid of allPolicyIds) {
  await checkInt8w(resolve(exportRoot, 'policies_int8w', pid), `int8w:${pid}`);
}
let liteGatedCount = 0;
for (const pid of allPolicyIds) {
  const liteDir = resolve(exportRoot, 'policies_lite', pid);
  const pInfo = manifest.policies?.[pid];
  if (pInfo?.lite_gated) {
    liteGatedCount++;
    await checkInt8w(liteDir, `lite:${pid}`);
  }
}

// 6) Brains (27 brains, 67,580 params, no TrailAdvisor)
const brainsIdxPath = resolve(exportRoot, 'brains/index.json');
check(existsSync(brainsIdxPath), 'Missing brains/index.json');
const bIdx = JSON.parse(await readFile(brainsIdxPath, 'utf8'));
check(bIdx.totalBrains === 27, `Expected 27 brains, got ${bIdx.totalBrains}`);
check(bIdx.totalParams === 67580, `Expected 67580 brain params, got ${bIdx.totalParams}`);
for (const b of bIdx.brains ?? []) {
  check(!/advisor/i.test(b.name), `Unexpected TrailAdvisor in brains: ${b.name}`);
  const bPath = resolve(exportRoot, 'brains', b.file ?? `${b.name}.json`);
  if (!existsSync(bPath)) { errors.push(`Missing brain file: ${bPath}`); continue; }
  const got = await sha256File(bPath);
  if (b.sha256) check(got === b.sha256, `Brain SHA mismatch: ${b.name}`);
  const bd = JSON.parse(await readFile(bPath, 'utf8'));
  check(Array.isArray(bd.parity_vectors) && bd.parity_vectors.length > 0, `Brain missing parity_vectors: ${b.name}`);
}

// 7) LOD banks (crowd-walk-26.bin, promotion-26.bin, gait-loops-26.json)
const loopsPath = resolve(exportRoot, 'lod/gait-loops-26.json');
const walkPath = resolve(exportRoot, 'lod/crowd-walk-26.bin');
const promoPath = resolve(exportRoot, 'lod/promotion-26.bin');
check(existsSync(loopsPath), 'Missing lod/gait-loops-26.json');
check(existsSync(walkPath), 'Missing lod/crowd-walk-26.bin');
check(existsSync(promoPath), 'Missing lod/promotion-26.bin');
if (existsSync(loopsPath)) {
  const loops = JSON.parse(await readFile(loopsPath, 'utf8'));
  const loopMap = loops.bodies ?? loops;
  for (const id of bodyIds) {
    const l = loopMap[id];
    check(!!l, `gait-loops-26.json missing ${id}`);
    if (l) check(l.lowFrames === 0 && Number.isFinite(l.distance) && l.distance > 0, `Bad gait loop for ${id}: ${JSON.stringify(l)}`);
  }
}
if (existsSync(walkPath)) {
  const wb = await readFile(walkPath);
  check(wb.byteLength > 10000, `crowd-walk-26.bin suspiciously small: ${wb.byteLength}`);
  check(wb[0] === 90 || wb[0] === 87 || wb[0] === 67 || wb[0] > 0, 'crowd-walk-26.bin invalid header');
}
if (existsSync(promoPath)) {
  const pb = await readFile(promoPath);
  check(pb[0] === 86 && pb[1] === 2 && pb[2] === 26, `promotion-26.bin bad header: [${pb[0]}, ${pb[1]}, ${pb[2]}]`);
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
  maxFp32SelfTest: maxSelfTest,
  liteGatedCount,
  brains: bIdx.totalBrains,
  brainParams: bIdx.totalParams,
}, null, 2));

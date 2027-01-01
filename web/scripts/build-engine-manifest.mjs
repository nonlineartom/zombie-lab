// Assemble engine_export/manifest.json with exact 26-body roster, 19 50 Hz policies,
// Lite gating results, brain/LOD summaries, and SHA-256 digests for all exported files.
// Usage (from web/): node scripts/build-engine-manifest.mjs [../engine_export] [lite_gates.json]
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';

const exportRoot = resolve(process.argv[2] ?? '../engine_export');
const liteGatesPath = process.argv[3] ? resolve(process.argv[3]) : null;
const liteGates = liteGatesPath && existsSync(liteGatesPath)
  ? JSON.parse(await readFile(liteGatesPath, 'utf8'))
  : {};

const sha256File = async (abs) => createHash('sha256').update(await readFile(abs)).digest('hex');

const ROSTER = [
  // Cast 1 — humanoids (engine_humanoid11 + hunt_rush11)
  { id: 'office_worker',  cast: 1, archetype: 'humanoid', crawler: false, locomotion_policy: 'engine_humanoid11', pursuit_policy: 'hunt_rush11', reskin_compatible: true },
  { id: 'nurse',          cast: 1, archetype: 'humanoid', crawler: false, locomotion_policy: 'engine_humanoid11', pursuit_policy: 'hunt_rush11', reskin_compatible: true },
  { id: 'builder',        cast: 1, archetype: 'humanoid', crawler: false, locomotion_policy: 'engine_humanoid11', pursuit_policy: 'hunt_rush11', reskin_compatible: true },
  { id: 'hoodie_teen',    cast: 1, archetype: 'humanoid', crawler: false, locomotion_policy: 'engine_humanoid11', pursuit_policy: 'hunt_rush11', reskin_compatible: true },
  { id: 'farmer',         cast: 1, archetype: 'humanoid', crawler: false, locomotion_policy: 'engine_humanoid11', pursuit_policy: 'hunt_rush11', reskin_compatible: true },
  { id: 'hoodie_premium', cast: 1, archetype: 'humanoid', crawler: false, locomotion_policy: 'engine_humanoid11', pursuit_policy: 'hunt_rush11', reskin_compatible: true },
  // Cast 1 — wildcards
  { id: 'one_arm',        cast: 1, archetype: 'asymmetric_biped', crawler: false, locomotion_policy: 'engine_one_arm',        pursuit_policy: null, reskin_compatible: false },
  { id: 'mutant_arm',     cast: 1, archetype: 'asymmetric_biped', crawler: false, locomotion_policy: 'engine_mutant_arm',     pursuit_policy: null, reskin_compatible: false },
  { id: 'lanky_stalker',  cast: 1, archetype: 'tall_biped',       crawler: false, locomotion_policy: 'engine_lanky_stalker',  pursuit_policy: null, reskin_compatible: false },
  { id: 'bloated_giant',  cast: 1, archetype: 'heavy_giant',      crawler: false, locomotion_policy: 'engine_bloated_giant',  pursuit_policy: null, reskin_compatible: false },
  { id: 'legless',        cast: 1, archetype: 'crawler',          crawler: true,  locomotion_policy: 'engine_legless',        pursuit_policy: null, reskin_compatible: false },
  // Cast 2 — people (cast2_people5 + hunt_dash)
  { id: 'riot_officer',   cast: 2, archetype: 'humanoid', crawler: false, locomotion_policy: 'cast2_people5', pursuit_policy: 'hunt_dash', reskin_compatible: true },
  { id: 'bride',          cast: 2, archetype: 'humanoid', crawler: false, locomotion_policy: 'cast2_people5', pursuit_policy: 'hunt_dash', reskin_compatible: true },
  { id: 'chef',           cast: 2, archetype: 'humanoid', crawler: false, locomotion_policy: 'cast2_people5', pursuit_policy: 'hunt_dash', reskin_compatible: true },
  { id: 'old_woman',      cast: 2, archetype: 'humanoid', crawler: false, locomotion_policy: 'cast2_people5', pursuit_policy: 'hunt_dash', reskin_compatible: true },
  { id: 'runner',         cast: 2, archetype: 'humanoid', crawler: false, locomotion_policy: 'cast2_people5', pursuit_policy: 'hunt_dash', reskin_compatible: true },
  // Cast 2 — wildcards
  { id: 'knuckle_brute',  cast: 2, archetype: 'knuckle_walker',   crawler: false, locomotion_policy: 'engine_knuckle_brute', pursuit_policy: null, reskin_compatible: false },
  { id: 'ball',           cast: 2, archetype: 'compact_biped',    crawler: false, locomotion_policy: 'cast2_ball',           pursuit_policy: null, reskin_compatible: false },
  { id: 'half_crawler',   cast: 2, archetype: 'crawler',          crawler: true,  locomotion_policy: 'engine_half_crawler',  pursuit_policy: null, reskin_compatible: false },
  { id: 'one_leg',        cast: 2, archetype: 'hopper_crawler',   crawler: true,  locomotion_policy: 'engine_one_leg',       pursuit_policy: null, reskin_compatible: false },
  { id: 'big_head',       cast: 2, archetype: 'top_heavy_biped',  crawler: false, locomotion_policy: 'engine_big_head',      pursuit_policy: null, reskin_compatible: false },
  { id: 'tiny_husk',      cast: 2, archetype: 'small_biped',      crawler: false, locomotion_policy: 'cast2_tiny_husk',      pursuit_policy: null, reskin_compatible: false },
  { id: 'armless',        cast: 2, archetype: 'armless_biped',    crawler: false, locomotion_policy: 'cast2_armless',        pursuit_policy: null, reskin_compatible: false },
  { id: 'scythe_arm',     cast: 2, archetype: 'asymmetric_biped', crawler: false, locomotion_policy: 'cast2_scythe_arm',     pursuit_policy: null, reskin_compatible: false },
  { id: 'stilt_legs',     cast: 2, archetype: 'tall_biped',       crawler: false, locomotion_policy: 'cast2_stilt_legs',     pursuit_policy: null, reskin_compatible: false },
  { id: 'two_heads',      cast: 2, archetype: 'multi_head_biped', crawler: false, locomotion_policy: 'cast2_two_heads',      pursuit_policy: null, reskin_compatible: false },
];

const POLICY_IDS = [
  ...new Set([...ROSTER.map((r) => r.locomotion_policy), 'hunt_dash', 'hunt_rush11']),
];

const policies = {};
const fp32Cache = new Map();
for (const pid of POLICY_IDS) {
  const fpPath = resolve(exportRoot, 'policies', pid, 'policy.json');
  const i8Path = resolve(exportRoot, 'policies_int8w', pid, 'policy.int8w.json');
  const litePath = resolve(exportRoot, 'policies_lite', pid, 'policy.int8w.json');
  const fp = JSON.parse(await readFile(fpPath, 'utf8'));
  fp32Cache.set(pid, fp);
  const i8 = existsSync(i8Path) ? JSON.parse(await readFile(i8Path, 'utf8')) : null;
  const lite = existsSync(litePath) ? JSON.parse(await readFile(litePath, 'utf8')) : null;
  const gate = liteGates[pid] ?? {};
  const liteHidden = lite ? lite.layers.slice(0, -1).map((l) => l.out) : null;
  const liteParams = lite ? lite.layers.reduce((a, l) => a + l.in * l.out + l.out, 0) : null;
  policies[pid] = {
    kind: pid.startsWith('hunt_') ? 'pursuit' : 'locomotion',
    bodies: fp.bodies ?? [fp.body],
    obs_dim: fp.obs_dim,
    act_dim: fp.act_dim,
    terrain: fp.terrain ?? 0,
    feeble: fp.feeble ?? 0,
    speed_cmd: fp.speed_cmd,
    action_filter: fp.action_filter,
    assist_level_at_export: fp.meta?.assist_level ?? null,
    train_steps: fp.meta?.train_steps ?? null,
    params_fp32: fp.meta?.params ?? null,
    int8w_bytes: i8?.weights_bytes ?? null,
    int8w_exp2_p3_max_err: i8?.parity?.int8w_exp2_p3_max_err ?? null,
    int8w_exp2_p3_mae: i8?.parity?.int8w_exp2_p3_mae ?? null,
    lite_hidden: liteHidden,
    lite_params: liteParams,
    lite_int8w_bytes: lite?.weights_bytes ?? null,
    lite_exp2_p3_max_err: lite?.parity?.int8w_exp2_p3_max_err ?? null,
    lite_gated: Boolean(gate.lite_gated),
    lite_gate_notes: gate.notes ?? null,
    update_hz: 50,
  };
}

const bodies = [];
for (const r of ROSTER) {
  const fp = fp32Cache.get(r.locomotion_policy);
  const xmlPath = resolve(exportRoot, 'bodies', `${r.id}.xml`);
  const polMeta = policies[r.locomotion_policy];
  bodies.push({
    ...r,
    recommended_runtime_track: polMeta.lite_gated ? 'policies_lite' : 'policies_int8w',
    xml_sha256: await sha256File(xmlPath),
    obs_dim: fp.obs_dim,
    act_dim: fp.act_dim,
    terrain: fp.terrain ?? 0,
    feeble: fp.feeble ?? 0,
  });
}

const brainsIdx = JSON.parse(await readFile(resolve(exportRoot, 'brains/index.json'), 'utf8'));
const lodExists = existsSync(resolve(exportRoot, 'lod/crowd-walk-26.bin'))
  && existsSync(resolve(exportRoot, 'lod/promotion-26.bin'))
  && existsSync(resolve(exportRoot, 'lod/gait-loops-26.json'));

// Hash every file under engine_export/ except manifest.json
const files = {};
async function walk(dir) {
  for (const ent of await readdir(dir, { withFileTypes: true })) {
    const abs = resolve(dir, ent.name);
    if (ent.isDirectory()) await walk(abs);
    else {
      const rel = relative(exportRoot, abs).replaceAll('\\', '/');
      if (rel === 'manifest.json' || ent.name.endsWith('.pt')) continue;
      files[rel] = await sha256File(abs);
    }
  }
}
await walk(exportRoot);
const sortedFiles = Object.fromEntries(Object.keys(files).sort().map((k) => [k, files[k]]));

const manifest = {
  version: 1,
  generated_at: new Date().toISOString(),
  branch: 'train/engine-26-terrain',
  reskin_base: 'engine_humanoid11',
  pursuit_split: {
    cast2_people5: 'hunt_dash',
    engine_humanoid11: 'hunt_rush11',
  },
  counts: {
    bodies: bodies.length,
    locomotion_policies: POLICY_IDS.filter((id) => !id.startsWith('hunt_')).length,
    pursuit_policies: POLICY_IDS.filter((id) => id.startsWith('hunt_')).length,
    total_50hz_policies: POLICY_IDS.length,
    lite_gated_policies: Object.values(policies).filter((p) => p.lite_gated).length,
    brains: brainsIdx.totalBrains,
    brain_params: brainsIdx.totalParams,
  },
  bodies,
  policies,
  brains: {
    index: 'brains/index.json',
    total_brains: brainsIdx.totalBrains,
    total_params: brainsIdx.totalParams,
    total_fp32_bytes: brainsIdx.totalFp32Bytes,
    excluded: brainsIdx.excluded,
  },
  lod: lodExists ? {
    crowd_walk: 'lod/crowd-walk-26.bin',
    promotion: 'lod/promotion-26.bin',
    gait_loops: 'lod/gait-loops-26.json',
  } : null,
  files: sortedFiles,
};

await writeFile(resolve(exportRoot, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log(`Wrote manifest.json: ${bodies.length} bodies, ${POLICY_IDS.length} policies (${manifest.counts.lite_gated_policies} lite-gated), ${Object.keys(sortedFiles).length} hashed files`);

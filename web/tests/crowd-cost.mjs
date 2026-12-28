// Run in web/ with node tests/crowd-cost.mjs [1,11,22,33,44,66] [seed,seed]
// One thread. Same generated bodies, observations, MLPs, urge, motor limits,
// player drive and shared MuJoCo world as the live pack. No rendering, messaging,
// contact analytics, navigation, browser work, or startup in the timed section.
import loadMujoco from '@mujoco/mujoco';
import { cpus } from 'node:os';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { loadCast } from '../src/hordeWorld.ts';
import { Pack } from '../src/pack.ts';
import { SpeedRequest, Traits } from '../src/traits.ts';
import { createFastPolicy } from '../src/fastPolicy.ts';
const fast=process.argv.includes('--fast');

const { cast, spec, manifest } = await loadCast(f => readFile(new URL('../public/lab/' + f, import.meta.url), 'utf8'));
const mj = await loadMujoco();
const { control_dt: dt, substeps } = spec;
const counts = (process.argv[2] || '1,11,22,33,44,66').split(',').map(Number);
const seeds = (process.argv[3] || '42,713').split(',').map(Number);
const hz = Math.round(1 / dt), now = performance.now.bind(performance);

function formation(n) {
  const spots = [];
  for (let r = 2.95, k = 0; spots.length < n; k++, r += 1.78) {
    const num = Math.min(n - spots.length, Math.floor(2 * Math.PI * r / 1.57));
    for (let j = 0; j < num; j++) {
      const a = 2 * Math.PI * (j + k * 0.41) / num;
      spots.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, yaw: a + Math.PI });
    }
  }
  return spots;
}

function checkStart(pack) {
  const sim = pack.sims[0];
  const c = pack.data.contact;
  for (let i = 0; i < pack.data.ncon; i++) {
    const contact = c.get(i);
    const a = sim.bodyRoot[sim.geomBody[contact.geom1]], b = sim.bodyRoot[sim.geomBody[contact.geom2]];
    contact.delete();
    assert(a === 0 || b === 0 || a === b, 'initial body overlap');
  }
  c.delete();
}

function stats(rows, name, count, warnings) {
  const totals = rows.map(r => r.total).sort((a,b) => a - b);
  const number = value => value.toFixed(3);
  const quantile = x => number(totals[Math.ceil(x * rows.length) - 1]);
  const sum = key => rows.reduce((v,r) => v + r[key], 0);
  const mean = key => sum(key) / rows.length;
  const fraction = key => (100 * sum(key) / sum('total')).toFixed(1);
  const wall = sum('total') / 1000, simulated = rows.length * dt;
  console.log([count, name, rows.length, ...[simulated, wall, wall / simulated, mean('total') / count,
    mean('total')].map(number), quantile(0.5), quantile(0.95), quantile(1),
    number(mean('net')), fraction('net'), number(mean('physics')), fraction('physics'),
    number(mean('total') - mean('net') - mean('physics')), mean('contacts').toFixed(1),
    Math.max(...rows.map(r => r.peak)), totals.filter(x => x > dt * 1000).length, warnings].join('\t'));
}

function measure(size) {
  const members = Array.from({ length: size }, (_, i) => cast[i % cast.length]);
  const pack = new Pack(mj, spec, members.map(z => ({ xml: z.xml, opts: z.policy.simOptions })));
  const actors = members.map(({ id, policy }, i) => {
    const sim = pack.sims[i];
    const traits = new Traits(policy.bundle, new URLSearchParams(), manifest.characters);
    traits.fit(sim, id);
    return { sim, policy:fast?createFastPolicy(policy):policy, traits };
  });
  const spawns = formation(size);
  const approach = [], jam = [], all = [];
  let warnings = 0;
  try {
    // First pass warms up the JIT and the WASM kernel. Reset the same model
    // before each measured pass and keep the approaches at the same density.
    for (const seed of [-1, ...seeds]) {
      let state = seed;
      const rand = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296);
      pack.reset(0, 0, spawns);
      checkStart(pack);
      for (const a of actors) {
        a.traits.apply(a.sim);
        a.urge = new SpeedRequest(rand);
      }
      const frames = (seed === -1 ? 2 : 15) * hz;
      for (let k = 0; k < frames; k++) {
        let net = 0, contacts = 0, peak = 0;
        const t0 = now();
        for (let i = 0; i < actors.length; i++) {
          const { sim, traits, policy, urge } = actors[i];
          const speed = urge.next(traits.values.speed, traits.values.lurch, dt);
          const obs = sim.observe(speed);
          const tn = now();
          const action = policy.act(obs);
          net += now() - tn;
          sim.setAction(sim.stir(action, rand));
        }
        const t1 = now();
        for (let j = 0; j < substeps; j++) {
          pack.step(0, 0, spec.player.walk_force_cap);
          const n = pack.data.ncon;
          contacts += n;
          peak = Math.max(peak, n);
        }
        const t2 = now();
        if (seed === -1) continue;
        const row = { total: t2 - t0, net, physics: t2 - t1, contacts: contacts / substeps, peak };
        if (k < 2 * hz) approach.push(row);
        if (k >= 10 * hz) jam.push(row);
        all.push(row);
      }
      assert(Math.abs(pack.data.time - frames * dt) < 1e-6, 'simulation clock mismatch');
      assert(pack.data.qpos.every(Number.isFinite) && pack.data.qvel.every(Number.isFinite));
      const warn = pack.sims[0].warningCount();
      if (seed === -1) assert.equal(warn, 0, 'warnings during warmup');
      else warnings += warn;
    }
    stats(approach, 'approach', size, warnings);
    stats(jam, 'jam', size, warnings);
    stats(all, 'all', size, warnings);
  } finally { pack.dispose(); }
}

console.log('# ' + [new Date().toISOString(), cpus()[0].model, process.arch, process.platform, 'Node ' + process.version,
  'MuJoCo ' + mj.mj_versionString(), 'one thread', 'seeds ' + seeds.join(',')].join(' | '));
console.log('# Reproduce in web/ with node tests/crowd-cost.mjs ' + counts.join(',') + ' ' + seeds.join(',')+(fast?' --fast':''));
console.log('# ' + hz + ' Hz control and ' + hz * substeps + ' Hz physics. One tick = ' + substeps + ' solver steps, budget ' + dt * 1000 + ' ms.');
console.log('# ' + cast[0].id + ' alone, then repeated sets of 11 fitted zombies. Spawn on concentric rings, 2.95 m inner radius, 1.78 m radial pitch.');
console.log('# Each pursues the same initially central player with zero requested velocity on a flat floor. Player can be physically pushed.');
console.log('# Excludes scene, pathfinding, telemetry, messaging, initialization, and 2 s warmup per size. Timers include OS stalls and GC.');
console.log('# Approach = first 2 s. Jam = final 5 s. All = entire 15 s per seed. ncon includes all contacts incl. ground. Warnings are per size across seeds.');
console.log('# Wall is accumulated timed CPU-loop wall time. Ratio = wall / simulated duration. Values >1 miss real time.');
console.log('# MLP = '+(fast?'SIMD':'scalar')+' Policy.act alone. Physics = player drive + muscle limits + stepping + ncon. Rest = observation, urges, stir and actions.');
console.log('N\tphase\tticks\tsim_s\twall_s\tratio\tms_per_z\tmean_ms\tp50_ms\tp95_ms\tmax_ms\tMLP_ms\tMLP_%\tphysics_ms\tphysics_%\trest_ms\tncon_mean\tncon_max\tover_budget_ticks\twarnings');
for (const n of counts) measure(n);

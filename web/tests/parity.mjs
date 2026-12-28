// Replays the native MuJoCo fixture in the WASM engine and reports the first divergence.
// Run from web/:  node tests/parity.mjs
import loadMujoco from '@mujoco/mujoco';
import { readFileSync, writeFileSync } from 'node:fs';
import { Sim } from '../src/sim.ts';

const rd = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const mj = await loadMujoco();
const fx = JSON.parse(rd('../../evidence/parity_fixture.json'));
const sim = new Sim(mj, rd('../../model/lab.xml'), JSON.parse(rd('../../spec/controller_spec.json')));
sim.reset(fx.player_start[0], fx.player_start[1]);
const maxAbs = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const f = new Float64Array(3);
const rows = [];
let firstQ = null, firstObs = null, worstObsBeforeDivergence = 0;
for (let t = 0; t < fx.ticks.length; t++) {
  const k = fx.ticks[t];
  const eObs = maxAbs(sim.observe(fx.speed_cmd), k.obs);
  sim.setAction(k.action);
  for (let s = 0; s < sim.substeps; s++) sim.step(k.v_des[0], k.v_des[1], k.cap);
  sim.pairForceOnZombie(f);
  const eQ = maxAbs(sim.data.qpos, k.qpos), eF = maxAbs(f, k.pair_force);
  rows.push({ t, obs_err: eObs, qpos_err: eQ, pair_force_err: eF });
  if (firstQ === null && eQ > 1e-6) firstQ = t;
  if (firstObs === null && eObs > 1e-4) firstObs = t;
  if (firstQ === null) worstObsBeforeDivergence = Math.max(worstObsBeforeDivergence, eObs);
}
const at = (t) => rows[Math.min(t, rows.length - 1)];
const report = {
  native_mujoco: fx.mujoco, ticks: rows.length,
  first_tick_qpos_err_over_1e6: firstQ, first_tick_obs_err_over_1e4: firstObs,
  worst_obs_err_before_divergence: worstObsBeforeDivergence,
  qpos_err_at_0_5s: at(25).qpos_err, qpos_err_at_1s: at(50).qpos_err, qpos_err_at_2s: at(100).qpos_err, qpos_err_end: at(1e9).qpos_err,
  worst_pair_force_err_N_first_1s: Math.max(...rows.slice(0, 50).map((r) => r.pair_force_err)),
};
console.log(report);
writeFileSync(new URL('../../evidence/parity_report.json', import.meta.url), JSON.stringify({ report, rows }, null, 1));

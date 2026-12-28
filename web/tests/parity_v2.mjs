// Closed-loop twin check: Python (zlab/core.py + BundleActor, native MuJoCo) against sim.ts + policy.ts (WASM MuJoCo).
//   cd train && .venv/bin/python make_parity_fixture_v2.py [--id ID ...]   then, from web/:   node tests/parity_v2.mjs [fixture.json]
// Two passes per case:
//   one tick   every tick starts from the recorded state and is stepped with the recorded action, so any difference in
//              observation, motor targets or resulting state is a difference in the code. The network is compared apart.
//   closed     both sides run free from the same start with the same player commands. Reports the first divergence;
//              contact is chaotic, so rounding (1e-7 in the network) does grow after hard hits.
import loadMujoco from '@mujoco/mujoco';
import { readFileSync } from 'node:fs';
import { Policy } from '../src/policy.ts';
import { Sim } from '../src/sim.ts';

const file = process.argv[2] ?? new URL('./fixtures/parity_v2.json', import.meta.url);
const fx = JSON.parse(readFileSync(file, 'utf8'));
const spec = JSON.parse(readFileSync(new URL('../../spec/controller_spec.json', import.meta.url), 'utf8'));
const mj = await loadMujoco();
const LIMIT = { obs: 1e-6, action: 2e-5, ctrl: 1e-12, forcerange: 1e-12, ctx: 1e-12, qpos_after_tick: 1e-5 }; // one-tick pass; the network is float32, and the two builds of the solver round differently
const DIVERGED = { obs: 1e-3, action: 1e-3, qpos: 1e-4 };
const MIN_CLOSED_TICKS = 25; // the free run must agree for at least half a second

const worstOf = (a, b) => {
  if (a.length !== b.length) throw new Error(`length ${a.length} against ${b.length}`);
  let e = 0, at = -1;
  for (let i = 0; i < a.length; i++) { const x = Math.abs(a[i] - b[i]); if (!(x <= e)) { e = x; at = i; } }
  return [e, at];
};
const sci = (x) => x.toExponential(1);
/** Name of observation element i, for the report. */
function obsName(sim, i) {
  const n = sim.nAct, parts = [['gravity', 3], ['height', 1], ['linvel', 3], ['angvel', 3], ['joint_pos', n], ['joint_vel', n], ['prev_action', n], ['touch', sim.nTouch], ['player_dir', 3], ['range', 1], ['player_vel', 3], ['speed', 1], ['context', sim.ctx.length]];
  for (const [name, len] of parts) { if (i < len) return `${name}[${i}]`; i -= len; }
  return `?[${i}]`;
}

let failed = 0;
for (const c of fx.cases) {
  const policy = new Policy(JSON.parse(c.bundle));
  const sim = new Sim(mj, c.xml, spec, policy.simOptions);
  const problems = [];
  if (sim.obsVersion !== c.obs_version) problems.push(`observation version ${sim.obsVersion}, fixture ${c.obs_version}`);
  const self = policy.selfTest();
  if (!(self < 1e-4)) problems.push(`bundle test vectors off by ${sci(self)}`);
  const setup = (k) => { if (c.setups) sim.setContext(c.setups[k].limbs, c.setups[k].lean, c.setups[k].reach, c.setups[k].vigour, c.setups[k].neck ?? 1); return c.setups ? c.setups[k].speed : c.speed_v1; };

  // ---- one tick at a time from the recorded state
  const worst = { obs: [0, -1, -1], action: [0, -1, -1], ctrl: [0, -1, -1], qpos_after_tick: [0, -1, -1] };
  const note = (key, [e, i], t) => { if (!(e <= worst[key][0])) worst[key] = [e, i, t]; };
  sim.restPose(c.start[0], c.start[1]); // the Python side starts from the rest pose, not from a "start" keyframe
  c.ticks.forEach((k, t) => {
    const d = sim.data;
    d.qpos.set(k.qpos); d.qvel.set(k.qvel); d.qacc_warmstart.set(k.warm); d.sensordata.set(k.touch); sim.prevAction.set(k.prev);
    const obs = sim.observe(setup(k.setup));
    note('obs', worstOf(obs, k.obs), t);
    note('action', worstOf(policy.act(obs), k.action), t);
    sim.setAction(k.action);
    note('ctrl', worstOf(d.ctrl.slice(0, sim.nAct), k.ctrl), t);
    for (let s = 0; s < sim.substeps; s++) sim.step(k.v_des[0], k.v_des[1], k.cap);
    note('qpos_after_tick', worstOf(sim.data.qpos, (c.ticks[t + 1] ?? c.end).qpos), t);
  });
  for (const [key, [e, i, t]] of Object.entries(worst)) if (!(e <= LIMIT[key])) problems.push(`${key} off by ${sci(e)} at tick ${t}, element ${i}${key === 'obs' ? ` (${obsName(sim, i)})` : ''}; limit ${sci(LIMIT[key])}`);
  const fr = worstOf(sim.model.actuator_forcerange.slice(0, 2 * sim.nAct), c.forcerange.flat());
  if (!(fr[0] <= LIMIT.forcerange)) problems.push(`motor torque limits differ by ${sci(fr[0])}, motor ${fr[1] >> 1}`);
  if (c.ctx) { const e = worstOf(sim.ctx, c.ctx); if (!(e[0] <= LIMIT.ctx)) problems.push(`context value ${e[1]} differs by ${sci(e[0])}`); }

  // ---- free run
  const f = new Float64Array(3), first = {}, errAt = [];
  sim.restPose(c.start[0], c.start[1]); // the Python side starts from the rest pose, not from a "start" keyframe
  c.ticks.forEach((k, t) => {
    const diverge = (key, [e, i], what) => { if (!(e <= DIVERGED[key]) && !first[key]) first[key] = { tick: t, time_s: +(t * spec.control_dt).toFixed(2), error: +e.toPrecision(3), element: what ? what(i) : i }; };
    const obs = sim.observe(setup(k.setup));
    diverge('obs', worstOf(obs, k.obs), (i) => obsName(sim, i));
    const act = policy.act(obs);
    diverge('action', worstOf(act, k.action));
    sim.setAction(act);
    for (let s = 0; s < sim.substeps; s++) sim.step(k.v_des[0], k.v_des[1], k.cap);
    sim.pairForceOnZombie(f);
    const q = worstOf(sim.data.qpos, (c.ticks[t + 1] ?? c.end).qpos);
    diverge('qpos', q);
    errAt.push(q[0]);
  });
  const firstTick = Math.min(...Object.values(first).map((x) => x.tick), c.ticks.length);
  const hit = c.ticks.findIndex((k) => Math.hypot(...k.pair_force) > 1);
  if (firstTick < Math.min(MIN_CLOSED_TICKS, c.ticks.length)) problems.push(`free run already diverged at tick ${firstTick}`);

  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${c.policy} on ${c.body ?? 'mannequin'} (obs v${c.obs_version}, ${sim.obsDim} inputs, filter ${sim.actionFilter})`);
  console.log(`     one tick:  obs ${sci(worst.obs[0])}  action ${sci(worst.action[0])}  motor targets ${sci(worst.ctrl[0])}  state after 20 ms ${sci(worst.qpos_after_tick[0])} (tick ${worst.qpos_after_tick[2]})`);
  console.log(`     free run:  ${c.ticks.length} ticks, first player contact tick ${hit < 0 ? 'none' : hit}; ${firstTick < c.ticks.length ? `first divergence ${JSON.stringify(first)}` : 'never diverged'}`);
  console.log(`                state error after 0.5 / 1 / 2 / 4 s and at the end: ${[25, 50, 100, 200, c.ticks.length].filter((n) => n <= errAt.length).map((n) => sci(errAt[n - 1])).join('  ')}`);
  for (const p of problems) console.log(`     ! ${p}`);
  failed += problems.length > 0;
  sim.dispose();
}
console.log(failed ? `${failed} of ${fx.cases.length} cases FAILED` : `all ${fx.cases.length} cases agree (native MuJoCo ${fx.mujoco})`);
process.exit(failed ? 1 : 0);

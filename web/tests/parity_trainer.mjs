// Second half of parity_trainer.py, which records the C training environment and then runs this file.
import loadMujoco from '@mujoco/mujoco';
import { readFileSync } from 'node:fs';
import { Policy } from '../src/policy.ts';
import { Sim } from '../src/sim.ts';

const fx = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const spec = JSON.parse(readFileSync(new URL('../../spec/controller_spec.json', import.meta.url), 'utf8'));
const mj = await loadMujoco();
const policy = fx.bundle ? new Policy(JSON.parse(readFileSync(fx.bundle, 'utf8'))) : null;
const worst = (a, b) => { if (a.length !== b.length) throw new Error(`length ${a.length} against ${b.length}`); let e = 0; for (let i = 0; i < a.length; i++) { const x = Math.abs(a[i] - b[i]); if (!(x <= e)) e = x; } return e; };
const sci = (x) => x.toExponential(1);
let failed = 0;
for (const c of fx.cases) {
  const sim = new Sim(mj, readFileSync(c.xml, 'utf8'), spec, { obsVersion: 2, actionFilter: c.act_filter, vigMuscle: c.vig_muscle ?? 0, limpFlex: c.limp_flex ?? 0, stun: c.stun ?? 0, feeble: c.feeble ?? 0 });
  const ctx = c.start.ctx, [speed, , , , friction, overall] = c.start.misc, problems = [], f = new Float64Array(3);
  // browser: body constants are its own, the individual comes through setContext as from the sliders
  sim.setContext(ctx.slice(0, 4), ctx[5], ctx[6], ctx[7], ctx[4]); // limbs, neck, lean, reach, vigour in the trainer's order
  const eCtx = worst(sim.ctx, ctx); if (!(eCtx < 1e-12)) problems.push(`context differs by ${sci(eCtx)}`);
  const asked = Float64Array.from(sim.model.actuator_forcerange); sim.setStrengths(ctx); if (worst(asked, sim.model.actuator_forcerange) !== 0) problems.push('setContext does not set the motor limits');
  if (!(speed >= c.speed[0] * sim.speedScale - 1e-9 && speed <= c.speed[1] * sim.speedScale + 1e-9)) problems.push(`speed ${speed} outside the range the sliders would give`);
  // two things only training varies, and the state of its tone law
  sim.setStrengths(ctx, overall);
  { // the trainer scales the floor and the zombie by one factor per episode (MuJoCo takes the larger friction of two touching surfaces)
    const fr = sim.model.geom_friction, fl = sim.mj.mj_name2id(sim.model, 5, 'floor'), k = friction / fr[3 * fl];
    for (let g = 0; g < sim.model.ngeom; g++) if (g === fl || sim.bodyRoot[sim.geomBody[g]] === sim.pelvis) fr[3 * g] *= k;
  }
  const load = (s) => { const d = sim.data; d.qpos.set(s.qpos); d.qvel.set(s.qvel); d.qacc_warmstart.set(s.warm); sim.prevAction.set(s.prev); sim.takeTone(s.misc); };
  const drive = (k, extra) => { for (let s = 0; s < sim.substeps; s++) { sim.step(k.misc[1], k.misc[2], k.misc[3]); if (extra) { sim.pairForceOnZombie(f); mj.mj_kinematics(sim.model, sim.data); } } }; // main.ts reads both after every step
  let eObs = 0, eState = 0, ePrev = 0, before = c.start;
  sim.reset(3, 0);
  for (const k of c.ticks) {
    load(before); sim.setAction(k.act); ePrev = Math.max(ePrev, worst(sim.prevAction, k.prev)); drive(k, true);
    eObs = Math.max(eObs, worst(sim.observe(k.misc[0]), k.obs)); eState = Math.max(eState, worst(sim.data.qpos, k.qpos)); before = k;
  }
  if (!(eObs < 2e-3 && eState < 1e-5 && ePrev < 1e-12)) problems.push('one tick from the same state differs');
  let first = c.ticks.length, obs = Float32Array.from(c.obs0);
  load(c.start); mj.mj_forward(sim.model, sim.data); load(c.start);
  c.ticks.forEach((k, t) => { sim.setAction(c.net ? policy.act(obs) : k.act); drive(k, false); obs = sim.observe(k.misc[0]); if (first > t && worst(sim.data.qpos, k.qpos) > 1e-4) first = t; });
  if (first < Math.min(20, c.ticks.length)) problems.push(`free run diverged at tick ${first}`);
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${c.body.padEnd(14)} limbs ${ctx.slice(0, 4).map((x) => x.toFixed(2)).join('/')} neck ${ctx[4].toFixed(2)} vigour ${ctx[7].toFixed(2)}  one tick: obs ${sci(eObs)} state ${sci(eState)}  free run${c.net ? ' with the network' : ''}: ${first < c.ticks.length ? `over 1e-4 at tick ${first}` : `within 1e-4 for all ${first} ticks`}`);
  for (const p of problems) console.log(`     ! ${p}`);
  failed += problems.length > 0;
  sim.dispose();
}
console.log(failed ? `${failed} of ${fx.cases.length} runs FAILED` : `all ${fx.cases.length} runs agree with the training environment`);
process.exit(failed ? 1 : 0);

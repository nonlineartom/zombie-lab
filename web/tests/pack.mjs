// node tests/pack.mjs [seconds=12] — compare each controller against its single-body
// lab and then let all eleven pursue the same player, in one solver.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import loadMujoco from '@mujoco/mujoco';
import { Pack } from '../src/pack.ts';
import { Sim } from '../src/sim.ts';
import { Policy } from '../src/policy.ts';
import { Traits } from '../src/traits.ts';
import { roster } from '../src/roster.ts';

const read = f => readFileSync(new URL('../public/lab/' + f, import.meta.url), 'utf8');
const mj = await loadMujoco(), manifest = JSON.parse(read('manifest.json')), spec = JSON.parse(read('controller_spec.json'));
const members = roster(manifest).filter(z => manifest.rigs.includes(z.id)).map(z => {
  const policy = new Policy(JSON.parse(read('policies/' + z.policy + '.json')));
  assert.ok(policy.bodies.includes(z.id));
  return { id: z.id, xml: read('bodies/' + z.id + '.xml'), policy, opts: policy.simOptions };
});
assert.equal(members.length, 11);
const setup = (sim, m) => {
  const traits = new Traits(m.policy.bundle, new URLSearchParams(), manifest.characters);
  traits.fit(sim, m.id); traits.apply(sim);
  return traits.values.speed;
};
const pack = new Pack(mj, spec, members, '<geom name="back" class="world" type="box" pos="8 0 1" size=".2 8 1"/>');
const { model, data, sims } = pack;
assert.equal(mj.mj_name2id(model, 5, 'wall_px'), -1);
assert.ok(mj.mj_name2id(model, 5, 'back') >= 0);
assert.ok(Math.abs(model.body_mass[sims[0].playerBody] - 75) < 1e-8);
const spawns = sims.map((sim, i) => {
  const a = 2 * Math.PI * i / sims.length;
  return { x: -4 * Math.cos(a), y: -4 * Math.sin(a), yaw: a };
});
const speeds = sims.map((sim, i) => setup(sim, members[i]));
pack.reset(0, 0, spawns);
for (const [i, m] of members.entries()) {
  const sim = sims[i], solo = new Sim(mj, m.xml, spec, m.opts);
  assert.equal(setup(solo, m), speeds[i]);
  solo.reset(0, 0);
  const nq = solo.model.nq - 2;
  const q = solo.data.qpos, r = solo.rootQ;
  const key = q.slice(r + 2, r + nq);
  assert.ok(Math.abs(key[0] - data.qpos[sim.rootQ + 2]) < 1e-7);
  assert.deepEqual(key.slice(5), data.qpos.slice(sim.rootQ + 7, sim.rootQ + nq));
  assert.deepEqual(sim.prevAction, solo.prevAction);
  assert.deepEqual(sim.touchNames, solo.touchNames);
  assert.deepEqual(sim.limb, solo.limb);
  assert.equal(sim.obsDim, m.policy.bundle.obs_dim);
  assert.equal(sim.nAct, m.policy.bundle.act_dim);
  q.set(data.qpos.subarray(sim.rootQ, sim.rootQ + nq), r);
  mj.mj_forward(solo.model, solo.data);
  // Independent sensor values expose a wrong offset even when no feet are touching.
  const touch = Float64Array.from({ length: sim.nTouch }, (_, j) => 4 + 31 * i + 7 * j);
  data.sensordata.set(touch, sim.firstTouch); solo.data.sensordata.set(touch);
  const obs = sim.observe(speeds[i], 1, -3);
  assert.deepEqual(obs, solo.observe(speeds[i], 1, -3), m.id + ' observation');
  const a = m.policy.act(obs);
  sim.setAction(a); solo.setAction(a);
  sim.muscleLimits(); solo.muscleLimits();
  const local = (v, stride) => v.slice(sim.firstMotor * stride, (sim.firstMotor + sim.nAct) * stride);
  assert.deepEqual(local(data.ctrl, 1), solo.data.ctrl.slice(0, sim.nAct));
  for (const key of ['actuator_forcerange', 'actuator_gainprm', 'actuator_biasprm']) {
    const stride = model[key].length / model.nu;
    assert.deepEqual(local(model[key], stride), solo.model[key].slice(0, sim.nAct * stride));
  }
  assert.deepEqual(sim.playerXY(), [0, 0]);
  solo.dispose();
}
console.log('11 bodies matched solo pose, touch, observation, torque limits, stiffness and action channels.');

pack.reset(0, 0, spawns);
const firstTouch = data.sensordata.slice();
const seconds = Number(process.argv[2] ?? 12), ticks = Math.round(seconds / spec.control_dt);
const pairs = new Set(), arrivals = new Set(), moved = new Set(), root = g => sims[0].bodyRoot[sims[0].geomBody[g]];
let seed = 117;
const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
const start = performance.now();
for (let t = 0; t < ticks; ++t) {
  sims.forEach((s, i) => {
    const [x, y] = s.pelvisPos();
    if (Math.hypot(x, y) < 3.65) moved.add(members[i].id);
    s.setAction(s.stir(members[i].policy.act(s.observe(speeds[i])), random));
  });
  for (let j = 0; j < spec.substeps; ++j) pack.step(0, 0, spec.player.walk_force_cap);
  const contacts = data.contact;
  for (let i = 0; i < data.ncon; ++i) {
    const c = contacts.get(i), a = root(c.geom1), b = root(c.geom2), p = sims[0].playerBody;
    if (a && b && a !== b) {
      if (a === p || b === p) arrivals.add(a === p ? b : a);
      else pairs.add([a,b].sort().join(':'));
    }
    c.delete();
  }
  contacts.delete();
  assert.ok(data.qpos.every(Number.isFinite));
}
assert.ok(Math.abs(data.time - ticks * spec.control_dt) < 1e-7);
assert.equal(sims[0].warningCount(), 0);
console.log(`${data.time.toFixed(2)} simulated seconds in ${((performance.now() - start) * .001).toFixed(2)} s, ${moved.size} advanced, ${pairs.size} distinct zombie pairs touched, ${arrivals.size} touched player, no solver warnings.`);
assert.equal(moved.size, 11);
assert.ok(pairs.size > 0 && arrivals.size > 0);
pack.reset(0, 0, spawns);
assert.deepEqual(data.sensordata, firstTouch, 'A reset leaked the last tick’s muscle state into the first observation');
pack.dispose();

// A 2 m run rising 0.3 m. Move the player by the same capped xy motors. The
// unpowered z slide should carry the player smoothly onto the horizontal landing.
const angle = Math.atan2(.3, 2);
const ramp = new Pack(mj, spec, [members[0]], `
  <geom class="world" type="box" size="${Math.hypot(1, .15)} 1 .2"
        pos="${1 + .2 * Math.sin(angle)} 0 ${.15 - .2 * Math.cos(angle)}" euler="0 ${-angle} 0"/>
  <geom class="world" type="box" size="1 1 .15" pos="3 0 .15"/>`);
const s = ramp.sims[0], speed = setup(s, members[0]);
ramp.reset(-.5, 0, [{x:-6, y:0, yaw:0}]);
for (let i = 0; i < 150; ++i) {
  s.setAction(members[0].policy.act(s.observe(speed)));
  for (let j = 0; j < spec.substeps; ++j) ramp.step(1.35, 0, spec.player.walk_force_cap);
  const pos = ramp.data.xpos, x = pos[3*s.playerBody], z = pos[3*s.playerBody + 2];
  assert.ok(Math.abs(z - .15 * Math.max(0, Math.min(x, 2))) < .012, 'Player lost the slope');
}
assert.ok(s.playerXY()[0] > 2 && s.playerXY()[0] < 4);
assert.equal(s.warningCount(), 0);
ramp.dispose();
console.log('Initial sensor values reproduced after reset. The player climbed a 0.30 m ramp under gravity.');

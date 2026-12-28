// "Knock it down" on the page's own physics and controllers: the autopilot holds keys, contact does the rest. Every zombie of the list,
// each with the controller the page gives it, is attacked from its starting distance and again once it has walked up to the player.
// A person's weight goes down within two charges. A heavy one takes more, and the autopilot has to keep at it. The giant may stand all ten.
//   node tests/autopilot.mjs [zombie,zombie | all] [seeds] [log]
import loadMujoco from '@mujoco/mujoco';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Autopilot, PATIENCE } from '../src/autopilot.ts';
import { Policy } from '../src/policy.ts';
import { Sim } from '../src/sim.ts';
import { SpeedRequest, Traits } from '../src/traits.ts';
import { bodiesOf, controllerFor, nameOf, roster } from '../src/roster.ts';

const root = new URL('../../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
const mj = await loadMujoco(), spec = JSON.parse(read('spec/controller_spec.json')), people = JSON.parse(read('model/characters.json'));
const [only = 'all', count = '2', talk] = process.argv.slice(2), seeds = Number(count), log = talk === 'log', P = spec.player;
const HEAVY = 110, HUGE = 300; // kg
const ids = readdirSync(new URL('bundles/', root)).filter((id) => id !== 'current' && existsSync(new URL(`bundles/${id}/policy.json`, root)) && !existsSync(new URL(`bundles/${id}/HIDDEN`, root)));
const bundles = Object.fromEntries(ids.map((id) => [id, JSON.parse(read(`bundles/${id}/policy.json`))]));
const lab = { policy: null, current: JSON.parse(read('bundles/current/policy.json')).policy_id, policies: ids.map((id) => { const b = bundles[id]; return { id, body: b.body ?? null, bodies: b.bodies, label: b.label ?? null, steps: b.meta?.train_steps ?? null, exported: b.meta?.exported ?? null }; }) };
let seed = 1; Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
let failed = 0;
for (const { id: body } of roster(lab).filter((z) => only === 'all' || only.split(',').includes(z.id))) {
  const bundle = bundles[controllerFor(body, lab).id], policy = new Policy(bundle), file = body === 'v1' ? 'model/lab.xml' : `model/bodies/${body}.xml`;
  if (!bodiesOf(lab.policies.find((p) => p.id === bundle.policy_id)).includes(body)) throw new Error(`${bundle.policy_id} does not drive ${body}`);
  const sim = new Sim(mj, read(file), spec, policy.simOptions), dt = sim.dt, tally = [], kg = sim.totalMass;
  const traits = bundle.context ? new Traits(bundle, new URLSearchParams(), people) : null; traits?.fit(sim, body); traits?.apply(sim);
  let stray = false, closest = 9;
  for (let s = 1; s <= seeds; s++) {
    seed = s * 7919; for (let i = 0; i < 5; i++) Math.random();
    sim.reset(4.6, 0);
    const bot = new Autopilot(), request = new SpeedRequest();
    let touch = false, touchT = 0, down = false, open = false, upFor = 0, asks = 0, phase = '', near = 0;
    for (let i = 0, t = 0; asks < 3 && t < 110; i++, t = i * dt) {
      // a new order: at the start, then when the zombie has held the player for 1.2 s (the autopilot itself waits longer)
      upFor = down ? 0 : upFor + dt; near = touch && !down ? near + dt : 0;
      if (!open && (asks === 0 || (upFor > 2 && (near > 1.2 || upFor > 12)))) { if (++asks === 3) break; bot.attack(); open = true; if (log) console.log(`${t.toFixed(1)} s attack ${asks}`); }
      if (!open && down && upFor === 0 && t > 60) break; // the giant cannot get up yet
      const [px, py] = sim.playerXY(), [zx, zy] = sim.pelvisPos(), dist = Math.hypot(px - zx, py - zy);
      const m = open || bot.phase !== 'watch' ? bot.step(dt, { player: [px, py], zombie: [zx, zy], touching: touch, down, crawler: sim.crawler }) : { yaw: 0, run: false };
      if (bot.phase !== phase) { if (bot.phase === 'charge') closest = Math.min(closest, dist); if (log) console.log(`${t.toFixed(1)} s ${bot.phase} from ${dist.toFixed(1)} m`); phase = bot.phase; }
      if (i % sim.substeps === 0) sim.setAction(sim.stir(policy.act(sim.observe(traits ? request.next(traits.values.speed, traits.values.lurch, spec.control_dt) : bundle.speed_cmd))));
      sim.step(m.run ? P.run_speed * Math.cos(m.yaw) : 0, m.run ? P.run_speed * Math.sin(m.yaw) : 0, m.run ? P.run_force_cap : P.walk_force_cap);
      if (sim.scanContacts().pairContacts) { touch = true; touchT = t; } else if (t - touchT > 0.3) touch = false;
      mj.mj_kinematics(sim.model, sim.data);
      const p = sim.posture(), was = down; if (p.low) down = true; else if (p.up) down = false;
      if (log && was !== down) console.log(`${t.toFixed(1)} s ${down ? 'FALL' : 'up'}`);
      if (Math.hypot(px, py) > 13) stray = true;
      if (open && (bot.order === 'done' || bot.order === 'failed')) { tally.push(bot.order === 'done' ? bot.tries : 0); open = false; }
    }
  }
  const allowed = kg > HEAVY ? PATIENCE : 2, good = tally.filter((n) => n > 0 && n <= allowed).length;
  // it must reach every zombie, stay in the room and, but for the giant, get each one down at least every other time
  const ok = tally.length >= seeds && !stray && (kg > HUGE || good * 2 >= tally.length); if (!ok) failed++;
  const need = tally.map((n) => n || `not in ${PATIENCE}`).join(', ');
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${nameOf(body).padEnd(27)} ${kg.toFixed(0).padStart(3)} kg  ${sim.crawler ? `reached and shoved ${good} of ${tally.length} times (on its belly: nothing to knock over)` : `charges needed: ${need}${kg > HUGE ? ' (too heavy: no blame)' : ` (at most ${allowed} wanted)`}`}; shortest run-up ${closest.toFixed(1)} m${stray ? '; LEFT THE ROOM' : ''}`);
  sim.dispose();
}
process.exit(failed ? 1 : 0);

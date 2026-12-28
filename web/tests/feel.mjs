// The camera's answer to hits, against the real solver: nothing without contact, small and short with it.   node tests/feel.mjs
import loadMujoco from '@mujoco/mujoco';
import { readFileSync } from 'node:fs';
import { HeadSpring } from '../src/feel.ts';
import { Sim, PARTS } from '../src/sim.ts';

const mj = await loadMujoco(), root = new URL('../../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
const spec = JSON.parse(read('spec/controller_spec.json')), DEG = 180 / Math.PI;
let failed = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); failed += !ok; };

for (const [body, speed] of [['office_worker', 'walk'], ['office_worker', 'run'], ['bloated_giant', 'run'], ['legless', 'run']]) {
  const sim = new Sim(mj, read(`model/bodies/${body}.xml`), spec, { obsVersion: 2 }), head = new HeadSpring(), zero = new Float32Array(sim.nAct);
  sim.reset(3, 0);
  const mass = sim.model.body_mass[sim.playerBody]; let before = 0, most = 0, shift = 0, touched = 0, last = 0, impulse = 0;
  for (let t = 0; t < 700; t++) {
    if (t % sim.substeps === 0) sim.setAction(zero);
    const go = touched === 0 || t - touched < 20 ? 1 : 0; // run in, let go on contact
    sim.step(-go * spec.player[`${speed}_speed`], 0, spec.player[`${speed}_force_cap`]);
    const c = sim.scanContacts(); head.step(sim.dt, c.pair, mass);
    if (c.pairContacts && !touched) touched = t;
    impulse += Math.hypot(...c.pair) * sim.dt;
    const v = head.view(Math.PI, 1), a = Math.hypot(v.pitch, v.roll) * DEG, s = Math.hypot(v.dx, v.dy, v.dz) * 100;
    if (!touched) before = Math.max(before, a + s); else { most = Math.max(most, a); shift = Math.max(shift, s); if (a > 0.3) last = t; }
  }
  check(before === 0 && touched > 0 && most > 0.05 && most <= 5.6 && shift <= 3.9, `${body}, ${speed}-in: still until contact, then at most ${most.toFixed(1)} degrees and ${shift.toFixed(1)} cm, under 0.3 degrees again ${((last - touched) * sim.dt).toFixed(2)} s after first contact (impulse ${impulse.toFixed(0)} N s)`);
  // the same report the sounds use
  sim.restPose(6, 0); for (let i = 0; i < 1600; i++) { sim.step(0, 0, 0); }
  const c = sim.scanContacts(), load = c.load.reduce((a, b) => a + b, 0), rub = c.rub.reduce((a, b) => a + b, 0), w = sim.totalMass * 9.81;
  check(Math.abs(load / w - 1) < 0.03 && rub < 0.02 * sim.totalMass, `${body}: at rest the floor carries ${(100 * load / w).toFixed(1)}% of its weight (${PARTS.filter((_, i) => c.load[i] > 1).join(', ')}), sliding power ${rub.toFixed(2)} W`);
  sim.dispose();
}
const off = new HeadSpring(); off.on = false; off.step(0.005, [5000, 0, 0], 75);
check(Object.values(off.view(0, 1)).every((v) => v === 0), 'switched off: no movement at all');
process.exit(failed ? 1 : 0);

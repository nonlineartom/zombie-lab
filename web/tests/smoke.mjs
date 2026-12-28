import loadMujoco from '@mujoco/mujoco';
import { readFileSync } from 'node:fs';
import { Sim } from '../src/sim.ts';
const mj = await loadMujoco();
const spec = JSON.parse(readFileSync(new URL('../../spec/controller_spec.json', import.meta.url)));
const sim = new Sim(mj, readFileSync(new URL('../../model/lab.xml', import.meta.url), 'utf8'), spec);
sim.reset(4, 0);
const t0 = performance.now();
const f = new Float64Array(3);
for (let i = 0; i < 2000; i++) { sim.step(-4.5, 0, 650); sim.pairForceOnZombie(f); }
const ms = performance.now() - t0;
console.log('wasm ok: 2000 steps in', ms.toFixed(0), 'ms =>', (2000 * 0.005 / (ms / 1000)).toFixed(1), 'x realtime; pelvis', sim.pelvisPos().map(x => x.toFixed(3)), 'obs0..4', Array.from(sim.observe(1).slice(0, 4)), 'warnings', sim.warningCount());

// The page's zombie against the trainer's Python one on the same uneven ground: same inputs, same motion.  node tests/terrain_parity.mjs BUNDLE body   (writes the case for train/terrain_parity.py to check)
import loadMujoco from '@mujoco/mujoco';
import { readFileSync, writeFileSync } from 'node:fs';
import { Sim } from '../src/sim.ts';
import { Policy } from '../src/policy.ts';
import { Terrain } from '../src/terrain.ts';
const root = new URL('../../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8'), [bundle, body, out, kind = 'mixed'] = process.argv.slice(2);
const mj = await loadMujoco(), p = new Policy(JSON.parse(read(`bundles/${bundle}/policy.json`))), g = new Terrain(kind, 0.7, 3, true, 60), xml = g.into(read(`model/bodies/${body}.xml`));
const s = new Sim(mj, xml, JSON.parse(read('spec/controller_spec.json')), p.simOptions); g.attach(s); s.reset(4, 0); g.lay(4);
s.setContext([1, 1, 1, 1], 0.3, 0.5, 0.5, 0.3);
const obs = [], q = [], pz = [];
for (let t = 0; t < 250; t++) {
  const o = s.observe(0.6); obs.push(Array.from(o)); s.setAction(p.act(o)); s.model.body_pos[3 * s.playerBody + 2] = s.playerGround; pz.push(s.playerGround);
  for (let k = 0; k < s.substeps; k++) s.step(0, 0, 320); q.push(Array.from(s.data.qpos));
}
const pieces = g.pieces.map((x) => [...x.p, ...x.q]);
writeFileSync(out, JSON.stringify({ xml, pieces, obs, q, pz, bundle, body })); console.log('up', s.posture().up, 'ground', s.groundZ.toFixed(3), 'moved to', s.pelvisPos().map((v) => v.toFixed(2)).join(' '));
process.exit(0);

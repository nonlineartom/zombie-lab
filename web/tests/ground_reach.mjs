// The solo page's own physics, ground and character, many layouts: does it get to a player who stands still?  node tests/ground_reach.mjs body bundle.json kind hard [layouts] [still]
import loadMujoco from '@mujoco/mujoco';
import { readFileSync } from 'node:fs';
import { Sim } from '../src/sim.ts';
import { Policy } from '../src/policy.ts';
import { Traits, SpeedRequest } from '../src/traits.ts';
import { Terrain } from '../src/terrain.ts';
const root = new URL('../../', import.meta.url), read = (f) => readFileSync(f.startsWith('/') ? f : new URL(f, root), 'utf8'), [body, bundle, kind, hard, n = '40', still] = process.argv.slice(2);
const mj = await loadMujoco(), p = new Policy(JSON.parse(read(bundle))), spec = JSON.parse(read('spec/controller_spec.json')), chars = JSON.parse(read('model/characters.json')); let in15 = 0, in30 = 0, falls = 0, first = 0;
for (let k = 0; k < Number(n); k++) {
  const flat = kind === 'flat', g = new Terrain(flat ? 'broken' : kind, flat ? 0 : Number(hard), 100 + k, still === 'still' || flat), xml = flat ? read(`model/bodies/${body}.xml`) : g.into(read(`model/bodies/${body}.xml`)), s = new Sim(mj, xml, spec, p.simOptions);
  const far = 4.5; if (!flat) g.attach(s); const t = new Traits(p.bundle, new URLSearchParams(), chars); t.fit(s, body); t.apply(s); s.reset(far, 0); if (!flat) g.lay(far); const ask = new SpeedRequest(() => 0.5); let hit = Infinity, down = false, fell = 0;
  for (let i = 0; i < 1500 && hit === Infinity; i++) {
    if (!flat) { const [x, y] = s.pelvisPos(); g.step(0.02, [x, y]); s.model.body_pos[3 * s.playerBody + 2] = s.playerGround; }
    if (t.dirty) t.apply(s); s.setAction(s.stir(p.act(s.observe(t.values.speed)))); for (let j = 0; j < s.substeps; j++) s.step(0, 0, 320); s.scanContacts();
    const q = s.posture(); if (q.low && !down) { down = true; fell++; if (fell === 1 && i < 150) first++; } else if (q.up) down = false;
    const [x, y] = s.pelvisPos(), [px, py] = s.playerXY(); if (Math.hypot(px - x, py - y) < 0.92) hit = i / 50;
  }
  in15 += hit < 15; in30 += hit < 30; falls += fell; s.dispose();
}
console.log(`${body.padEnd(13)} ${bundle.split('/').at(-2).padEnd(16)} ${kind} ${hard}${still ? ' still' : ''}: reached ${Math.round(100 * in15 / n)}% in 15 s, ${Math.round(100 * in30 / n)}% in 30 s; falls ${(falls / n).toFixed(2)}, down within 3 s ${Math.round(100 * first / n)}%`); process.exit(0);

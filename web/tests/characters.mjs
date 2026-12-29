// Every zombie is somebody: model/characters.json is complete, no two are alike, and each controller takes them inside what it was
// trained for. Addresses win over characters, "Fresh" is full strength, "Its own" is the way back.   node tests/characters.mjs
import loadMujoco from '@mujoco/mujoco';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Sim } from '../src/sim.ts';
import { Policy } from '../src/policy.ts';
import { TRAIT_PARAMS, Traits } from '../src/traits.ts';

const root = new URL('../../', import.meta.url), read = (f) => readFileSync(new URL(f, root), 'utf8');
const mj = await loadMujoco(), spec = JSON.parse(read('spec/controller_spec.json')), people = JSON.parse(read('model/characters.json'));
let failed = 0;
const check = (ok, text) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); };
const LIMBS = ['l_arm', 'r_arm', 'l_leg', 'r_leg'], SPAN = { neck: 0.8, lean: 0.4, reach: 1, vigour: 1, speed: 0.95, lurch: 1 }, KEYS = [...LIMBS, ...Object.keys(SPAN)];
const near = (a, b) => Math.abs(a - b) < 1e-9;

const bodies = readdirSync(new URL('model/bodies/', root)).filter((f) => f.endsWith('.xml')).map((f) => f.slice(0, -4));
check(bodies.every((b) => people[b]), `a character for each of the ${bodies.length} bodies${bodies.filter((b) => !people[b]).map((b) => `, missing ${b}`).join('')}`);
const odd = Object.entries(people).flatMap(([b, c]) => [
  ...(typeof c.note === 'string' && c.note.length > 20 && c.note.length < 140 && !c.note.includes('\n') ? [] : [`${b}: note`]),
  ...KEYS.filter((k) => !(Number.isFinite(c[k]) && c[k] >= 0 && c[k] <= (k === 'lean' ? 0.6 : k === 'speed' ? 1.5 : 1))).map((k) => `${b}: ${k}`),
  ...['spine', 'slack'].filter((k) => k in c && !(c[k] >= 0 && c[k] <= 1)).map((k) => `${b}: ${k}`), ...('side' in c && !(Math.abs(c.side) <= 0.3) ? [`${b}: side`] : []), ...('stir' in c && !(c.stir >= 0 && c.stir <= 10) ? [`${b}: stir`] : []), // dead weight: how loose the spine, how dead the arms, how far it slumps to one side (rad)
  ...Object.keys(c).filter((k) => !['note', 'spine', 'slack', 'side', 'stir'].includes(k) && !KEYS.includes(k)).map((k) => `${b}: unknown ${k}`)]);
check(!odd.length, `one-line notes and ten sensible values each ${odd.join(', ')}`);
const STRANGE = /^(one_arm|mutant_arm|lanky_stalker|legless|bloated_giant|knuckle_brute|tiny_husk|stilt_legs|ball|armless|one_leg|half_crawler|scythe_arm|big_head|two_heads)$/; // told apart by their bodies
const names = Object.keys(people).filter((n) => !STRANGE.test(n)); let closest = [9, ''];
names.forEach((a, i) => names.slice(i + 1).forEach((b) => { // in how many ways two of them differ enough to see
  const n = KEYS.filter((k) => Math.abs(people[a][k] - people[b][k]) > 0.15 * (SPAN[k] ?? 1)).length; if (n < closest[0]) closest = [n, `${a} and ${b}`];
}));
check(closest[0] >= 4, `no two alike: the closest pair, ${closest[1]}, still differs in ${closest[0]} of 10 values by more than 15%`);

const shipped = readdirSync(new URL('bundles/', root)).filter((id) => id !== 'current' && existsSync(new URL(`bundles/${id}/policy.json`, root)) && !existsSync(new URL(`bundles/${id}/HIDDEN`, root)));
for (const id of shipped) {
  const bundle = JSON.parse(read(`bundles/${id}/policy.json`)); if (!bundle.context) continue;
  const policy = new Policy(bundle), d = bundle.context.defaults, held = [];
  const inside = (t) => KEYS.every((k) => !t.ranges[k] || (t.values[k] >= t.ranges[k][0] - 1e-12 && t.values[k] <= t.ranges[k][1] + 1e-12));
  const sims = policy.bodies.map((b) => [b, new Sim(mj, b ? read(`model/bodies/${b}.xml`) : read('model/lab.xml'), spec, policy.simOptions)]);
  const traits = new Traits(bundle, new URLSearchParams(), people), linked = new Traits(bundle, new URLSearchParams('neck=55&lean=20&zombie=x'), people), broken = new Traits(bundle, new URLSearchParams(), Object.fromEntries(names.map((n) => [n, { note: 3, neck: 'soft', lean: NaN, l_leg: -4, r_leg: null, speed: 99 }])));
  let ok = true;
  for (const [b, sim] of sims) {
    traits.fit(sim, b); const own = { ...traits.values }, c = people[b] ?? {};
    ok &&= inside(traits) && traits.note === (c.note ?? '') && Object.values(traits.query()).every((v) => v === null);
    for (const k of KEYS) if (traits.ranges[k] && k in c && !near(own[k], c[k])) held.push(`${b} ${k} ${c[k]} -> ${own[k].toFixed(2)}`);
    traits.preset('Fresh');
    ok &&= LIMBS.every((k) => !traits.ranges[k] || traits.values[k] === 1) && ['neck', 'lean', 'reach', 'vigour', 'lurch'].every((k) => !traits.ranges[k] || near(traits.values[k], d[k]));
    traits.preset('Dead left arm'); ok &&= inside(traits); traits.preset('Bad right leg'); ok &&= inside(traits); for (let i = 0; i < 20; i++) { traits.preset('Random'); ok &&= inside(traits); }
    traits.preset('Its own'); ok &&= KEYS.every((k) => near(traits.values[k], own[k]));
    // the address recreates what is on screen
    traits.preset('Random'); const q = new URLSearchParams(Object.entries(traits.query()).filter(([, v]) => v !== null)), copy = new Traits(bundle, q, people); copy.fit(sim, b);
    ok &&= KEYS.every((k) => Math.abs(copy.values[k] - traits.values[k]) < 0.0051);
    traits.preset('Its own'); traits.set({ neck: 0.6 });
    broken.fit(sim, b); ok &&= inside(broken) && broken.note === '' && (!broken.ranges.neck || near(broken.values.neck, d.neck));
  }
  traits.fit(sims[0][1], sims[0][0]); ok &&= !traits.ranges.neck || near(traits.values.neck, 0.6); // as it was left
  linked.fit(sims[0][1], sims[0][0]); ok &&= (!linked.ranges.neck || near(linked.values.neck, 0.55)) && Math.abs(linked.values.lean - (20 * Math.PI) / 180) < 1e-6;
  if (sims[1]) { linked.fit(sims[1][1], sims[1][0]); ok &&= !linked.ranges.neck || !people[sims[1][0]] || near(linked.values.neck, people[sims[1][0]].neck); } // the next one is itself
  ok &&= Object.keys(traits.query()).every((k) => TRAIT_PARAMS.includes(k));
  check(ok, `${id}: ${sims.length} zombies start as themselves, inside the trained ranges${held.length ? ` (held back: ${held.join(', ')})` : ''}`);
  for (const [, sim] of sims) sim.dispose();
}
process.exit(failed ? 1 : 0);
